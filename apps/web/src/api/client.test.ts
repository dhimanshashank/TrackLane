import { describe, expect, it, vi } from "vitest";
import { api, ApiError } from "./client";
import { apiError, json, mockFetch } from "../test/mock-fetch";

describe("api client", () => {
  it("calls /api + path and sends JSON only when there is a body", async () => {
    const { calls, fn } = mockFetch({
      "GET /health": () => json(200, { status: "ok" }),
      "POST /auth/login": () => json(200, { ok: true }),
    });

    await api("/health");
    await api("/auth/login", { method: "POST", body: { a: 1 } });

    expect(fn.mock.calls[0]?.[0]).toBe("/api/health");
    const getInit = fn.mock.calls[0]?.[1] as RequestInit;
    expect(new Headers(getInit.headers).has("content-type")).toBe(false);
    const postInit = fn.mock.calls[1]?.[1] as RequestInit;
    expect(new Headers(postInit.headers).get("content-type")).toBe("application/json");
    expect(calls[1]?.body).toEqual({ a: 1 });
  });

  it("maps an API error body to ApiError", async () => {
    mockFetch({
      "GET /x": () => apiError(409, "EMAIL_TAKEN", "An account with this email already exists"),
    });
    await expect(api("/x")).rejects.toMatchObject({
      status: 409,
      code: "EMAIL_TAKEN",
      message: "An account with this email already exists",
    });
  });

  it("reads Retry-After on 429", async () => {
    mockFetch({
      "GET /x": () => apiError(429, "TOO_MANY_REQUESTS", "slow", { "retry-after": "42" }),
    });
    await expect(api("/x")).rejects.toMatchObject({ status: 429, retryAfter: 42 });
  });

  it("returns undefined on 204", async () => {
    mockFetch({ "POST /auth/logout": () => new Response(null, { status: 204 }) });
    await expect(api("/auth/logout", { method: "POST" })).resolves.toBeUndefined();
  });

  it("gives HTTP_ERROR when an error response is not JSON (for example a proxy 502)", async () => {
    mockFetch({
      "GET /x": () => new Response("Bad gateway", { status: 502, statusText: "Bad Gateway" }),
    });
    const error = await api("/x").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 502, code: "HTTP_ERROR" });
  });

  it("gives BAD_RESPONSE when a 200 body is not JSON", async () => {
    mockFetch({ "GET /x": () => new Response("<html>", { status: 200 }) });
    await expect(api("/x")).rejects.toMatchObject({ code: "BAD_RESPONSE" });
  });

  it("gives NETWORK when fetch itself fails", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    await expect(api("/x")).rejects.toMatchObject({ status: 0, code: "NETWORK" });
  });

  it("lets an abort pass through as an AbortError, not as an ApiError", async () => {
    const abort = new DOMException("aborted", "AbortError");
    vi.stubGlobal("fetch", () => Promise.reject(abort));
    await expect(api("/x")).rejects.toBe(abort);
  });
});
