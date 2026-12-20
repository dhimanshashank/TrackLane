import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@tracklane/db";
import type { Config } from "../src/config";
import { buildApp } from "../src/app";
import { SESSION_COOKIE } from "../src/modules/auth/session-token";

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

const EMAIL_DOMAIN = "@entries.example.test";

let app: ReturnType<typeof buildApp>;

function send(
  method: "GET" | "POST" | "PATCH",
  url: string,
  token: string,
  payload?: Record<string, unknown>,
) {
  return app.inject({ method, url, payload, cookies: { [SESSION_COOKIE]: token } });
}

async function newUser() {
  const res = await app.inject({
    method: "POST",
    url: "/auth/signup",
    payload: {
      email: `user-${randomUUID()}${EMAIL_DOMAIN}`,
      password: "password123",
      first_name: "Test",
    },
  });
  const token = res.cookies.find((c) => c.name === SESSION_COOKIE)!.value;
  const me = await send("GET", "/auth/me", token);
  const list = await send("GET", "/workspaces", token);
  const workspaceId = list.json().workspaces[0].id as string;
  return {
    token,
    userId: me.json().user.id as string,
    workspaceId,
    itemsUrl: `/workspaces/${workspaceId}/items`,
  };
}

// A user whose TL-1 has one stage, Build.
async function newUserWithItem() {
  const user = await newUser();
  const res = await send("POST", user.itemsUrl, user.token, { title: "Item", stages: ["Build"] });
  const { id, iteration } = res.json().item;
  return {
    ...user,
    itemUrl: `${user.itemsUrl}/1`,
    entriesUrl: `${user.itemsUrl}/1/entries`,
    itemId: id as string,
    iterationId: iteration.id as string,
    stageId: iteration.stages[0].id as string,
  };
}

async function newUserWithEntry() {
  const user = await newUserWithItem();
  const res = await send("POST", user.entriesUrl, user.token, { kind: "progress", body: "Old" });
  const entry = res.json().entry;
  return { ...user, entry, entryUrl: `${user.entriesUrl}/${entry.id}` };
}

async function storedEntries(itemId: string) {
  return app.db.selectFrom("log_entries").selectAll().where("work_item_id", "=", itemId).execute();
}

async function storedItem(itemId: string) {
  return app.db
    .selectFrom("work_items")
    .selectAll()
    .where("id", "=", itemId)
    .executeTakeFirstOrThrow();
}

async function storedStageStatus(stageId: string) {
  const stage = await app.db
    .selectFrom("stages")
    .select("status")
    .where("id", "=", stageId)
    .executeTakeFirstOrThrow();
  return stage.status;
}

// Every event after work_item.created.
async function laterEvents(itemId: string) {
  return app.db
    .selectFrom("events")
    .select(["action", "iteration_id", "actor_user_id", "payload"])
    .where("work_item_id", "=", itemId)
    .where("action", "!=", "work_item.created")
    .orderBy("id")
    .execute();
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

  await app.db.deleteFrom("workspaces").where("created_by", "in", testUserIds).execute();
  await app.db.deleteFrom("users").where("email", "like", `%${EMAIL_DOMAIN}`).execute();
  await app.close();
});

describe("POST /items/:number/entries (U27)", () => {
  it("adds an entry to the open iteration", async () => {
    const { token, userId, workspaceId, entriesUrl, itemId, iterationId } = await newUserWithItem();

    const res = await send("POST", entriesUrl, token, {
      kind: "decision",
      body: "  Use cursor pagination  ",
    });

    expect(res.statusCode).toBe(201);
    expect(res.json().entry).toEqual({
      id: expect.any(String),
      kind: "decision",
      body: "Use cursor pagination",
      author_type: "user",
      author_user_id: userId,
      edited_at: null,
      created_at: expect.any(String),
    });
    expect(await storedEntries(itemId)).toMatchObject([
      { workspace_id: workspaceId, iteration_id: iterationId, body: "Use cursor pagination" },
    ]);
  });

  it("ignores an author sent by the client", async () => {
    const { token, userId, entriesUrl } = await newUserWithItem();

    const res = await send("POST", entriesUrl, token, {
      kind: "progress",
      body: "Hello",
      author_type: "agent",
      author_user_id: randomUUID(),
    });

    expect(res.json().entry).toMatchObject({ author_type: "user", author_user_id: userId });
  });

  it("writes an entry.added event without the body", async () => {
    const { token, userId, entriesUrl, itemId, iterationId } = await newUserWithItem();

    const res = await send("POST", entriesUrl, token, { kind: "context", body: "Background" });

    expect(await laterEvents(itemId)).toEqual([
      {
        action: "entry.added",
        iteration_id: iterationId,
        actor_user_id: userId,
        payload: { entry_id: res.json().entry.id, after: { kind: "context" } },
      },
    ]);
  });

  it("moves last_entry_at forward and leaves updated_at alone", async () => {
    const { token, entriesUrl, itemId } = await newUserWithItem();
    const before = await storedItem(itemId);

    await send("POST", entriesUrl, token, { kind: "progress", body: "Done with the form" });

    const after = await storedItem(itemId);
    expect(after.last_entry_at.getTime()).toBeGreaterThan(before.last_entry_at.getTime());
    expect(after.updated_at).toEqual(before.updated_at);
  });

  it("never moves last_entry_at back", async () => {
    const { token, entriesUrl, itemId } = await newUserWithItem();
    // Stands in for a newer entry that committed while this request waited for the lock.
    const newer = new Date(Date.now() + 60_000);
    await app.db
      .updateTable("work_items")
      .set({ last_entry_at: newer })
      .where("id", "=", itemId)
      .execute();

    const res = await send("POST", entriesUrl, token, { kind: "progress", body: "Late" });

    expect(res.statusCode).toBe(201);
    expect((await storedItem(itemId)).last_entry_at).toEqual(newer);
  });

  it("changes last_entry_at on this item only", async () => {
    const { token, itemsUrl, entriesUrl } = await newUserWithItem();
    const other = await send("POST", itemsUrl, token, { title: "Other" });
    const { id, last_entry_at } = other.json().item;

    const res = await send("POST", entriesUrl, token, { kind: "progress", body: "Work" });

    expect(res.statusCode).toBe(201);
    expect((await storedItem(id)).last_entry_at.toISOString()).toBe(last_entry_at);
  });

  it("also marks a stage as blocked", async () => {
    const { token, entriesUrl, itemId, stageId } = await newUserWithItem();

    const res = await send("POST", entriesUrl, token, {
      kind: "blocker",
      body: "Waiting for the API key",
      blocked_stage_id: stageId,
    });

    expect(res.statusCode).toBe(201);
    expect(await storedStageStatus(stageId)).toBe("blocked");
    expect(await laterEvents(itemId)).toMatchObject([
      { action: "entry.added" },
      {
        action: "stage.updated",
        payload: {
          stage_id: stageId,
          before: { status: "pending" },
          after: { status: "blocked" },
        },
      },
    ]);
  });

  it("still adds the entry when the stage is already blocked", async () => {
    const { token, entriesUrl, itemUrl, itemId, stageId } = await newUserWithItem();
    await send("PATCH", `${itemUrl}/stages/${stageId}`, token, { status: "blocked" });

    const res = await send("POST", entriesUrl, token, {
      kind: "blocker",
      body: "Still waiting",
      blocked_stage_id: stageId,
    });

    expect(res.statusCode).toBe(201);
    const actions = (await laterEvents(itemId)).map((event) => event.action);
    expect(actions).toEqual(["stage.updated", "entry.added"]);
  });

  it("saves nothing when the stage belongs to another item", async () => {
    const { token, itemsUrl, entriesUrl, itemId } = await newUserWithItem();
    const other = await send("POST", itemsUrl, token, { title: "Other", stages: ["Plan"] });
    const otherStageId = other.json().item.iteration.stages[0].id;
    const before = await storedItem(itemId);

    const res = await send("POST", entriesUrl, token, {
      kind: "blocker",
      body: "Wrong stage",
      blocked_stage_id: otherStageId,
    });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("STAGE_NOT_FOUND");
    expect(await storedEntries(itemId)).toEqual([]);
    expect(await laterEvents(itemId)).toEqual([]);
    expect(await storedItem(itemId)).toEqual(before);
    expect(await storedStageStatus(otherStageId)).toBe("pending");
  });

  it("returns 409 NO_OPEN_ITERATION when the item is done", async () => {
    const { token, itemUrl, entriesUrl, itemId } = await newUserWithItem();
    await send("PATCH", itemUrl, token, { status: "done" });

    const res = await send("POST", entriesUrl, token, { kind: "progress", body: "Too late" });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("NO_OPEN_ITERATION");
    expect(await storedEntries(itemId)).toEqual([]);
  });

  it.each([
    ["an unknown kind", { kind: "note", body: "Text" }],
    ["a blank body", { kind: "progress", body: "   " }],
    ["a body that is too long", { kind: "progress", body: "a".repeat(20_001) }],
    ["a stage id that isn't a UUID", { kind: "blocker", body: "Text", blocked_stage_id: "1" }],
  ])("returns 400 for %s", async (_name, payload) => {
    const { token, entriesUrl, itemId } = await newUserWithItem();

    const res = await send("POST", entriesUrl, token, payload);

    expect(res.statusCode).toBe(400);
    expect(await storedEntries(itemId)).toEqual([]);
  });

  it("returns 404 for an item that doesn't exist", async () => {
    const { token, itemsUrl } = await newUser();

    const res = await send("POST", `${itemsUrl}/99/entries`, token, {
      kind: "progress",
      body: "Text",
    });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("WORK_ITEM_NOT_FOUND");
  });

  it("returns 404 to a non-member and adds nothing", async () => {
    const { entriesUrl, itemId } = await newUserWithItem();
    const stranger = await newUser();

    const res = await send("POST", entriesUrl, stranger.token, { kind: "progress", body: "Hi" });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("WORKSPACE_NOT_FOUND");
    expect(await storedEntries(itemId)).toEqual([]);
  });
});

describe("PATCH /items/:number/entries/:entryId (D13)", () => {
  it("changes the body and sets edited_at", async () => {
    const { token, entryUrl, entry, itemId } = await newUserWithEntry();

    const res = await send("PATCH", entryUrl, token, { body: "New" });

    expect(res.statusCode).toBe(200);
    expect(res.json().entry).toEqual({ ...entry, body: "New", edited_at: expect.any(String) });
    expect(await storedEntries(itemId)).toMatchObject([{ kind: "progress", body: "New" }]);
  });

  it("changes only the entry in the URL", async () => {
    const { token, entriesUrl, entryUrl, itemId } = await newUserWithEntry();
    await send("POST", entriesUrl, token, { kind: "context", body: "Other" });

    await send("PATCH", entryUrl, token, { body: "New" });

    const bodies = (await storedEntries(itemId)).map((row) => row.body).sort();
    expect(bodies).toEqual(["New", "Other"]);
  });

  it("keeps the old and new text in an entry.updated event", async () => {
    const { token, entryUrl, entry, itemId, iterationId } = await newUserWithEntry();

    await send("PATCH", entryUrl, token, { kind: "progress", body: "New" });

    const events = await laterEvents(itemId);
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ action: "entry.updated", iteration_id: iterationId });
    expect(events[1]!.payload).toEqual({
      entry_id: entry.id,
      before: { body: "Old" },
      after: { body: "New" },
    });
  });

  it("writes nothing when no value actually changes", async () => {
    const { token, entryUrl, entry, itemId } = await newUserWithEntry();

    const res = await send("PATCH", entryUrl, token, { body: "Old" });

    expect(res.statusCode).toBe(200);
    expect(res.json().entry).toEqual(entry);
    expect(await laterEvents(itemId)).toHaveLength(1);
  });

  it("allows a correction after the iteration is closed", async () => {
    const { token, itemUrl, entryUrl } = await newUserWithEntry();
    await send("PATCH", itemUrl, token, { status: "done" });

    const res = await send("PATCH", entryUrl, token, { body: "Typo fixed" });

    expect(res.statusCode).toBe(200);
  });

  it("returns 403 to another member of the workspace", async () => {
    const { workspaceId, entryUrl, itemId } = await newUserWithEntry();
    const teammate = await newUser();
    await app.db
      .insertInto("workspace_members")
      .values({ workspace_id: workspaceId, user_id: teammate.userId, role: "member" })
      .execute();

    const res = await send("PATCH", entryUrl, teammate.token, { body: "Not mine" });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("NOT_ENTRY_AUTHOR");
    expect(await storedEntries(itemId)).toMatchObject([{ body: "Old", edited_at: null }]);
  });

  it("returns 404 for another item's entry, even in the same workspace", async () => {
    const { token, itemsUrl, entry, itemId } = await newUserWithEntry();
    await send("POST", itemsUrl, token, { title: "Other" });

    const res = await send("PATCH", `${itemsUrl}/2/entries/${entry.id}`, token, { body: "New" });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("ENTRY_NOT_FOUND");
    expect(await storedEntries(itemId)).toMatchObject([{ body: "Old" }]);
  });

  it("returns 404 to a non-member", async () => {
    const { entryUrl, itemId } = await newUserWithEntry();
    const stranger = await newUser();

    const res = await send("PATCH", entryUrl, stranger.token, { body: "New" });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("WORKSPACE_NOT_FOUND");
    expect(await storedEntries(itemId)).toMatchObject([{ body: "Old" }]);
  });

  it("returns 400 for an empty body or an entry id that isn't a UUID", async () => {
    const { token, entriesUrl, entryUrl } = await newUserWithEntry();

    expect((await send("PATCH", entryUrl, token, {})).statusCode).toBe(400);
    expect((await send("PATCH", `${entriesUrl}/1`, token, { body: "New" })).statusCode).toBe(400);
  });
});
