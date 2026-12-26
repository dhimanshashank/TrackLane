export class ApiError extends Error {
  constructor(
    readonly status: number, // 0 = the server did not answer
    readonly code: string, // the API's error code, or NETWORK, HTTP_ERROR or BAD_RESPONSE
    message: string,
    readonly details?: unknown,
    readonly retryAfter?: number, // seconds. Only for 429
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Options = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
};

// The API's error shape: { error: { code, message, details? } }.
function readError(data: unknown) {
  if (typeof data !== "object" || data === null || !("error" in data)) return undefined;
  const { error } = data;
  if (typeof error !== "object" || error === null) return undefined;

  const { code, message, details } = error as Record<string, unknown>;
  if (typeof code !== "string" || typeof message !== "string") return undefined;
  return { code, message, details };
}

function readRetryAfter(res: Response) {
  const raw = res.headers.get("retry-after");
  const seconds = raw === null ? Number.NaN : Number(raw);
  return Number.isFinite(seconds) ? seconds : undefined;
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const hasBody = options.body !== undefined;

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? "GET",
      // Fastify answers 400 to a JSON content type with an empty body (POST /auth/logout).
      headers: hasBody ? { "content-type": "application/json" } : undefined,
      body: hasBody ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (error) {
    // A cancel by TanStack Query is not an error to show.
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, "NETWORK", "Cannot reach the server");
  }

  // Text first: when the API is down, the proxy answers with an empty or non-JSON body.
  // A 204 is read too: Chrome reports an answer that nobody reads as ERR_ABORTED.
  const text = await res.text();
  if (res.status === 204) return undefined as T;

  let data: unknown;
  let parsed = true;
  try {
    data = text === "" ? undefined : JSON.parse(text);
  } catch {
    parsed = false;
  }

  if (!res.ok) {
    const error = parsed ? readError(data) : undefined;
    throw new ApiError(
      res.status,
      error?.code ?? "HTTP_ERROR",
      error?.message ?? (res.statusText || "Request failed"),
      error?.details,
      res.status === 429 ? readRetryAfter(res) : undefined,
    );
  }

  if (!parsed) throw new ApiError(res.status, "BAD_RESPONSE", "The server sent an invalid answer");
  return data as T;
}
