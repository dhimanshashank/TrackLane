import { randomUUID } from "node:crypto";
import type { Config } from "../src/config";
import { buildApp } from "../src/app";
// SESSION_COOKIE now lives in session-token.ts (moved out of auth.routes to break the routes ↔ plugin import cycle).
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

const EMAIL_DOMAIN = "@routes.example.test";
const PASSWORD = "password123";
const WEB_ORIGIN = testConfig.WEB_ORIGIN; // the one origin the CSRF check trusts
const EVIL_ORIGIN = "https://evil.example";

const uniqueEmail = () => `user-${randomUUID()}${EMAIL_DOMAIN}`;

// Each helper for test one behavior
let app: ReturnType<typeof buildApp>;

function signup(body: Record<string, unknown>) {
  return app.inject({ method: "POST", url: "/auth/signup", payload: body });
}

function login(body: Record<string, unknown>) {
  return app.inject({ method: "POST", url: "/auth/login", payload: body });
}

function logout(token?: string) {
  return app.inject({
    method: "POST",
    url: "/auth/logout",
    cookies: token ? { [SESSION_COOKIE]: token } : {},
  });
}

function me(token?: string) {
  return app.inject({
    method: "GET",
    url: "/auth/me",
    cookies: token ? { [SESSION_COOKIE]: token } : {},
  });
}

function sessionCookie(res: Awaited<ReturnType<typeof signup>>) {
  return res.cookies.find((c) => c.name === SESSION_COOKIE);
}

async function countSessions(userId: string) {
  const rows = await app.db
    .selectFrom("sessions")
    .select("id")
    .where("user_id", "=", userId)
    .execute();
  return rows.length;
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

// POST /auth/signup
describe("POST /auth/signup", () => {
  it("creates the user and sets a secure session cookie", async () => {
    const email = uniqueEmail();

    const res = await signup({ email, password: PASSWORD, first_name: "Test" });

    expect(res.statusCode).toBe(201);
    expect(res.json().user).toMatchObject({ email, first_name: "Test", last_name: null });
    expect(sessionCookie(res)).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  });

  it("never returns the password hash or the token in the body", async () => {
    const res = await signup({ email: uniqueEmail(), password: PASSWORD, first_name: "Test" });

    expect(res.statusCode).toBe(201);
    expect(res.json().user).not.toHaveProperty("password_hash");
    expect(res.body).not.toContain(sessionCookie(res)!.value);
  });

  it("creates a workspace with the user as owner", async () => {
    const email = uniqueEmail();
    const res = await signup({ email, password: PASSWORD, first_name: "Test" });
    const userId = res.json().user.id;

    const membership = await app.db
      .selectFrom("workspace_members")
      .select("role")
      .where("user_id", "=", userId)
      .executeTakeFirst();

    expect(membership?.role).toBe("owner");
  });

  it("stores the email lowercased", async () => {
    const email = uniqueEmail().toUpperCase();
    const res = await signup({ email, password: PASSWORD, first_name: "Test" });

    expect(res.statusCode).toBe(201);
    expect(res.json().user.email).toBe(email.toLowerCase());
  });

  it("returns 409 EMAIL_TAKEN for a duplicate email", async () => {
    const email = uniqueEmail();
    const first = await signup({ email, password: PASSWORD, first_name: "Test" });
    const second = await signup({ email, password: PASSWORD, first_name: "Test" });

    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe("EMAIL_TAKEN");
  });

  it("returns 400 VALIDATION_ERROR for a bad body", async () => {
    const res = await signup({ email: "nope", password: "short", first_name: "  " });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
    expect(Object.keys(res.json().error.details.fieldErrors)).toEqual(
      expect.arrayContaining(["email", "password", "first_name"]),
    );
  });
});

// POST /auth/login
describe("POST /auth/login", () => {
  const email = uniqueEmail();

  beforeAll(async () => {
    await signup({ email, password: PASSWORD, first_name: "Login" });
  });

  it("returns 200, the user and a new session cookie", async () => {
    const res = await login({ email, password: PASSWORD, stay_signed_in: true });

    expect(res.statusCode).toBe(200);
    expect(res.json().user.email).toBe(email);
    expect(res.json().user).not.toHaveProperty("password_hash");
    expect(sessionCookie(res)).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  });

  it("accepts the email in a different case", async () => {
    const res = await login({ email: email.toUpperCase(), password: PASSWORD });

    expect(res.statusCode).toBe(200);
  });

  it("returns 401 INVALID_CREDENTIALS for a wrong password", async () => {
    const res = await login({ email, password: "wrong-password" });

    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe("INVALID_CREDENTIALS");
  });

  it("gives an unknown email exactly the same response as a wrong password", async () => {
    const wrongPassword = await login({ email, password: "wrong-password" });
    const unknownEmail = await login({ email: uniqueEmail(), password: "wrong-password" });

    expect(unknownEmail.statusCode).toBe(401);
    expect(unknownEmail.json()).toEqual(wrongPassword.json());
  });

  it("does not set a cookie when login fails", async () => {
    const res = await login({ email, password: "wrong-password" });

    expect(res.statusCode).toBe(401);
    expect(sessionCookie(res)).toBeUndefined();
  });
});

// POST /auth/logout
describe("POST /auth/logout", () => {
  it("returns 204 and clears the cookie", async () => {
    const res = await signup({ email: uniqueEmail(), password: PASSWORD, first_name: "Out" });
    const token = sessionCookie(res)!.value;

    const out = await logout(token);

    expect(out.statusCode).toBe(204);
    expect(sessionCookie(out)?.value).toBe("");
  });

  it("deletes the session row", async () => {
    const res = await signup({ email: uniqueEmail(), password: PASSWORD, first_name: "Out" });
    const token = sessionCookie(res)!.value;
    const userId = res.json().user.id;

    expect(await countSessions(userId)).toBe(1);

    const out = await logout(token);

    expect(out.statusCode).toBe(204);
    expect(await countSessions(userId)).toBe(0);
  });

  it("returns 204 even without a cookie", async () => {
    const out = await logout();

    expect(out.statusCode).toBe(204);
  });
});

// GET /auth/me
describe("GET /auth/me", () => {
  it("returns 401 UNAUTHENTICATED without a cookie", async () => {
    const res = await me();

    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe("UNAUTHENTICATED");
  });

  it("returns the current user for a signup session", async () => {
    const email = uniqueEmail();
    const res = await signup({ email, password: PASSWORD, first_name: "Test" });
    const token = sessionCookie(res)!.value;

    const out = await me(token);

    expect(out.statusCode).toBe(200);
    expect(out.json().user).toEqual(res.json().user);
    expect(out.json().user).not.toHaveProperty("password_hash");
  });

  it("works with a session created by login", async () => {
    const email = uniqueEmail();
    await signup({ email, password: PASSWORD, first_name: "Test" }); // its cookie is ignored
    const loginRes = await login({ email, password: PASSWORD });
    const token = sessionCookie(loginRes)!.value;

    const out = await me(token);

    expect(out.statusCode).toBe(200);
    expect(out.json().user.email).toBe(email);
  });

  it("returns 401 after logout with the same token", async () => {
    const res = await signup({ email: uniqueEmail(), password: PASSWORD, first_name: "Out" });
    const token = sessionCookie(res)!.value;

    expect((await me(token)).statusCode).toBe(200);
    await logout(token);
    const out = await me(token);

    expect(out.statusCode).toBe(401);
    expect(out.json().error.code).toBe("UNAUTHENTICATED");
  });

  it("returns 401 for an expired session", async () => {
    const res = await signup({ email: uniqueEmail(), password: PASSWORD, first_name: "Old" });
    const token = sessionCookie(res)!.value;
    const userId = res.json().user.id;

    await app.db
      .updateTable("sessions")
      .set({ expires_at: new Date(0) })
      .where("user_id", "=", userId)
      .execute();

    const out = await me(token);

    expect(out.statusCode).toBe(401);
    expect(out.json().error.code).toBe("UNAUTHENTICATED");
  });

  it("returns 401 (not 500) for a garbage cookie", async () => {
    const out = await me("not-a-real-token");

    expect(out.statusCode).toBe(401);
    expect(out.json().error.code).toBe("UNAUTHENTICATED");
  });
});

// CSRF protection, end to end through the real app.
// The decision rules are unit-tested in csrf.test.ts; these tests prove the hook is
// actually registered and runs BEFORE the route handlers.
// Note: every other test in this file sends neither Origin nor Sec-Fetch-Site, so it's
// treated like curl (not a browser) and allowed. That's the Go-style rule 6.
describe("CSRF protection", () => {
  it("blocks a forged cross-site logout and keeps the session alive", async () => {
    const res = await signup({ email: uniqueEmail(), password: PASSWORD, first_name: "Victim" });
    const token = sessionCookie(res)!.value;

    // What an evil page's <form enctype="text/plain"> would send, with the victim's cookie.
    const forged = await app.inject({
      method: "POST",
      url: "/auth/logout",
      headers: { origin: EVIL_ORIGIN, "content-type": "text/plain" },
      cookies: { [SESSION_COOKIE]: token },
      payload: "",
    });

    expect(forged.statusCode).toBe(403);
    expect(forged.json().error.code).toBe("CSRF_ORIGIN_MISMATCH");
    // The real proof: the victim is still logged in.
    expect((await me(token)).statusCode).toBe(200);
  });

  it("allows login from our web app's origin", async () => {
    const email = uniqueEmail();
    await signup({ email, password: PASSWORD, first_name: "Web" });

    const res = await app.inject({
      method: "POST",
      url: "/auth/login",
      // What our real web app's browser sends when deployed on a sibling subdomain.
      headers: { origin: WEB_ORIGIN, "sec-fetch-site": "same-site" },
      payload: { email, password: PASSWORD },
    });

    expect(res.statusCode).toBe(200);
    expect(sessionCookie(res)).toBeDefined();
  });

  it("blocks login from a cross-site page (login CSRF)", async () => {
    const email = uniqueEmail();
    await signup({ email, password: PASSWORD, first_name: "Attacker" });

    // Login CSRF: an evil page logs the victim's browser into the ATTACKER's account.
    const res = await app.inject({
      method: "POST",
      url: "/auth/login",
      headers: { "sec-fetch-site": "cross-site" },
      payload: { email, password: PASSWORD },
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("CSRF_ORIGIN_MISMATCH");
    expect(sessionCookie(res)).toBeUndefined(); // no session was created
  });

  it("blocks signup from an old browser on an evil page (Origin fallback)", async () => {
    // No Sec-Fetch-Site (older browser), so the decision falls back to the Origin header.
    const email = uniqueEmail();
    const res = await app.inject({
      method: "POST",
      url: "/auth/signup",
      headers: { origin: EVIL_ORIGIN },
      payload: { email, password: PASSWORD, first_name: "Nope" },
    });

    expect(res.statusCode).toBe(403);
    // Blocked in onRequest, before the handler ran: no user row may exist.
    const user = await app.db
      .selectFrom("users")
      .select("id")
      .where("email", "=", email)
      .executeTakeFirst();
    expect(user).toBeUndefined();
  });

  it("lets GET /auth/me through even with an evil Origin (safe method)", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/auth/me",
      headers: { origin: EVIL_ORIGIN, "sec-fetch-site": "cross-site" },
    });

    // 401, not 403: the CSRF hook let it through, and the auth guard is what rejected it.
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe("UNAUTHENTICATED");
  });
});
