import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import { SESSION_KEY } from "../features/auth/session";

// A 401, 404 or 429 will not change by itself, and a retry after 429 makes the limit worse.
export function shouldRetry(failureCount: number, error: Error) {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

export function createQueryClient(options: { retry?: boolean } = {}) {
  // Any call can find that the session ended (expired, or removed on the server).
  // Then the cached session must become "signed out", and the route guard sends the person
  // to the sign-in page.
  const onError = (error: Error) => {
    if (error instanceof ApiError && error.code === "UNAUTHENTICATED") {
      client.setQueryData(SESSION_KEY, null);
    }
  };

  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: { retry: options.retry === false ? false : shouldRetry },
    },
  });
  return client;
}
