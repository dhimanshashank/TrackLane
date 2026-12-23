import { describe, expect, it } from "vitest";
import { sql } from "@tracklane/db";
import { MAX_OWNED_WORKSPACES } from "../src/modules/workspaces/workspaces.service";
import { useTestApp } from "./helpers";

const { app, db, send, newUser, newUserWithItem } = useTestApp("@wscreate.example.test");

describe("POST /workspaces", () => {
  it("creates a workspace the caller owns", async () => {
    const { token } = await newUser();
    const res = await send("POST", "/workspaces", token, {
      name: "  Side projects ",
      key_prefix: "sp",
    });

    expect(res.statusCode).toBe(201);
    expect(res.json().workspace).toMatchObject({
      name: "Side projects",
      key_prefix: "SP",
      role: "owner",
    });

    const list = await send("GET", "/workspaces", token);
    expect(list.json().workspaces.map((w: { key_prefix: string }) => w.key_prefix)).toEqual([
      "TL",
      "SP",
    ]);
  });

  it("starts item numbers at 1 and keeps them apart from other workspaces", async () => {
    const { token, itemsUrl } = await newUser();
    await send("POST", itemsUrl, token, { title: "First" });
    const created = await send("POST", "/workspaces", token, { name: "Other", key_prefix: "OT" });
    const id = created.json().workspace.id as string;

    const item = await send("POST", `/workspaces/${id}/items`, token, { title: "Mine" });

    expect(item.json().item).toMatchObject({ number: 1, key: "OT-1" });
  });

  it("records a workspace.created event", async () => {
    const { token } = await newUser();
    const res = await send("POST", "/workspaces", token, { name: "Audit", key_prefix: "AU" });
    const id = res.json().workspace.id as string;

    const events = await db
      .selectFrom("events")
      .select("action")
      .where("workspace_id", "=", id)
      .execute();

    expect(events.map((e) => e.action)).toEqual(["workspace.created"]);
  });

  it.each([
    [{ name: "Ok", key_prefix: "A" }],
    [{ name: "Ok", key_prefix: "ABCDEF" }],
    [{ name: "Ok", key_prefix: "A1" }],
    [{ name: "   ", key_prefix: "AB" }],
    [{ key_prefix: "AB" }],
    [{ name: "Ok" }],
  ])("rejects %j", async (body) => {
    const { token } = await newUser();
    expect((await send("POST", "/workspaces", token, body)).statusCode).toBe(400);
  });

  it("needs a session", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/workspaces",
      payload: { name: "X", key_prefix: "XX" },
    });
    expect(res.statusCode).toBe(401);
  });

  it(`stops at ${MAX_OWNED_WORKSPACES} owned workspaces`, async () => {
    const { token } = await newUser();
    for (let i = 1; i < MAX_OWNED_WORKSPACES; i++) {
      const ok = await send("POST", "/workspaces", token, { name: `W${i}`, key_prefix: "WS" });
      expect(ok.statusCode).toBe(201);
    }

    const res = await send("POST", "/workspaces", token, {
      name: "One too many",
      key_prefix: "XX",
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("WORKSPACE_LIMIT_REACHED");
  });

  it("holds the cap when requests arrive together", async () => {
    const { token } = await newUser();
    for (let i = 1; i < MAX_OWNED_WORKSPACES - 1; i++) {
      await send("POST", "/workspaces", token, { name: `W${i}`, key_prefix: "WS" });
    }

    // A cold pool opens connections one by one, and the first request would finish before the
    // others start. Ten slow queries at once open all the connections first.
    await Promise.all(
      Array.from({ length: 10 }, () =>
        db
          .selectFrom("users")
          .select(sql`pg_sleep(0.1)`.as("s"))
          .execute(),
      ),
    );

    const results = await Promise.all(
      [1, 2, 3, 4].map((n) =>
        send("POST", "/workspaces", token, { name: `Race ${n}`, key_prefix: "RC" }),
      ),
    );

    expect(results.filter((r) => r.statusCode === 201)).toHaveLength(1);
    expect(results.filter((r) => r.statusCode === 409)).toHaveLength(3);
    // Eight requests come first, so a busy machine needs more than the default 5 s.
  }, 20_000);
});

describe("GET /workspaces", () => {
  it("counts the items of each workspace", async () => {
    const { token, itemsUrl } = await newUser();
    await send("POST", itemsUrl, token, { title: "A" });
    await send("POST", itemsUrl, token, { title: "B" });
    await send("POST", "/workspaces", token, { name: "Empty", key_prefix: "EM" });

    const list = (await send("GET", "/workspaces", token)).json().workspaces;

    expect(list.map((w: { item_count: number }) => w.item_count)).toEqual([2, 0]);
  });
});

describe("GET /workspaces/:workspaceId/members", () => {
  it("lists the owner without an email", async () => {
    const { token, workspaceId } = await newUser();
    const res = await send("GET", `/workspaces/${workspaceId}/members`, token);

    expect(res.statusCode).toBe(200);
    expect(res.json().members).toHaveLength(1);
    expect(res.json().members[0]).toMatchObject({ first_name: "Test", role: "owner" });
    expect(JSON.stringify(res.json())).not.toContain("email");
  });

  it("answers 404 to someone who is not a member", async () => {
    const mine = await newUser();
    const other = await newUserWithItem();
    const res = await send("GET", `/workspaces/${mine.workspaceId}/members`, other.token);

    expect(res.statusCode).toBe(404);
  });
});
