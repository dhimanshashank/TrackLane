import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@tracklane/db";
import { buildApp } from "../src/app";
import { createRedis } from "../src/lib/redis";
import { scheduleSessionCleanup } from "../src/modules/auth/session-cleanup";
import { SESSION_COOKIE } from "../src/modules/auth/session-token";
import * as authRepo from "../src/modules/auth/auth.repository";
import { testConfig, useTestApp } from "./helpers";

const DOMAIN = "@hardening.example.test";
const { db, app } = useTestApp(DOMAIN);

const PASSWORD = "password123";
const DAY_MS = 24 * 60 * 60 * 1000;

const signup = (target = app, email = `user-${randomUUID()}${DOMAIN}`) =>
  target.inject({
    method: "POST",
    url: "/auth/signup",
    payload: { email, password: PASSWORD, first_name: "Test" },
  });

async function loginAs(stay: boolean | undefined) {
  const email = `user-${randomUUID()}${DOMAIN}`;
  const userId = (await signup(app, email)).json().user.id as string;
  await db.deleteFrom("sessions").where("user_id", "=", userId).execute();

  const res = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { email, password: PASSWORD, stay_signed_in: stay },
  });
  const session = await db
    .selectFrom("sessions")
    .select("expires_at")
    .where("user_id", "=", userId)
    .executeTakeFirstOrThrow();

  return {
    userId,
    cookie: res.cookies.find((c) => c.name === SESSION_COOKIE)!,
    days: (session.expires_at.getTime() - Date.now()) / DAY_MS,
  };
}

describe("stay signed in (U2)", () => {
  it.each([undefined, false])("gives a one-day browser session when it is %s", async (stay) => {
    const { cookie, days } = await loginAs(stay);

    expect(cookie.maxAge).toBeUndefined();
    expect(days).toBeCloseTo(1, 2);
  });

  it("gives a 30-day session when it is true", async () => {
    const { cookie, days } = await loginAs(true);

    expect(cookie.maxAge).toBe(30 * 24 * 60 * 60);
    expect(days).toBeCloseTo(30, 2);
  });
});

describe("expired session cleanup", () => {
  it("removes expired sessions and keeps the others", async () => {
    const expired = await loginAs(true);
    const live = await loginAs(true);
    await db
      .updateTable("sessions")
      .set({ expires_at: new Date(Date.now() - 1000) })
      .where("user_id", "=", expired.userId)
      .execute();

    expect(await authRepo.deleteExpiredSessions(db)).toBeGreaterThanOrEqual(1);

    const left = await db
      .selectFrom("sessions")
      .select("user_id")
      .where("user_id", "in", [expired.userId, live.userId])
      .execute();
    expect(left).toEqual([{ user_id: live.userId }]);
  });

  it("runs when the server starts", async () => {
    const { userId } = await loginAs(true);
    await db
      .updateTable("sessions")
      .set({ expires_at: new Date(0) })
      .where("user_id", "=", userId)
      .execute();
    const server = buildApp(testConfig(), { db: createDb(testConfig().DATABASE_URL) });
    scheduleSessionCleanup(server);

    await server.ready();

    await expect
      .poll(() => db.selectFrom("sessions").select("id").where("user_id", "=", userId).execute())
      .toEqual([]);
    await server.close();
  });
});

// The connection may be ready before the test asks, and then "ready" never fires again.
const connected = (redis: ReturnType<typeof createRedis>) =>
  redis.status === "ready"
    ? Promise.resolve()
    : new Promise<void>((resolve) => redis.once("ready", () => resolve()));

// Each app gets its own counter namespace, so runs never share counts.
function limitedApp(redisUrl: string, config = testConfig()) {
  const redis = createRedis(redisUrl, () => {});
  return {
    redis,
    server: buildApp(config, {
      db: createDb(config.DATABASE_URL),
      rateLimit: { redis, namespace: `test-limit-${randomUUID()}-` },
    }),
  };
}

const badLogin = (server: typeof app, headers?: Record<string, string>) =>
  server.inject({
    method: "POST",
    url: "/auth/login",
    headers,
    payload: { email: `nobody${DOMAIN}`, password: "wrong-password" },
  });

describe("login and sign-up limits", () => {
  const { server, redis } = limitedApp(testConfig().REDIS_URL);

  beforeAll(async () => {
    await connected(redis);
    await server.ready();
  });

  afterAll(async () => {
    await server.close();
  });

  it("returns 429 after 10 logins in a minute, and tells the client when to retry", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) statuses.push((await badLogin(server)).statusCode);

    const blocked = await badLogin(server);

    expect(statuses).toEqual(Array(10).fill(401));
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe("TOO_MANY_REQUESTS");
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("limits sign-up separately, and nothing else", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await signup(server)).statusCode);

    expect(statuses).toEqual([...Array(10).fill(201), 429]);
    expect((await server.inject({ method: "GET", url: "/health" })).statusCode).toBe(200);
  });

  it("ignores X-Forwarded-For when no proxy is trusted", async () => {
    const res = await badLogin(server, { "x-forwarded-for": "203.0.113.9" });

    expect(res.statusCode).toBe(429);
  });

  it("ignores an empty secret when no secret is set", async () => {
    const res = await badLogin(server, { "x-forwarded-for": "203.0.113.9", "x-origin-secret": "" });

    expect(res.statusCode).toBe(429);
  });
});

describe("behind a proxy, or without Redis", () => {
  it("counts each client behind a trusted proxy on its own", async () => {
    const { server, redis } = limitedApp(testConfig().REDIS_URL, {
      ...testConfig(),
      TRUSTED_PROXIES: "loopback",
    });
    await connected(redis);
    await server.ready();
    const from = (ip: string) => badLogin(server, { "x-forwarded-for": ip });
    for (let i = 0; i < 10; i++) await from("203.0.113.1");

    expect((await from("203.0.113.1")).statusCode).toBe(429);
    expect((await from("203.0.113.2")).statusCode).toBe(401);
    await server.close();
  });

  it("ignores X-Forwarded-For from an address that isn't the proxy", async () => {
    const { server, redis } = limitedApp(testConfig().REDIS_URL, {
      ...testConfig(),
      TRUSTED_PROXIES: "10.0.0.1",
    });
    await connected(redis);
    await server.ready();
    for (let i = 0; i < 10; i++) await badLogin(server, { "x-forwarded-for": `203.0.113.${i}` });

    const res = await badLogin(server, { "x-forwarded-for": "203.0.113.99" });

    expect(res.statusCode).toBe(429);
    await server.close();
  });

  describe("behind the host of the web app", () => {
    const ORIGIN_SECRET = "s".repeat(64);
    const { server, redis } = limitedApp(testConfig().REDIS_URL, {
      ...testConfig(),
      ORIGIN_SECRET,
    });
    const from = (ip: string, secret?: string) =>
      badLogin(server, {
        // What reaches us in production: the visitor, then the proxies on the way.
        "x-forwarded-for": `${ip}, 192.0.2.10, 10.0.0.1`,
        ...(secret === undefined ? {} : { "x-origin-secret": secret }),
      });

    beforeAll(async () => {
      await connected(redis);
      await server.ready();
    });

    afterAll(async () => {
      await server.close();
    });

    it("counts each visitor on their own", async () => {
      for (let i = 0; i < 10; i++) await from("203.0.113.1", ORIGIN_SECRET);

      expect((await from("203.0.113.1", ORIGIN_SECRET)).statusCode).toBe(429);
      expect((await from("203.0.113.2", ORIGIN_SECRET)).statusCode).toBe(401);
    });

    it("counts one IPv6 network as one visitor", async () => {
      for (let i = 1; i <= 10; i++) await from(`2001:db8:1:1::${i}`, ORIGIN_SECRET);

      expect((await from("2001:db8:1:1::99", ORIGIN_SECRET)).statusCode).toBe(429);
      expect((await from("2001:db8:1:2::1", ORIGIN_SECRET)).statusCode).toBe(401);
    });

    it("does not believe an address without the right secret", async () => {
      const wrong = "x".repeat(64);
      for (let i = 0; i < 10; i++) await from(`198.51.100.${i}`, i % 2 ? wrong : undefined);

      expect((await from("198.51.100.50")).statusCode).toBe(429);
      expect((await from("198.51.100.51", wrong)).statusCode).toBe(429);
      expect((await from("not-an-address", ORIGIN_SECRET)).statusCode).toBe(429);
    });

    it("saves the visitor's address with the session", async () => {
      const email = `user-${randomUUID()}${DOMAIN}`;
      const res = await server.inject({
        method: "POST",
        url: "/auth/signup",
        headers: { "x-forwarded-for": "203.0.113.7, 192.0.2.10", "x-origin-secret": ORIGIN_SECRET },
        payload: { email, password: PASSWORD, first_name: "Test" },
      });

      const session = await db
        .selectFrom("sessions")
        .select("ip")
        .where("user_id", "=", res.json().user.id)
        .executeTakeFirstOrThrow();
      expect(session.ip).toBe("203.0.113.7");
    });
  });

  it("still allows logins when Redis is down", async () => {
    const { server } = limitedApp("redis://127.0.0.1:1");

    const res = await badLogin(server);

    expect(res.statusCode).toBe(401);
    await server.close();
  });
});
