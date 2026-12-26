import { render } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router";
import { createQueryClient } from "../app/query-client";
import { routes } from "../app/routes";
import { Tips } from "../components/Tips";

// The real routes and the real query client, with the real API client.
// Only fetch is replaced (see mockFetch), so a test goes through every layer of the web app.
export function renderApp(path: string) {
  const queryClient = createQueryClient({ retry: false });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Tips />
    </QueryClientProvider>,
  );
  return { router, queryClient };
}
