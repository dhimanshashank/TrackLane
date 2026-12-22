import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { SESSION_COOKIE } from "../src/modules/auth/session-token";
import { useTestApp } from "./helpers";

const DOMAIN = "@account.example.test";
const PASSWORD = "password123";
const { app, send } = useTestApp(DOMAIN);

const tokenOf = (res: { cookies: { name: string; value: string }[] }) =>
  res.cookies.find((c) => c.name === SESSION_COOKIE)!.value;

async function signup(extra: Record<string, unknown> = {}) {
  const email = `user-${randomUUID()}${DOMAIN}`;
  const res = await app.inject({
    method: "POST",
    url: "/auth/signup",
    payload: { email, password: PASSWORD, first_name: "Ada", last_name: "Lovelace", ...extra },
  });
  return { email, token: tokenOf(res) };
}

async function login(email: string, password = PASSWORD) {
  const res = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { email, password },
    headers: { "user-agent": "second-device" },
  });
  return tokenOf(res);
}

describe("PATCH /auth/me", () => {
  it("changes the name without asking for a password", async () => {
    const { token } = await signup();
    const res = await send("PATCH", "/auth/me", token, {
      first_name: "Grace",
      last_name: "Hopper",
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().user).toMatchObject({ first_name: "Grace", last_name: "Hopper" });
    expect(res.json().user).not.toHaveProperty("password_hash");

    const me = await send("GET", "/auth/me", token);
    expect(me.json().user.first_name).toBe("Grace");
  });

  it("clears the last name with null", async () => {
    const { token } = await signup();
    const res = await send("PATCH", "/auth/me", token, { last_name: null });

    expect(res.json().user.last_name).toBeNull();
  });

  it("refuses a new email without the current password", async () => {
    const { token } = await signup();
    const res = await send("PATCH", "/auth/me", token, { email: `new-${randomUUID()}${DOMAIN}` });

    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("PASSWORD_REQUIRED");
  });

  it("refuses a new email with the wrong password", async () => {
    const { token } = await signup();
    const res = await send("PATCH", "/auth/me", token, {
      email: `new-${randomUUID()}${DOMAIN}`,
      current_password: "not-the-password",
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("WRONG_PASSWORD");
  });

  it("changes the email, lowercased, and the new email signs in", async () => {
    const { token } = await signup();
    const email = `New-${randomUUID()}${DOMAIN}`;
    const res = await send("PATCH", "/auth/me", token, { email, current_password: PASSWORD });

    expect(res.statusCode).toBe(200);
    expect(res.json().user.email).toBe(email.toLowerCase());
    expect(await login(email.toLowerCase())).toBeTruthy();
  });

  it("answers 409 when another account has the email", async () => {
    const first = await signup();
    const second = await signup();
    const res = await send("PATCH", "/auth/me", second.token, {
      email: first.email,
      current_password: PASSWORD,
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("EMAIL_TAKEN");
  });

  it("accepts the same email without asking for a password", async () => {
    const { email, token } = await signup();
    const res = await send("PATCH", "/auth/me", token, { email, first_name: "Ada" });

    expect(res.statusCode).toBe(200);
  });

  it("rejects an empty body", async () => {
    const { token } = await signup();
    expect((await send("PATCH", "/auth/me", token, {})).statusCode).toBe(400);
  });

  it("needs a session", async () => {
    const res = await app.inject({
      method: "PATCH",
      url: "/auth/me",
      payload: { first_name: "X" },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe("POST /auth/password", () => {
  it("refuses the wrong current password and changes nothing", async () => {
    const { email, token } = await signup();
    const res = await send("POST", "/auth/password", token, {
      current_password: "wrong-password",
      new_password: "another-password",
    });

    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe("WRONG_PASSWORD");
    expect(await login(email)).toBeTruthy();
  });

  it("rejects a new password that is too short or the same", async () => {
    const { token } = await signup();
    const short = await send("POST", "/auth/password", token, {
      current_password: PASSWORD,
      new_password: "short",
    });
    const same = await send("POST", "/auth/password", token, {
      current_password: PASSWORD,
      new_password: PASSWORD,
    });

    expect(short.statusCode).toBe(400);
    expect(same.statusCode).toBe(400);
  });

  it("signs out the other devices, keeps this one, and the new password works", async () => {
    const { email, token } = await signup();
    const other = await login(email);

    const res = await send("POST", "/auth/password", token, {
      current_password: PASSWORD,
      new_password: "another-password",
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ signed_out: 1 });
    expect((await send("GET", "/auth/me", token)).statusCode).toBe(200);
    expect((await send("GET", "/auth/me", other)).statusCode).toBe(401);

    const old = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: { email, password: PASSWORD },
    });
    expect(old.statusCode).toBe(401);
    expect(await login(email, "another-password")).toBeTruthy();
  });

  it("does not touch the sessions of another user", async () => {
    const mine = await signup();
    const theirs = await signup();

    await send("POST", "/auth/password", mine.token, {
      current_password: PASSWORD,
      new_password: "another-password",
    });

    expect((await send("GET", "/auth/me", theirs.token)).statusCode).toBe(200);
  });
});

describe("sessions", () => {
  it("lists live sessions and marks this one", async () => {
    const { email, token } = await signup();
    await login(email);

    const res = await send("GET", "/auth/sessions", token);
    const sessions = res.json().sessions as { current: boolean; user_agent: string | null }[];

    expect(sessions).toHaveLength(2);
    expect(sessions.filter((s) => s.current)).toHaveLength(1);
    expect(sessions.find((s) => !s.current)!.user_agent).toBe("second-device");
    expect(JSON.stringify(sessions)).not.toContain("token_hash");
  });

  it("signs out every other device and keeps this one", async () => {
    const { email, token } = await signup();
    const a = await login(email);
    const b = await login(email);

    const res = await send("DELETE", "/auth/sessions/others", token);

    expect(res.json()).toEqual({ signed_out: 2 });
    expect((await send("GET", "/auth/me", token)).statusCode).toBe(200);
    expect((await send("GET", "/auth/me", a)).statusCode).toBe(401);
    expect((await send("GET", "/auth/me", b)).statusCode).toBe(401);
  });

  it("does not list or remove the sessions of another user", async () => {
    const mine = await signup();
    const theirs = await signup();

    expect((await send("GET", "/auth/sessions", mine.token)).json().sessions).toHaveLength(1);
    await send("DELETE", "/auth/sessions/others", mine.token);
    expect((await send("GET", "/auth/me", theirs.token)).statusCode).toBe(200);
  });
});
