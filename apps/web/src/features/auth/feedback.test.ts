import { describe, expect, it } from "vitest";
import { ApiError } from "../../api/client";
import { toFormFeedback } from "./feedback";

describe("toFormFeedback", () => {
  it("INVALID_CREDENTIALS gives one message for both fields", () => {
    const feedback = toFormFeedback(new ApiError(401, "INVALID_CREDENTIALS", "x"));
    expect(feedback.banner?.title).toBe("Invalid email or password");
    expect(feedback.fieldErrors).toEqual({});
  });

  it("EMAIL_TAKEN offers the sign-in link", () => {
    expect(toFormFeedback(new ApiError(409, "EMAIL_TAKEN", "x")).signInLink).toBe(true);
  });

  it("TOO_MANY_REQUESTS carries the wait time", () => {
    const feedback = toFormFeedback(new ApiError(429, "TOO_MANY_REQUESTS", "x", undefined, 30));
    expect(feedback.retryAfter).toBe(30);
    expect(feedback.banner?.text).toContain("30 seconds");
  });

  it("VALIDATION_ERROR puts the message on the named field", () => {
    const feedback = toFormFeedback(
      new ApiError(400, "VALIDATION_ERROR", "x", {
        formErrors: [],
        fieldErrors: { email: ["bad"] },
      }),
    );
    expect(feedback.fieldErrors.email).toBeDefined();
    expect(feedback.banner).toBeUndefined();
  });

  it("VALIDATION_ERROR with no usable details falls back to the generic banner", () => {
    expect(toFormFeedback(new ApiError(400, "VALIDATION_ERROR", "x", null)).banner?.title).toBe(
      "Something went wrong",
    );
  });

  it("an unknown error does not show its raw text", () => {
    const feedback = toFormFeedback(new Error("secret internal text"));
    expect(JSON.stringify(feedback)).not.toContain("secret");
  });
});
