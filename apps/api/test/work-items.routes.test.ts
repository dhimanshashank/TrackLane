import { randomUUID } from "node:crypto";
import type { Config } from "../src/config";
import { buildApp } from "../src/app";
import { SESSION_COOKIE } from "../src/modules/auth/session-token";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, sql } from "@tracklane/db";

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

function patchAs(url: string, token: string, payload: Record<string, unknown>) {
  return app.inject({ method: "PATCH", url, payload, cookies: { [SESSION_COOKIE]: token } });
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

// A user with one item, TL-1. `url` points at that item.
async function newUserWithItem() {
  const user = await newUserWithWorkspace();
  const res = await postAs(itemsUrl(user.workspaceId), user.token, {
    title: "Original",
    description: "Original description",
  });
  const item = res.json().item;
  return {
    ...user,
    url: `${itemsUrl(user.workspaceId)}/1`,
    itemId: item.id as string,
    iterationId: item.iteration.id as string,
  };
}

async function updateEvents(itemId: string) {
  return app.db
    .selectFrom("events")
    .select(["iteration_id", "actor_type", "payload"])
    .where("work_item_id", "=", itemId)
    .where("action", "=", "work_item.updated")
    .orderBy("id")
    .execute();
}

async function iterationsOf(itemId: string) {
  return app.db
    .selectFrom("iterations")
    .select(["id", "closed_at"])
    .where("work_item_id", "=", itemId)
    .execute();
}

// Creates one item per timestamp. Item numbers follow the array order, starting at 1.
async function newUserWithItemsAt(timestamps: string[]) {
  const user = await newUserWithWorkspace();
  for (const [index, timestamp] of timestamps.entries()) {
    await postAs(itemsUrl(user.workspaceId), user.token, { title: `Item ${index + 1}` });
    await app.db
      .updateTable("work_items")
      .set({ last_entry_at: sql<Date>`${timestamp}::timestamptz` })
      .where("workspace_id", "=", user.workspaceId)
      .where("number", "=", index + 1)
      .execute();
  }
  return user;
}

interface ListBody {
  items: { number: number; key: string }[];
  next_cursor: string | null;
}

// Follows next_cursor until it is null and returns the item numbers of each page.
async function walkPages(workspaceId: string, token: string, query: string) {
  const pages: number[][] = [];
  let cursor: string | null = null;
  do {
    const suffix: string = cursor ? `&cursor=${cursor}` : "";
    const res = await getAs(`${itemsUrl(workspaceId)}?${query}${suffix}`, token);
    expect(res.statusCode).toBe(200);
    const body = res.json<ListBody>();
    pages.push(body.items.map((item) => item.number));
    cursor = body.next_cursor;
  } while (cursor && pages.length < 20); // the cap stops a broken cursor from looping forever
  return pages;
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

describe("PATCH /workspaces/:workspaceId/items/:number", () => {
  it("updates only the fields that were sent", async () => {
    const { token, url } = await newUserWithItem();

    const res = await patchAs(url, token, { title: "  Renamed  " });

    expect(res.statusCode).toBe(200);
    expect(res.json().item).toMatchObject({
      key: "TL-1",
      title: "Renamed",
      description: "Original description",
      status: "in_progress",
    });
    const reread = await getAs(url, token);
    expect(reread.json().item).toEqual(res.json().item);
  });

  it("moves updated_at forward", async () => {
    const { token, url } = await newUserWithItem();
    const before = (await getAs(url, token)).json().item;

    const res = await patchAs(url, token, { title: "Renamed" });

    const after = res.json().item;
    expect(res.statusCode).toBe(200);
    expect(Date.parse(after.updated_at)).toBeGreaterThan(Date.parse(before.updated_at));
    expect(after.created_at).toBe(before.created_at);
  });

  it("clears the description with null", async () => {
    const { token, url } = await newUserWithItem();

    const res = await patchAs(url, token, { description: null });

    expect(res.statusCode).toBe(200);
    expect(res.json().item.description).toBeNull();
  });

  it("writes one event with before and after of the changed fields only", async () => {
    const { token, url, itemId } = await newUserWithItem();

    const res = await patchAs(url, token, {
      title: "Renamed",
      description: "Original description",
      status: "blocked",
    });

    expect(res.statusCode).toBe(200);
    expect(await updateEvents(itemId)).toEqual([
      {
        iteration_id: null,
        actor_type: "user",
        payload: {
          before: { title: "Original", status: "in_progress" },
          after: { title: "Renamed", status: "blocked" },
        },
      },
    ]);
  });

  it("writes nothing when no value actually changes", async () => {
    const { token, url, itemId } = await newUserWithItem();
    const before = (await getAs(url, token)).json().item;

    const res = await patchAs(url, token, { title: "Original", status: "in_progress" });

    expect(res.statusCode).toBe(200);
    expect(res.json().item).toEqual(before);
    expect(await updateEvents(itemId)).toEqual([]);
  });

  it("sets completed_at and closes the open iteration when done", async () => {
    const { token, url, itemId, iterationId } = await newUserWithItem();

    const res = await patchAs(url, token, { status: "done" });

    expect(res.statusCode).toBe(200);
    expect(res.json().item.status).toBe("done");
    expect(res.json().item.completed_at).not.toBeNull();
    expect(await iterationsOf(itemId)).toEqual([{ id: iterationId, closed_at: expect.any(Date) }]);
    expect((await updateEvents(itemId))[0]?.iteration_id).toBe(iterationId);
  });

  it("closes only its own item's iteration", async () => {
    const { token, url, workspaceId } = await newUserWithItem();
    const other = await postAs(itemsUrl(workspaceId), token, { title: "Still open" });

    const res = await patchAs(url, token, { status: "done" });

    expect(res.statusCode).toBe(200);
    expect(await iterationsOf(other.json().item.id)).toMatchObject([{ closed_at: null }]);
  });

  it("clears completed_at when leaving done, and keeps the iteration closed", async () => {
    const { token, url, itemId } = await newUserWithItem();
    await patchAs(url, token, { status: "done" });

    const res = await patchAs(url, token, { status: "in_progress" });

    expect(res.statusCode).toBe(200);
    expect(res.json().item).toMatchObject({ status: "in_progress", completed_at: null });
    expect(await iterationsOf(itemId)).toMatchObject([{ closed_at: expect.any(Date) }]);
  });

  it("can be marked done again when no iteration is open", async () => {
    const { token, url, itemId } = await newUserWithItem();
    await patchAs(url, token, { status: "done" });
    await patchAs(url, token, { status: "in_progress" });

    const res = await patchAs(url, token, { status: "done" });

    expect(res.statusCode).toBe(200);
    expect(res.json().item.completed_at).not.toBeNull();
    const events = await updateEvents(itemId);
    expect(events).toHaveLength(3);
    expect(events[2]?.iteration_id).toBeNull();
  });

  it("keeps an unbroken before/after chain across 10 parallel updates", async () => {
    const { token, url, itemId } = await newUserWithItem();

    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, i) => patchAs(url, token, { title: `Title ${i}` })),
    );

    expect(responses.map((r) => r.statusCode)).toEqual(Array(10).fill(200));
    const payloads = (await updateEvents(itemId)).map(
      (event) => event.payload as { before: { title: string }; after: { title: string } },
    );
    expect(payloads).toHaveLength(10);
    const befores = payloads.map((payload) => payload.before.title);
    const afters = payloads.map((payload) => payload.after.title);
    expect(befores).toEqual(["Original", ...afters.slice(0, -1)]);
    expect((await getAs(url, token)).json().item.title).toBe(afters.at(-1));
  });

  it.each([
    ["an empty body", {}],
    ["only unknown fields", { number: 99 }],
    ["a blank title", { title: "   " }],
    ["a null title", { title: null }],
    ["a 201-character title", { title: "x".repeat(201) }],
    ["a 10001-character description", { description: "x".repeat(10001) }],
    ["an unknown status", { status: "todo" }],
  ])("returns 400 and changes nothing for %s", async (_name, payload) => {
    const { token, url, itemId } = await newUserWithItem();
    const before = (await getAs(url, token)).json().item;

    const res = await patchAs(url, token, payload);

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
    expect((await getAs(url, token)).json().item).toEqual(before);
    expect(await updateEvents(itemId)).toEqual([]);
  });

  it("returns 404 for a number that doesn't exist", async () => {
    const { token, workspaceId } = await newUserWithWorkspace();

    const res = await patchAs(`${itemsUrl(workspaceId)}/999`, token, { title: "Ghost" });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("WORK_ITEM_NOT_FOUND");
  });

  it("doesn't update another workspace's item with the same number", async () => {
    const owner = await newUserWithItem();
    const other = await newUserWithWorkspace();

    const res = await patchAs(`${itemsUrl(other.workspaceId)}/1`, other.token, { title: "Hijack" });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("WORK_ITEM_NOT_FOUND");
    expect((await getAs(owner.url, owner.token)).json().item.title).toBe("Original");
  });

  it("returns 404 to a non-member and changes nothing", async () => {
    const owner = await newUserWithItem();
    const outsider = await newUserWithWorkspace();

    const res = await patchAs(owner.url, outsider.token, { title: "Hijack" });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("WORKSPACE_NOT_FOUND");
    expect((await getAs(owner.url, owner.token)).json().item.title).toBe("Original");
  });
});

describe("GET /workspaces/:workspaceId/items", () => {
  it("returns an empty list for a new workspace", async () => {
    const { token, workspaceId } = await newUserWithWorkspace();

    const res = await getAs(itemsUrl(workspaceId), token);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ items: [], next_cursor: null });
  });

  it("sorts by latest activity and returns the same shape as GET by number", async () => {
    const { token, workspaceId } = await newUserWithItemsAt([
      "2026-01-02T00:00:00Z",
      "2026-01-03T00:00:00Z",
      "2026-01-01T00:00:00Z",
    ]);

    const res = await getAs(itemsUrl(workspaceId), token);

    expect(res.statusCode).toBe(200);
    const { items, next_cursor } = res.json<ListBody>();
    expect(items.map((item) => item.key)).toEqual(["TL-2", "TL-1", "TL-3"]);
    expect(next_cursor).toBeNull();
    const single = await getAs(`${itemsUrl(workspaceId)}/2`, token);
    // A list row has the whole item, plus the row details.
    expect(items[0]).toMatchObject(single.json().item);
  });

  it("pages through every item exactly once", async () => {
    const { token, workspaceId } = await newUserWithItemsAt([
      "2026-01-05T00:00:00Z",
      "2026-01-04T00:00:00Z",
      "2026-01-03T00:00:00Z",
      "2026-01-02T00:00:00Z",
      "2026-01-01T00:00:00Z",
    ]);

    expect(await walkPages(workspaceId, token, "limit=2")).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("has no next page when the last page is exactly full", async () => {
    const { token, workspaceId } = await newUserWithItemsAt([
      "2026-01-02T00:00:00Z",
      "2026-01-01T00:00:00Z",
    ]);

    expect(await walkPages(workspaceId, token, "limit=2")).toEqual([[1, 2]]);
  });

  it("doesn't skip items that differ only by microseconds", async () => {
    const { token, workspaceId } = await newUserWithItemsAt([
      "2026-01-01T00:00:00.000900Z",
      "2026-01-01T00:00:00.000700Z",
      "2026-01-01T00:00:00.000500Z",
      "2026-01-01T00:00:00.000300Z",
    ]);

    expect(await walkPages(workspaceId, token, "limit=1")).toEqual([[1], [2], [3], [4]]);
  });

  it("doesn't skip or repeat items with identical timestamps", async () => {
    const { token, workspaceId } = await newUserWithItemsAt(Array(5).fill("2026-01-01T00:00:00Z"));

    const numbers = (await walkPages(workspaceId, token, "limit=2")).flat();

    expect(numbers.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
  });

  it("doesn't shift later pages when a new item arrives", async () => {
    const { token, workspaceId } = await newUserWithItemsAt([
      "2026-01-03T00:00:00Z",
      "2026-01-02T00:00:00Z",
      "2026-01-01T00:00:00Z",
    ]);
    const first = (await getAs(`${itemsUrl(workspaceId)}?limit=2`, token)).json<ListBody>();

    await postAs(itemsUrl(workspaceId), token, { title: "Brand new" });
    const second = await getAs(
      `${itemsUrl(workspaceId)}?limit=2&cursor=${first.next_cursor}`,
      token,
    );

    expect(first.items.map((item) => item.number)).toEqual([1, 2]);
    expect(second.json<ListBody>().items.map((item) => item.number)).toEqual([3]);
  });

  it("filters by status, also across pages", async () => {
    const { token, workspaceId } = await newUserWithItemsAt([
      "2026-01-04T00:00:00Z",
      "2026-01-03T00:00:00Z",
      "2026-01-02T00:00:00Z",
      "2026-01-01T00:00:00Z",
    ]);
    await patchAs(`${itemsUrl(workspaceId)}/2`, token, { status: "done" });
    await patchAs(`${itemsUrl(workspaceId)}/4`, token, { status: "done" });

    expect(await walkPages(workspaceId, token, "status=done&limit=1")).toEqual([[2], [4]]);
    expect(await walkPages(workspaceId, token, "status=in_progress&limit=1")).toEqual([[1], [3]]);
    expect(await walkPages(workspaceId, token, "status=blocked")).toEqual([[]]);
  });

  it("defaults to 20 items per page", async () => {
    const { token, workspaceId } = await newUserWithWorkspace();
    await Promise.all(
      Array.from({ length: 21 }, (_, i) =>
        postAs(itemsUrl(workspaceId), token, { title: `Item ${i}` }),
      ),
    );

    const pages = await walkPages(workspaceId, token, "");

    expect(pages.map((page) => page.length)).toEqual([20, 1]);
  });

  it("never lists another workspace's items", async () => {
    const owner = await newUserWithItem();
    const other = await newUserWithWorkspace();

    const own = await getAs(itemsUrl(other.workspaceId), other.token);
    const foreign = await getAs(itemsUrl(owner.workspaceId), other.token);

    expect(own.json()).toEqual({ items: [], next_cursor: null });
    expect(foreign.statusCode).toBe(404);
    expect(foreign.json().error.code).toBe("WORKSPACE_NOT_FOUND");
  });

  it.each(["limit=0", "limit=101", "limit=1.5", "limit=abc", "status=todo"])(
    "returns 400 for ?%s",
    async (query) => {
      const { token, workspaceId } = await newUserWithWorkspace();

      const res = await getAs(`${itemsUrl(workspaceId)}?${query}`, token);

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("VALIDATION_ERROR");
    },
  );

  it("returns 400 INVALID_CURSOR for a garbage cursor", async () => {
    const { token, workspaceId } = await newUserWithWorkspace();

    const res = await getAs(`${itemsUrl(workspaceId)}?cursor=garbage`, token);

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("INVALID_CURSOR");
  });
});
