import { describe, expect, it } from "vitest";
import { loginSchema, signupSchema } from "../src/modules/auth/auth.schemas";

// A valid body. Each test changes one field, so a failure points at that field.
const validSignup = {
  email: "demo@example.com",
  password: "password123",
  first_name: "Demo",
  last_name: "User",
};

describe("signupSchema", () => {
  it("accepts a valid body", () => {
    const result = signupSchema.safeParse(validSignup);

    expect(result.success).toBe(true);
  });

  it("trims and lowercases the email", () => {
    const result = signupSchema.safeParse({ ...validSignup, email: "  Foo@Bar.COM " });

    expect(result.success).toBe(true);
    expect(result.data?.email).toBe("foo@bar.com");
  });

  it("rejects an invalid email", () => {
    const result = signupSchema.safeParse({ ...validSignup, email: "not-an-email" });

    expect(result.success).toBe(false);
  });

  it("rejects an email longer than 254 characters (the DB limit)", () => {
    const email = `${"a".repeat(245)}@example.com`; // 257 characters

    const result = signupSchema.safeParse({ ...validSignup, email });

    expect(result.success).toBe(false);
  });

  it("keeps the password exactly as typed, spaces included", () => {
    const result = signupSchema.safeParse({ ...validSignup, password: "  secret12  " });

    expect(result.data?.password).toBe("  secret12  ");
  });

  it("rejects a password shorter than 8 characters", () => {
    const result = signupSchema.safeParse({ ...validSignup, password: "short12" });

    expect(result.success).toBe(false);
  });

  it("rejects a password longer than 128 characters", () => {
    const result = signupSchema.safeParse({ ...validSignup, password: "a".repeat(129) });

    expect(result.success).toBe(false);
  });

  it("rejects a first_name that is only spaces", () => {
    const result = signupSchema.safeParse({ ...validSignup, first_name: "   " });

    expect(result.success).toBe(false);
  });

  it("trims first_name", () => {
    const result = signupSchema.safeParse({ ...validSignup, first_name: "  Demo  " });

    expect(result.data?.first_name).toBe("Demo");
  });

  it("accepts a missing last_name", () => {
    const { last_name: _omitted, ...withoutLastName } = validSignup;

    const result = signupSchema.safeParse(withoutLastName);

    expect(result.success).toBe(true);
    expect(result.data?.last_name).toBeUndefined();
  });

  it("rejects an empty last_name (the DB CHECK needs 1-100 characters or NULL)", () => {
    const result = signupSchema.safeParse({ ...validSignup, last_name: "" });

    expect(result.success).toBe(false);
  });

  it("strips unknown keys such as role (mass assignment)", () => {
    const result = signupSchema.safeParse({ ...validSignup, role: "owner" });

    expect(result.success).toBe(true);
    expect(result.data).not.toHaveProperty("role");
  });
});

describe("loginSchema", () => {
  it("normalises the email the same way signup does", () => {
    const result = loginSchema.safeParse({ email: "  Foo@Bar.COM ", password: "x" });

    expect(result.data?.email).toBe("foo@bar.com");
  });

  it("keeps the password exactly as typed, so it matches the signup hash", () => {
    const result = loginSchema.safeParse({ email: "a@b.co", password: "  secret12  " });

    expect(result.data?.password).toBe("  secret12  ");
  });

  it("does not apply the signup minimum length to the password", () => {
    const result = loginSchema.safeParse({ email: "a@b.co", password: "short" });

    expect(result.success).toBe(true);
  });

  it("rejects an empty password", () => {
    const result = loginSchema.safeParse({ email: "a@b.co", password: "" });

    expect(result.success).toBe(false);
  });
});
