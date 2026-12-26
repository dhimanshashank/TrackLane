import { afterAll, describe, expect, it } from "vitest";
import { sql } from "@tracklane/db";
import { createSandbox, deleteExpiredSandboxes, SANDBOX_DOMAIN } from "../src/modules/demo/sandbox";
import { SESSION_COOKIE } from "../src/modules/auth/session-token";
import { useTestApp } from "./helpers";

const SLOW = 30_000;
const on = useTestApp("@sandbox-on.example.test", { DEMO_SANDBOX: true });
const off = useTestApp("@sandbox-off.example.test");

// Sandboxes have their own email domain, so the helper's cleanup does not remove them.
afterAll(async () => {
  const sandboxes = on.db
    .selectFrom("users")
    .select("id")
    .where("email", "like", `%${SANDBOX_DOMAIN}`);
  await on.db.deleteFrom("workspaces").where("created_by", "in", sandboxes).execute();
  await on.db.deleteFrom("users").where("email", "like", `%${SANDBOX_DOMAIN}`).execute();
});

const start = () => on.app.inject({ method: "POST", url: "/demo/sandbox" });
const tokenOf = (res: Awaited<ReturnType<typeof start>>) =>
  res.cookies.find((c) => c.name === SESSION_COOKIE)!.value;

describe("POST /demo/sandbox", () => {
  it("is not there unless DEMO_SANDBOX is on", async () => {
    const res = await off.app.inject({ method: "POST", url: "/demo/sandbox" });
    expect(res.statusCode).toBe(404);
  });

  it(
    "signs the visitor in to a workspace full of demo data",
    async () => {
      const res = await start();

      expect(res.statusCode).toBe(201);
      expect(res.json().workspace).toMatchObject({ name: "Demo Studio", key_prefix: "DEMO" });
      expect(res.json().user.email).toMatch(/^sandbox-.+@sandbox\.tracklane\.invalid$/);

      const token = tokenOf(res);
      const items = await on.send("GET", `/workspaces/${res.json().workspace.id}/items`, token);
      expect(items.json().items.length).toBeGreaterThan(3);
      expect((await on.send("GET", "/auth/me", token)).json().user).not.toBeNull();
    },
    SLOW,
  );

  it(
    "gives a session cookie that ends with the browser, and a session that lasts a day",
    async () => {
      const res = await start();
      const cookie = res.cookies.find((c) => c.name === SESSION_COOKIE)!;

      expect(cookie.maxAge).toBeUndefined();
      expect(cookie.expires).toBeUndefined();
      expect(cookie.httpOnly).toBe(true);

      const session = await on.db
        .selectFrom("sessions")
        .innerJoin("users", "users.id", "sessions.user_id")
        .select(sql<number>`extract(epoch from (sessions.expires_at - now()))::float8`.as("left"))
        .where("users.email", "=", res.json().user.email)
        .executeTakeFirstOrThrow();
      expect(session.left).toBeGreaterThan(23 * 3600);
      expect(session.left).toBeLessThanOrEqual(24 * 3600);
    },
    SLOW,
  );

  it(
    "keeps visitors apart",
    async () => {
      const a = await start();
      const b = await start();
      expect(a.json().workspace.id).not.toBe(b.json().workspace.id);

      await on.send("PATCH", `/workspaces/${a.json().workspace.id}/items/1`, tokenOf(a), {
        title: "Changed by A",
      });

      const seenByB = await on.send(
        "GET",
        `/workspaces/${b.json().workspace.id}/items/1`,
        tokenOf(b),
      );
      expect(seenByB.json().item.title).not.toBe("Changed by A");
      const crossing = await on.send(
        "GET",
        `/workspaces/${a.json().workspace.id}/items`,
        tokenOf(b),
      );
      expect(crossing.statusCode).toBe(404);
    },
    SLOW,
  );

  it(
    "refuses when too many sandboxes exist",
    async () => {
      await createSandbox(on.db, { userAgent: null, ip: null });
      const count = (
        await on.db
          .selectFrom("users")
          .select(sql<number>`count(*)::int`.as("n"))
          .where("email", "like", `sandbox-%${SANDBOX_DOMAIN}`)
          .executeTakeFirstOrThrow()
      ).n;

      await expect(
        createSandbox(on.db, { userAgent: null, ip: null }, count),
      ).rejects.toMatchObject({
        statusCode: 503,
        code: "DEMO_BUSY",
      });
    },
    SLOW,
  );
});

describe("deleteExpiredSandboxes", () => {
  const exists = async (table: "users" | "workspaces", column: string, value: string) =>
    (
      await on.db
        .selectFrom(table)
        .select(column as never)
        .where(column as never, "=", value as never)
        .execute()
    ).length > 0;

  it(
    "removes sandboxes older than a day, with all their data, and keeps the rest",
    async () => {
      const old = await createSandbox(on.db, { userAgent: null, ip: null });
      const fresh = await createSandbox(on.db, { userAgent: null, ip: null });
      // A normal account that is just as old must stay.
      const normal = await on.newUser();
      const normalOwner = on.db
        .selectFrom("workspaces")
        .select("created_by")
        .where("id", "=", normal.workspaceId);
      await on.db
        .updateTable("users")
        .set({ created_at: sql<Date>`now() - interval '48 hours'` })
        .where("id", "in", normalOwner)
        .execute();
      await on.db
        .updateTable("users")
        .set({ created_at: sql<Date>`now() - interval '25 hours'` })
        .where("id", "=", old.user.id)
        .execute();

      const deleted = await deleteExpiredSandboxes(on.db);

      expect(deleted).toBeGreaterThanOrEqual(1);
      expect(await exists("users", "id", old.user.id)).toBe(false);
      expect(await exists("workspaces", "id", old.workspace.id)).toBe(false);
      const leftovers = await on.db
        .selectFrom("work_items")
        .select("id")
        .where("workspace_id", "=", old.workspace.id)
        .execute();
      expect(leftovers).toHaveLength(0);
      const events = await on.db
        .selectFrom("events")
        .select("id")
        .where("workspace_id", "=", old.workspace.id)
        .execute();
      expect(events).toHaveLength(0);
      expect(await exists("users", "id", fresh.user.id)).toBe(true);
      expect(await exists("workspaces", "id", fresh.workspace.id)).toBe(true);
      const stillThere = await on.db
        .selectFrom("users")
        .select("id")
        .where("id", "in", normalOwner)
        .execute();
      expect(stillThere).toHaveLength(1);
    },
    SLOW,
  );
});
