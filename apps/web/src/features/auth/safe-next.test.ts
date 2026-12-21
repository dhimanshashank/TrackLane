import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it.each([
    ["/", "/"],
    ["/w/1/items/2", "/w/1/items/2"],
    ["/w/1?status=active", "/w/1?status=active"],
  ])("allows the path %s", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });

  it.each([
    null,
    "",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "evil.example",
  ])("sends %s to /", (input) => {
    expect(safeNext(input)).toBe("/");
  });
});
