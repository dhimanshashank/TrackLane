import { describe, expect, it } from "vitest";
import { normalizePrefix, suggestPrefix, validateWorkspace } from "./new-workspace";

describe("normalizePrefix", () => {
  it.each([
    ["ab", "AB"],
    ["a1b2", "AB"],
    ["abcdefgh", "ABCDE"],
    ["  x-y ", "XY"],
    ["", ""],
  ])("%j -> %j", (raw, expected) => expect(normalizePrefix(raw)).toBe(expected));
});

describe("suggestPrefix", () => {
  it.each([
    ["Side projects", "SP"],
    ["Client work for Acme", "CWFA"],
    ["A B C D E F G", "ABCDE"],
    ["Acme", "ACM"],
    ["Ab", "AB"],
    ["a", "A"],
    ["2026", ""],
    ["  ", ""],
    ["Café noir", "CN"],
  ])("%j -> %j", (name, expected) => expect(suggestPrefix(name)).toBe(expected));
});

describe("validateWorkspace", () => {
  it("accepts a name and a key of 2 to 5 letters", () => {
    expect(validateWorkspace({ name: "Side", key_prefix: "SP" })).toEqual({});
    expect(validateWorkspace({ name: "Side", key_prefix: "ABCDE" })).toEqual({});
  });

  it.each(["", "A", "ABCDEF", "a1", "ab"])("refuses the key %j", (key_prefix) => {
    expect(validateWorkspace({ name: "Side", key_prefix }).key_prefix).toBeTruthy();
  });

  it("refuses a name of spaces", () => {
    expect(validateWorkspace({ name: "   ", key_prefix: "SP" }).name).toBeTruthy();
  });
});
