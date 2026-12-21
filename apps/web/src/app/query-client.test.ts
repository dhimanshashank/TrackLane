import { describe, expect, it } from "vitest";
import { ApiError } from "../api/client";
import { shouldRetry } from "./query-client";

describe("shouldRetry", () => {
  it.each([400, 401, 404, 409, 429])("never retries a %i", (status) => {
    expect(shouldRetry(0, new ApiError(status, "X", "x"))).toBe(false);
  });

  it("retries a server error or a network failure twice, then stops", () => {
    const server = new ApiError(502, "HTTP_ERROR", "x");
    const network = new ApiError(0, "NETWORK", "x");
    expect(shouldRetry(0, server)).toBe(true);
    expect(shouldRetry(1, network)).toBe(true);
    expect(shouldRetry(2, server)).toBe(false);
  });

  it("retries an unknown error type with the same limit", () => {
    expect(shouldRetry(0, new Error("x"))).toBe(true);
    expect(shouldRetry(2, new Error("x"))).toBe(false);
  });
});
