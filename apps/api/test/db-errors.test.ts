import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, sql } from "@tracklane/db";
import type { Config } from "../src/config";
import { buildApp } from "../src/app";
import { isUniqueViolation, mapDbError } from "../src/lib/db-errors";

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

describe("mapDbError", () => {
  it.each([
    ["23505", 409, "ALREADY_EXISTS"],
    ["23503", 409, "REFERENCE_CONFLICT"],
    ["23514", 400, "CONSTRAINT_VIOLATION"],
    ["22021", 400, "INVALID_VALUE"],
    ["22P02", 400, "INVALID_VALUE"],
    ["22003", 400, "INVALID_VALUE"],
    ["22007", 400, "INVALID_VALUE"],
    ["22008", 400, "INVALID_VALUE"],
  ])("maps %s to %i %s", (pgCode, statusCode, code) => {
    expect(mapDbError({ code: pgCode })).toMatchObject({ statusCode, code });
  });

  it.each([
    ["a NOT NULL violation (our bug)", { code: "23502" }],
    ["a missing table (our bug)", { code: "42P01" }],
    ["a network error", { code: "ECONNREFUSED" }],
    ["a plain Error", new Error("boom")],
    ["a numeric code", { code: 23505 }],
    ["null", null],
    ["undefined", undefined],
  ])("leaves %s alone", (_name, err) => {
    expect(mapDbError(err)).toBeUndefined();
  });
});

describe("isUniqueViolation", () => {
  it("matches only the named constraint", () => {
    const err = { code: "23505", constraint: "users_email_key" };

    expect(isUniqueViolation(err, "users_email_key")).toBe(true);
    expect(isUniqueViolation(err, "another_key")).toBe(false);
    expect(isUniqueViolation({ ...err, code: "23503" }, "users_email_key")).toBe(false);
  });
});

// Each route breaks a real rule in Postgres. Every statement fails, so no rows are left behind.
describe("database errors over HTTP", () => {
  const email = `dup-${randomUUID()}@db-errors.example.test`;
  let app: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    app = buildApp(testConfig, { db: createDb(testConfig.DATABASE_URL) });

    app.get("/test/unique", async () => {
      const user = { email, first_name: "Test", password_hash: "x" };
      await app.db.insertInto("users").values([user, user]).execute();
    });
    app.get("/test/foreign-key", async () => {
      await app.db
        .insertInto("workspaces")
        .values({ name: "Test", key_prefix: "TL", created_by: randomUUID() })
        .execute();
    });
    app.get("/test/check", async () => {
      await app.db
        .insertInto("workspaces")
        .values({ name: "Test", key_prefix: "lowercase", created_by: randomUUID() })
        .execute();
    });
    app.get("/test/invalid-uuid", async () => {
      await app.db.selectFrom("users").select("id").where("id", "=", "abc").execute();
    });
    app.get("/test/missing-table", async () => {
      await sql`select 1 from no_such_table`.execute(app.db);
    });

    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([
    ["unique", 409, "ALREADY_EXISTS"],
    ["foreign-key", 409, "REFERENCE_CONFLICT"],
    ["check", 400, "CONSTRAINT_VIOLATION"],
    ["invalid-uuid", 400, "INVALID_VALUE"],
    ["missing-table", 500, "INTERNAL_SERVER_ERROR"],
  ])("%s → %i %s, without leaking database details", async (route, statusCode, code) => {
    const res = await app.inject({ method: "GET", url: `/test/${route}` });

    expect(res.statusCode).toBe(statusCode);
    expect(res.json().error.code).toBe(code);
    expect(res.body).not.toMatch(/users|workspaces|no_such_table|_key|_fkey|constraint "/);
    expect(res.body).not.toContain(email);
  });

  it("returns 400 (not 500) for a NUL character that passes Zod", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/auth/signup",
      payload: { email, password: "password123", first_name: "Te\u0000st" },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("INVALID_VALUE");
  });
});
