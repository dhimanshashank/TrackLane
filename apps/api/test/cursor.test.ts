import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor } from "../src/lib/cursor";

const cursor = {
  ts: "2026-01-01T00:00:00.000900Z",
  id: "3f2b8c1e-5d4a-4b6f-9c7d-1e2f3a4b5c6d",
};

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

describe("cursor", () => {
  it("round-trips without losing microseconds", () => {
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it("is safe to put in a URL as it is", () => {
    const encoded = encodeCursor(cursor);

    expect(encodeURIComponent(encoded)).toBe(encoded);
  });

  it.each([
    ["an empty string", ""],
    ["text that isn't base64url JSON", "garbage"],
    ["JSON null", encode(null)],
    ["a missing id", encode({ ts: cursor.ts })],
    ["an id that isn't a UUID", encode({ ...cursor, id: "1 or 1=1" })],
    ["a timestamp without microseconds", encode({ ...cursor, ts: "2026-01-01T00:00:00Z" })],
    ["an impossible date", encode({ ...cursor, ts: "2026-02-30T00:00:00.000000Z" })],
  ])("rejects %s with 400 INVALID_CURSOR", (_name, value) => {
    expect(() => decodeCursor(value)).toThrow(
      expect.objectContaining({ statusCode: 400, code: "INVALID_CURSOR" }),
    );
  });
});
