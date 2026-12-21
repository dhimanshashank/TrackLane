import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "../api/client";

export function Home() {
  const health = useQuery({
    queryKey: ["health"],
    queryFn: ({ signal }) => api<{ status: string }>("/health", { signal }),
  });

  let state: "loading" | "error" | "ok" = "loading";
  let text = "Checking the API";
  if (health.isError) {
    state = "error";
    text = `API: ${health.error instanceof ApiError ? health.error.code : "UNKNOWN"}`;
  } else if (health.isSuccess) {
    state = "ok";
    text = `API: ${health.data.status}`;
  }

  return (
    <main className="boot">
      <h1>tracklane</h1>
      <p className="tl-mono boot-status" data-state={state} role="status">
        {text}
      </p>
    </main>
  );
}
