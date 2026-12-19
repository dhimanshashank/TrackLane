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

const EMAIL_DOMAIN = "@workspaces.example.test";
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

describe("GET /workspaces", () => {
  it("lists the user's own workspace with role owner", async () => {
    const { token, workspaceId } = await newUserWithWorkspace();

    const res = await getAs("/workspaces", token);

    expect(res.statusCode).toBe(200);
    const { workspaces } = res.json();
    expect(workspaces).toHaveLength(1);
    expect(workspaces[0]).toMatchObject({ id: workspaceId, role: "owner" });
    expect(workspaces[0].key_prefix).toMatch(/^[A-Z]{2,5}$/);
  });

  it("returns 401 without a cookie", async () => {
    const res = await getAs("/workspaces");

    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe("UNAUTHENTICATED");
  });
});

describe("GET /workspaces/:workspaceId (membership guard)", () => {
  it("returns the workspace to a member", async () => {
    const { token, workspaceId } = await newUserWithWorkspace();

    const res = await getAs(`/workspaces/${workspaceId}`, token);

    expect(res.statusCode).toBe(200);
    expect(res.json().workspace).toMatchObject({ id: workspaceId, role: "owner" });
  });

  it("returns 404 for another user's workspace (IDOR)", async () => {
    const owner = await newUserWithWorkspace();
    const outsider = await newUserWithWorkspace();

    const res = await getAs(`/workspaces/${owner.workspaceId}`, outsider.token);

    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe("WORKSPACE_NOT_FOUND");
  });

  it("returns the same 404 for a workspace that doesn't exist", async () => {
    const owner = await newUserWithWorkspace();
    const outsider = await newUserWithWorkspace();

    const missing = await getAs(`/workspaces/${randomUUID()}`, outsider.token);
    const someoneElses = await getAs(`/workspaces/${owner.workspaceId}`, outsider.token);

    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual(someoneElses.json());
  });

  it("returns 400 (not 500) for an invalid UUID", async () => {
    const { token } = await newUserWithWorkspace();

    const res = await getAs("/workspaces/abc", token);

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 401 before validating params when logged out", async () => {
    const res = await getAs("/workspaces/abc");

    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe("UNAUTHENTICATED");
  });
});
