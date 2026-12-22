import { vi } from "vitest";

export type Handler = (request: {
  path: string;
  method: string;
  body: unknown;
}) => Response | Promise<Response>;

export function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

export function apiError(
  status: number,
  code: string,
  message = code,
  headers: Record<string, string> = {},
  details?: unknown,
) {
  return json(status, { error: { code, message, details } }, headers);
}

// Replaces fetch. A request to a path that no handler knows is a test error, not a 404:
// then a forgotten route cannot hide behind a default.
export function mockFetch(handlers: Record<string, Handler>) {
  const calls: { path: string; method: string; body: unknown }[] = [];

  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace(/^\/api/, "");
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    const request = { path, method, body };
    calls.push(request);

    const handler = handlers[`${method} ${path}`];
    if (!handler) throw new Error(`No mock for ${method} ${path}`);
    return handler(request);
  });

  vi.stubGlobal("fetch", fn);
  return { calls, fn };
}
