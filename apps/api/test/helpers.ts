import { randomUUID } from "node:crypto";
import { afterAll, beforeAll } from "vitest";
import { createDb } from "@tracklane/db";
import type { Config } from "../src/config";
import { buildApp } from "../src/app";
import { SESSION_COOKIE } from "../src/modules/auth/session-token";

export function testConfig(overrides: Partial<Config> = {}): Config {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set; tests load it from the root .env");
  }

  return {
    NODE_ENV: "test",
    PORT: 3000,
    LOG_LEVEL: "silent",
    DATABASE_URL: databaseUrl,
    REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6380",
    WEB_ORIGIN: "http://localhost:5173",
    ...overrides,
  };
}

// Shared setup for test files. Each file passes its own email domain, so files that run in
// parallel never delete each other's data.
export function useTestApp(emailDomain: string, configOverrides: Partial<Config> = {}) {
  const config = testConfig(configOverrides);

  const db = createDb(config.DATABASE_URL);
  const app = buildApp(config, { db });

  beforeAll(async () => {
    await app.ready();
  });

  afterAll(async () => {
    const testUserIds = db
      .selectFrom("users")
      .select("id")
      .where("email", "like", `%${emailDomain}`);

    await db.deleteFrom("workspaces").where("created_by", "in", testUserIds).execute();
    await db.deleteFrom("users").where("email", "like", `%${emailDomain}`).execute();
    await app.close();
  });

  function send(
    method: "GET" | "POST" | "PATCH" | "DELETE",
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
        email: `user-${randomUUID()}${emailDomain}`,
        password: "password123",
        first_name: "Test",
      },
    });
    const token = res.cookies.find((c) => c.name === SESSION_COOKIE)!.value;
    const list = await send("GET", "/workspaces", token);
    const workspaceId = list.json().workspaces[0].id as string;
    return { token, workspaceId, itemsUrl: `/workspaces/${workspaceId}/items` };
  }

  // A user whose TL-1 has a branch and three stages.
  async function newUserWithItem() {
    const user = await newUser();
    const res = await send("POST", user.itemsUrl, user.token, {
      title: "Item",
      branch: { repo: "tracklane/web", ref: "feat/login" },
      stages: ["Plan", "Build", "Review"],
    });
    const { id, iteration } = res.json().item;
    return {
      ...user,
      itemUrl: `${user.itemsUrl}/1`,
      itemId: id as string,
      iterationId: iteration.id as string,
      stageIds: (iteration.stages as { id: string }[]).map((stage) => stage.id),
    };
  }

  // Every event after work_item.created.
  async function laterEvents(itemId: string) {
    return db
      .selectFrom("events")
      .select(["action", "iteration_id", "payload"])
      .where("work_item_id", "=", itemId)
      .where("action", "!=", "work_item.created")
      .orderBy("id")
      .execute();
  }

  return { app, db, send, newUser, newUserWithItem, laterEvents };
}
