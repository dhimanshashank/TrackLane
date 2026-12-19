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

const EMAIL_DOMAIN = "@stages.example.test";

interface StageBody {
  id: string;
  position: number;
  name: string;
  status: string;
  completed_at: string | null;
}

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
  const list = await send("GET", "/workspaces", token);
  const workspaceId = list.json().workspaces[0].id as string;
  return { token, workspaceId, itemsUrl: `/workspaces/${workspaceId}/items` };
}

// A user whose TL-1 has two stages, Plan and Build.
async function newUserWithStages() {
  const user = await newUser();
  const res = await send("POST", user.itemsUrl, user.token, {
    title: "Item",
    stages: ["Plan", "Build"],
  });
  const { id, iteration } = res.json().item;
  const stages = iteration.stages as StageBody[];
  return {
    ...user,
    itemUrl: `${user.itemsUrl}/1`,
    stagesUrl: `${user.itemsUrl}/1/stages`,
    itemId: id as string,
    iterationId: iteration.id as string,
    plan: stages[0]!,
    build: stages[1]!,
  };
}

async function storedStages(itemId: string) {
  return app.db
    .selectFrom("stages")
    .select(["id", "iteration_id", "position", "name", "status", "completed_at"])
    .where("work_item_id", "=", itemId)
    .orderBy("position")
    .execute();
}

async function stageEvents(itemId: string) {
  return app.db
    .selectFrom("events")
    .select(["action", "iteration_id", "payload"])
    .where("work_item_id", "=", itemId)
    .where("action", "like", "stage.%")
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

describe("POST /items with a branch and stages (U16)", () => {
  it("creates the item, branch and stages together", async () => {
    const { token, itemsUrl } = await newUser();

    const res = await send("POST", itemsUrl, token, {
      title: "Login page",
      branch: {
        repo: "tracklane/web",
        ref: "feat/login",
        url: "https://gitlab.example.com/tracklane/web/-/tree/feat/login",
      },
      stages: ["  Plan  ", "Build", "Review"],
    });

    expect(res.statusCode).toBe(201);
    const { id, iteration } = res.json().item;
    expect(iteration.git_refs).toMatchObject([
      { kind: "branch", repo: "tracklane/web", ref: "feat/login", mr_state: null },
    ]);
    expect(iteration.stages).toMatchObject([
      { position: 1, name: "Plan", status: "pending", completed_at: null },
      { position: 2, name: "Build", status: "pending", completed_at: null },
      { position: 3, name: "Review", status: "pending", completed_at: null },
    ]);
    expect(await storedStages(id)).toMatchObject(
      iteration.stages.map((stage: StageBody) => ({ id: stage.id, iteration_id: iteration.id })),
    );
  });

  it("leaves both empty when they are not sent", async () => {
    const { token, itemsUrl } = await newUser();

    const res = await send("POST", itemsUrl, token, { title: "Bare" });

    expect(res.statusCode).toBe(201);
    expect(res.json().item.iteration).toMatchObject({ git_refs: [], stages: [] });
  });

  it("records the branch and stages in the created event", async () => {
    const { token, itemsUrl } = await newUser();

    const res = await send("POST", itemsUrl, token, {
      title: "Audited",
      branch: { repo: "tracklane/api", ref: "main" },
      stages: ["Plan"],
    });

    const event = await app.db
      .selectFrom("events")
      .select("payload")
      .where("work_item_id", "=", res.json().item.id)
      .executeTakeFirstOrThrow();
    expect(event.payload).toMatchObject({
      after: { branch: { repo: "tracklane/api", ref: "main" }, stages: ["Plan"] },
    });
  });

  // A NUL character passes Zod, so the INSERT of the stages is what fails, after the number,
  // the item and the iteration were already written.
  it("rolls everything back when the last step fails", async () => {
    const { token, workspaceId, itemsUrl } = await newUser();

    const res = await send("POST", itemsUrl, token, {
      title: "Doomed",
      stages: ["Ok", "B\u0000d"],
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("INVALID_VALUE");
    expect((await send("GET", itemsUrl, token)).json().items).toEqual([]);
    const workspace = await app.db
      .selectFrom("workspaces")
      .select("next_item_number")
      .where("id", "=", workspaceId)
      .executeTakeFirstOrThrow();
    expect(workspace.next_item_number).toBe(1);
  });

  it.each([
    ["a blank stage name", { stages: ["Plan", "  "] }],
    ["a 201-character stage name", { stages: ["x".repeat(201)] }],
    ["51 stages", { stages: Array(51).fill("Stage") }],
    ["a branch without a repo", { branch: { ref: "main" } }],
    ["a blank branch name", { branch: { repo: "tracklane/api", ref: " " } }],
    ["a javascript: URL", { branch: { repo: "r", ref: "main", url: "javascript:alert(1)" } }],
  ])("returns 400 and creates nothing for %s", async (_name, extra) => {
    const { token, itemsUrl } = await newUser();

    const res = await send("POST", itemsUrl, token, { title: "Item", ...extra });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
    expect((await send("GET", itemsUrl, token)).json().items).toEqual([]);
  });
});

describe("POST /items/:number/stages", () => {
  it("adds a stage at the end", async () => {
    const { token, stagesUrl, itemId, iterationId } = await newUserWithStages();

    const res = await send("POST", stagesUrl, token, { name: "  Review  " });

    expect(res.statusCode).toBe(201);
    expect(res.json().stage).toMatchObject({
      position: 3,
      name: "Review",
      status: "pending",
      completed_at: null,
    });
    expect((await storedStages(itemId))[2]).toMatchObject({
      id: res.json().stage.id,
      iteration_id: iterationId,
    });
  });

  it("starts at position 1 when there are no stages", async () => {
    const { token, itemsUrl } = await newUser();
    await send("POST", itemsUrl, token, { title: "Bare" });

    const res = await send("POST", `${itemsUrl}/1/stages`, token, { name: "First" });

    expect(res.statusCode).toBe(201);
    expect(res.json().stage.position).toBe(1);
  });

  it("writes a stage.added event", async () => {
    const { token, stagesUrl, itemId, iterationId } = await newUserWithStages();

    const res = await send("POST", stagesUrl, token, { name: "Review" });

    expect(await stageEvents(itemId)).toEqual([
      {
        action: "stage.added",
        iteration_id: iterationId,
        payload: { stage_id: res.json().stage.id, after: { position: 3, name: "Review" } },
      },
    ]);
  });

  it("gives 10 parallel adds unique positions", async () => {
    const { token, stagesUrl, itemId } = await newUserWithStages();

    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, i) => send("POST", stagesUrl, token, { name: `S${i}` })),
    );

    expect(responses.map((r) => r.statusCode)).toEqual(Array(10).fill(201));
    const positions = (await storedStages(itemId)).map((stage) => stage.position);
    expect(positions).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("returns 409 NO_OPEN_ITERATION when the item is done", async () => {
    const { token, itemUrl, stagesUrl, itemId } = await newUserWithStages();
    await send("PATCH", itemUrl, token, { status: "done" });

    const res = await send("POST", stagesUrl, token, { name: "Too late" });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("NO_OPEN_ITERATION");
    expect(await storedStages(itemId)).toHaveLength(2);
  });

  it("returns 400 for a blank name", async () => {
    const { token, stagesUrl } = await newUserWithStages();

    const res = await send("POST", stagesUrl, token, { name: " " });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 404 for an item that doesn't exist", async () => {
    const { token, itemsUrl } = await newUser();

    const res = await send("POST", `${itemsUrl}/999/stages`, token, { name: "Ghost" });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("WORK_ITEM_NOT_FOUND");
  });

  it("returns 404 to a non-member and adds nothing", async () => {
    const owner = await newUserWithStages();
    const outsider = await newUser();

    const res = await send("POST", owner.stagesUrl, outsider.token, { name: "Sneaky" });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("WORKSPACE_NOT_FOUND");
    expect(await storedStages(owner.itemId)).toHaveLength(2);
  });
});

describe("PATCH /items/:number/stages/:stageId", () => {
  it("changes only the stage in the URL", async () => {
    const { token, stagesUrl, itemId, plan, build } = await newUserWithStages();

    const res = await send("PATCH", `${stagesUrl}/${plan.id}`, token, { status: "in_progress" });

    expect(res.statusCode).toBe(200);
    expect(res.json().stage).toEqual({ ...plan, status: "in_progress" });
    expect(await storedStages(itemId)).toMatchObject([
      { id: plan.id, status: "in_progress" },
      { id: build.id, status: "pending" },
    ]);
  });

  it("sets completed_at when done and clears it afterwards", async () => {
    const { token, stagesUrl, plan } = await newUserWithStages();

    const done = await send("PATCH", `${stagesUrl}/${plan.id}`, token, { status: "done" });
    const blocked = await send("PATCH", `${stagesUrl}/${plan.id}`, token, { status: "blocked" });

    expect(done.statusCode).toBe(200);
    expect(done.json().stage.completed_at).not.toBeNull();
    expect(blocked.statusCode).toBe(200);
    expect(blocked.json().stage).toMatchObject({ status: "blocked", completed_at: null });
  });

  it("keeps completed_at when only the name changes", async () => {
    const { token, stagesUrl, plan } = await newUserWithStages();
    const done = await send("PATCH", `${stagesUrl}/${plan.id}`, token, { status: "done" });

    const res = await send("PATCH", `${stagesUrl}/${plan.id}`, token, { name: "Planning" });

    expect(res.statusCode).toBe(200);
    expect(res.json().stage).toEqual({ ...done.json().stage, name: "Planning" });
  });

  it("writes a stage.updated event with the changed fields only", async () => {
    const { token, stagesUrl, itemId, iterationId, plan } = await newUserWithStages();

    await send("PATCH", `${stagesUrl}/${plan.id}`, token, { name: "Plan", status: "blocked" });

    expect(await stageEvents(itemId)).toEqual([
      {
        action: "stage.updated",
        iteration_id: iterationId,
        payload: {
          stage_id: plan.id,
          before: { status: "pending" },
          after: { status: "blocked" },
        },
      },
    ]);
  });

  it("writes nothing when no value actually changes", async () => {
    const { token, stagesUrl, itemId, plan } = await newUserWithStages();

    const res = await send("PATCH", `${stagesUrl}/${plan.id}`, token, { name: "Plan" });

    expect(res.statusCode).toBe(200);
    expect(res.json().stage).toEqual(plan);
    expect(await stageEvents(itemId)).toEqual([]);
  });

  it("returns 409 ITERATION_CLOSED once the item is done", async () => {
    const { token, itemUrl, stagesUrl, itemId, plan } = await newUserWithStages();
    await send("PATCH", itemUrl, token, { status: "done" });

    const res = await send("PATCH", `${stagesUrl}/${plan.id}`, token, { status: "done" });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("ITERATION_CLOSED");
    expect((await storedStages(itemId))[0]?.status).toBe("pending");
  });

  it("returns 404 for another item's stage, even in the same workspace", async () => {
    const { token, itemsUrl, itemId, plan } = await newUserWithStages();
    await send("POST", itemsUrl, token, { title: "Second item" });

    const res = await send("PATCH", `${itemsUrl}/2/stages/${plan.id}`, token, { name: "Moved" });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("STAGE_NOT_FOUND");
    expect((await storedStages(itemId))[0]?.name).toBe("Plan");
  });

  it("returns 404 to a non-member and changes nothing", async () => {
    const owner = await newUserWithStages();
    const outsider = await newUser();

    const res = await send("PATCH", `${owner.stagesUrl}/${owner.plan.id}`, outsider.token, {
      name: "Hijack",
    });

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("WORKSPACE_NOT_FOUND");
    expect((await storedStages(owner.itemId))[0]?.name).toBe("Plan");
  });

  it.each([
    ["an empty body", {}],
    ["a blank name", { name: " " }],
    ["an unknown status", { status: "skipped" }],
  ])("returns 400 for %s", async (_name, payload) => {
    const { token, stagesUrl, plan } = await newUserWithStages();

    const res = await send("PATCH", `${stagesUrl}/${plan.id}`, token, payload);

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 400 (not 500) for a stage id that isn't a UUID", async () => {
    const { token, stagesUrl } = await newUserWithStages();

    const res = await send("PATCH", `${stagesUrl}/abc`, token, { name: "X" });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
  });
});
