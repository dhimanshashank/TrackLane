import { describe, expect, it } from "vitest";
import { firstInvalid, passwordHint, validateSignIn, validateSignUp } from "./validation";

describe("validateSignIn", () => {
  it("accepts a normal pair", () => {
    expect(validateSignIn({ email: "a@b.co", password: "x" })).toEqual({});
  });

  it("separates 'missing' from 'wrong shape' for the email", () => {
    expect(validateSignIn({ email: "", password: "x" }).email).toBe("Enter your email.");
    expect(validateSignIn({ email: "a@b", password: "x" }).email).toBe(
      "That is not a full email address.",
    );
  });

  it("does not apply the length rule at sign-in", () => {
    expect(validateSignIn({ email: "a@b.co", password: "x" }).password).toBeUndefined();
    expect(validateSignIn({ email: "a@b.co", password: "" }).password).toBe("Enter your password.");
  });
});

describe("validateSignUp", () => {
  const ok = { first_name: "Ana", email: "a@b.co", password: "12345678" };

  it("accepts 8 characters and refuses 7", () => {
    expect(validateSignUp(ok)).toEqual({});
    expect(validateSignUp({ ...ok, password: "1234567" }).password).toBe(
      "Use at least 8 characters.",
    );
  });

  it("refuses a first name of spaces", () => {
    expect(validateSignUp({ ...ok, first_name: "   " }).first_name).toBeDefined();
  });
});

describe("helpers", () => {
  it("counts down the password hint", () => {
    expect(passwordHint(0)).toBe("At least 8 characters.");
    expect(passwordHint(5)).toBe("3 more to go.");
    expect(passwordHint(8)).toBe("Long enough.");
  });

  it("focuses the first error in screen order", () => {
    expect(firstInvalid({ password: "x", email: "y" }, ["email", "password"])).toBe("email");
    expect(firstInvalid({}, ["email"])).toBeUndefined();
  });
});
