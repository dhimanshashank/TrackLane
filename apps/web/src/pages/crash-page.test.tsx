import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { json, mockFetch } from "../test/mock-fetch";
import { shellMocks } from "../test/fixtures";
import { renderApp } from "../test/render";
import { CrashPage } from "./CrashPage";

// The list page throws while it draws. Only the real routes can show that the error page is
// wired in, so this goes through renderApp, not through a router that the test built.
vi.mock("../features/items/ItemListPage", () => ({
  ItemListPage: () => {
    throw new Error("the list broke");
  },
}));

function Broken(): never {
  throw new Error("boom");
}

describe("CrashPage", () => {
  it("replaces a screen that throws while it draws", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const router = createMemoryRouter([
      { errorElement: <CrashPage />, children: [{ path: "/", element: <Broken /> }] },
    ]);
    render(<RouterProvider router={router} />);

    await screen.findByRole("heading", { name: "Something broke" });
    screen.getByRole("button", { name: "Reload the page" });
    screen.getByRole("link", { name: "Go to the home page" });
    log.mockRestore();
  });

  it("is what the real routes show when a screen throws", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetch({
      "GET /auth/me": () =>
        json(200, {
          user: { id: "u1", email: "a@example.com", first_name: "Ana", last_name: null },
        }),
      "GET /workspaces": () =>
        json(200, { workspaces: [{ id: "w1", name: "Demo", key_prefix: "DEMO", role: "owner" }] }),
      ...shellMocks(),
    });
    renderApp("/w/w1");

    await screen.findByRole("heading", { name: "Something broke" });
    log.mockRestore();
  });
});
