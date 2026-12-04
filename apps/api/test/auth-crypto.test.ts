import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../src/modules/auth/password";
import {
  generateSessionToken,
  hashSessionToken,
  sessionExpiresAt,
} from "../src/modules/auth/session-token";

const PASSWORD = "shashank_need_password";

describe("hashPassword", () => {
  it("returns an argon2id PHC string", async () => {
    const hash = await hashPassword(PASSWORD);

    expect(hash).toMatch(/^\$argon2id\$/);
  });

  it("produces a different hash each time for the same password", async () => {
    const hash1 = await hashPassword(PASSWORD);
    const hash2 = await hashPassword(PASSWORD);

    expect(hash1).not.toBe(hash2);
  });
});

describe("verifyPassword", () => {
  it("returns true for the correct password", async () => {
    const hash = await hashPassword(PASSWORD);

    expect(await verifyPassword(hash, PASSWORD)).toBe(true);
  });

  it("returns false for a wrong password", async () => {
    const hash = await hashPassword(PASSWORD);

    expect(await verifyPassword(hash, "wrong_password")).toBe(false);
  });
});

describe("generateSessionToken", () => {
  it("returns 43 base64url characters (32 random bytes)", () => {
    const token = generateSessionToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("returns a different token each call", () => {
    const token1 = generateSessionToken();
    const token2 = generateSessionToken();

    expect(token1).not.toBe(token2);
  });
});

describe("hashSessionToken", () => {
  it("matches the standard SHA-256 test vector", () => {
    expect(hashSessionToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("is deterministic and returns 64 hex characters", () => {
    const token = generateSessionToken();

    const hash1 = hashSessionToken(token);
    const hash2 = hashSessionToken(token);

    expect(hash1).toBe(hash2);
    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("sessionExpiresAt", () => {
  it("adds 30 days to the given time", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");

    const expires = sessionExpiresAt(now);

    expect(expires.toISOString()).toBe("2026-01-31T00:00:00.000Z");
  });
});
