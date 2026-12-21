import { createHash, randomBytes } from "node:crypto";

export const SESSION_TTL_DAYS = 30;
export const SESSION_TTL_SECONDS = SESSION_TTL_DAYS * 24 * 60 * 60;
// A login without "stay signed in" lasts one day at most (U2).
export const SHORT_SESSION_TTL_SECONDS = 24 * 60 * 60;

const TOKEN_BYTES = 32;

export function generateSessionToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function sessionExpiresAt(
  now: Date = new Date(),
  ttlSeconds: number = SESSION_TTL_SECONDS,
): Date {
  return new Date(now.getTime() + ttlSeconds * 1000);
}

export const SESSION_COOKIE = "tl_session";
