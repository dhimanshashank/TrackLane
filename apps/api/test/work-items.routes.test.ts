import { randomUUID } from "node:crypto";
import type { Config } from "../src/config";
import { buildApp } from "../src/app";
import { SESSION_COOKIE } from "../src/modules/auth/session-token";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@tracklane/db";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set; tests load it from the root .env");
}

const testConfig: Config = {
  NODE_ENV: "test",
  PORT: 3000,
  LOG_LEVEL: "silent",
  DATABASE_URL: databaseUrl,
  REDIS_URL: "redis://localhost:6380",
  WEB_ORIGIN: "http://localhost:5173",
};

const EMAIL_DOMAIN = "@work-items.example.test";
const PASSWORD = "password123";

const uniqueEmail = () => `user-${randomUUID()}${EMAIL_DOMAIN}`;

let app: ReturnType<typeof buildApp>;

async function newUserWithWorkspace() {
  const res = await app.inject({
    method: "POST",
    url: "/auth/signup",
    payload: { email: uniqueEmail(), password: PASSWORD, first_name: "Test" },
  });
  const token = res.cookies.find((c) => c.name === SESSION_COOKIE)!.value;
  const list = await getAs("/workspaces", token);
  return { token, workspaceId: list.json().workspaces[0].id as string };
}

function getAs(url: string, token?: string) {
  return app.inject({ method: "GET", url, cookies: token ? { [SESSION_COOKIE]: token } : {} });
}

function postAs(url: string, token: string, payload: Record<string, unknown>) {
  return app.inject({ method: "POST", url, payload, cookies: { [SESSION_COOKIE]: token } });
}

const itemsUrl = (workspaceId: string) => `/workspaces/${workspaceId}/items`;

async function countItems(workspaceId: string) {
  const rows = await app.db
    .selectFrom("work_items")
    .select("id")
    .where("workspace_id", "=", workspaceId)
    .execute();
  return rows.length;
}

async function nextItemNumber(workspaceId: string) {
  const row = await app.db
    .selectFrom("workspaces")
    .select("next_item_number")
    .where("id", "=", workspaceId)
    .executeTakeFirstOrThrow();
  return row.next_item_number;
}

beforeAll(async () => {
  app = buildApp(testConfig, { db: createDb(testConfig.DATABASE_URL) });
  await app.ready();
});

afterAll(async () => {
  const testUserIds = app.db
    .selectFrom("users")
    .select("id")
    .where("email", "like", `%${EMAIL_DOMAIN}`);

  // Deleting a workspace cascades to its items, iterations and events (D14).
  await app.db.deleteFrom("workspaces").where("created_by", "in", testUserIds).execute();
  await app.db.deleteFrom("users").where("email", "like", `%${EMAIL_DOMAIN}`).execute();
  await app.close();
});

describe("POST /workspaces/:workspaceId/items", () => {
  it("creates TL-1 with iteration 01", async () => {
    const { token, workspaceId } = await newUserWithWorkspace();

    const res = await postAs(itemsUrl(workspaceId), token, { title: "  First item  " });

    expect(res.statusCode).toBe(201);
    expect(res.json().item).toMatchObject({
      number: 1,
      key: "TL-1",
      title: "First item",
      description: null,
      status: "in_progress",
      completed_at: null,
      iteration: { position: 1, type: "initial_integration", closed_at: null },
    });
  });

  it("uses the iteration type from the request", async () => {
    const { token, workspaceId } = await newUserWithWorkspace();

    const res = await postAs(itemsUrl(workspaceId), token, {
      title: "Fix login",
      iteration_type: "bug_fix",
    });

    expect(res.statusCode).toBe(201);
    expect(res.json().item.iteration.type).toBe("bug_fix");
  });

  it("writes the iteration and a work_item.created event in the same create", async () => {
    const { token, workspaceId } = await newUserWithWorkspace();

    const res = await postAs(itemsUrl(workspaceId), token, { title: "Audited" });
    const { id, iteration } = res.json().item;

    const iterations = await app.db
      .selectFrom("iterations")
      .select("id")
      .where("work_item_id", "=", id)
      .execute();
    const events = await app.db
      .selectFrom("events")
      .select(["action", "iteration_id", "actor_type", "payload"])
      .where("work_item_id", "=", id)
      .execute();

    expect(res.statusCode).toBe(201);
    expect(iterations).toEqual([{ id: iteration.id }]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      action: "work_item.created",
      iteration_id: iteration.id,
      actor_type: "user",
      payload: { after: { number: 1, title: "Audited", iteration_type: "initial_integration" } },
    });
  });

  it("gives 10 parallel creates unique numbers 1 to 10", async () => {
    const { token, workspaceId } = await newUserWithWorkspace();

    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        postAs(itemsUrl(workspaceId), token, { title: `Parallel ${i}` }),
      ),
    );

    expect(responses.map((r) => r.statusCode)).toEqual(Array(10).fill(201));
    const numbers = responses.map((r) => r.json().item.number).sort((a, b) => a - b);
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(await nextItemNumber(workspaceId)).toBe(11);
  });

  it.each([
    ["a 201-character title", { title: "x".repeat(201) }],
    ["a blank title", { title: "   " }],
    ["a missing title", {}],
    ["a 10001-character description", { title: "ok", description: "x".repeat(10001) }],
    ["an unknown iteration type", { title: "ok", iteration_type: "refactor" }],
  ])("returns 400 and creates nothing for %s", async (_name, payload) => {
    const { token, workspaceId } = await newUserWithWorkspace();

    const res = await postAs(itemsUrl(workspaceId), token, payload);

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
    expect(await countItems(workspaceId)).toBe(0);
    expect(await nextItemNumber(workspaceId)).toBe(1);
  });

  it("returns 404 to a non-member and leaves the counter alone", async () => {
    const owner = await newUserWithWorkspace();
    const outsider = await newUserWithWorkspace();

    const res = await postAs(itemsUrl(owner.workspaceId), outsider.token, { title: "Sneaky" });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("WORKSPACE_NOT_FOUND");
    expect(await countItems(owner.workspaceId)).toBe(0);
    expect(await nextItemNumber(owner.workspaceId)).toBe(1);
  });

  it("returns 401 without a cookie", async () => {
    const { workspaceId } = await newUserWithWorkspace();

    const res = await app.inject({
      method: "POST",
      url: itemsUrl(workspaceId),
      payload: { title: "Anonymous" },
    });

    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe("UNAUTHENTICATED");
  });
});

describe("GET /workspaces/:workspaceId/items/:number", () => {
  it("returns the item by its number", async () => {
    const { token, workspaceId } = await newUserWithWorkspace();
    const created = await postAs(itemsUrl(workspaceId), token, { title: "Find me" });

    const res = await getAs(`${itemsUrl(workspaceId)}/1`, token);

    expect(res.statusCode).toBe(200);
    expect(res.json().item).toMatchObject({
      id: created.json().item.id,
      key: "TL-1",
      title: "Find me",
    });
  });

  it("returns 404 WORK_ITEM_NOT_FOUND for a number that doesn't exist", async () => {
    const { token, workspaceId } = await newUserWithWorkspace();

    const res = await getAs(`${itemsUrl(workspaceId)}/999`, token);

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("WORK_ITEM_NOT_FOUND");
  });

  it("doesn't return another workspace's item with the same number", async () => {
    const owner = await newUserWithWorkspace();
    const other = await newUserWithWorkspace();
    await postAs(itemsUrl(owner.workspaceId), owner.token, { title: "Owner's TL-1" });

    const res = await getAs(`${itemsUrl(other.workspaceId)}/1`, other.token);

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("WORK_ITEM_NOT_FOUND");
  });

  it("returns 404 to a non-member", async () => {
    const owner = await newUserWithWorkspace();
    const outsider = await newUserWithWorkspace();
    await postAs(itemsUrl(owner.workspaceId), owner.token, { title: "Private" });

    const res = await getAs(`${itemsUrl(owner.workspaceId)}/1`, outsider.token);

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("WORKSPACE_NOT_FOUND");
  });

  it.each(["abc", "0", "-1", "1.5", "99999999999"])(
    "returns 400 (not 500) for number %s",
    async (number) => {
      const { token, workspaceId } = await newUserWithWorkspace();

      const res = await getAs(`${itemsUrl(workspaceId)}/${number}`, token);

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("VALIDATION_ERROR");
    },
  );
});
