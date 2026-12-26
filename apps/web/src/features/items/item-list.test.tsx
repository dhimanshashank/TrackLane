import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { apiError, json, mockFetch, type Handler } from "../../test/mock-fetch";
import {
  itemsPath,
  makeRecord,
  makeRound,
  makeRow,
  NO_COUNTS,
  recordPath,
  streamPath,
} from "../../test/fixtures";
import { renderApp } from "../../test/render";
import { signOutFromMenu } from "../../test/shell";

const USER = { id: "u1", email: "ana@example.com", first_name: "Ana", last_name: null };
const WORKSPACES = {
  workspaces: [{ id: "w1", name: "Demo Studio", key_prefix: "DEMO", role: "owner" }],
};

// The calls every test needs: the session, the workspaces and the counts.
function app(extra: Record<string, Handler>, counts = NO_COUNTS) {
  return mockFetch({
    "GET /auth/me": () => json(200, { user: USER }),
    "GET /workspaces": () => json(200, WORKSPACES),
    "GET /workspaces/w1/items/counts": () => json(200, { counts }),
    ...extra,
  });
}

const page = (items: ReturnType<typeof makeRow>[], next_cursor: string | null = null) =>
  json(200, { items, next_cursor });

describe("workspace routing", () => {
  it("sends /w to the first workspace", async () => {
    app({ [itemsPath("w1", "active")]: () => page([]) });
    const { router } = renderApp("/w");

    await screen.findByRole("heading", { name: "Active work" });
    expect(router.state.location.pathname).toBe("/w/w1");
  });

  it("shows a dead end for a workspace that is not yours, and asks for no items", async () => {
    const { calls } = app({});
    renderApp("/w/someone-elses");

    await screen.findByRole("heading", { name: "You cannot open this workspace" });
    expect(calls.some((call) => call.path.includes("/items"))).toBe(false);
  });

  it("shows Connection lost when the workspaces cannot be loaded, and Retry works", async () => {
    let fail = true;
    app({
      "GET /workspaces": () => (fail ? apiError(500, "INTERNAL", "Boom") : json(200, WORKSPACES)),
      [itemsPath("w1", "active")]: () => page([]),
    });
    renderApp("/w/w1");
    const user = userEvent.setup();

    await screen.findByRole("heading", { name: "Connection lost" });
    fail = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByRole("heading", { name: "Active work" });
  });
});

describe("item list", () => {
  it("groups the rows and shows the counts in the sidebar, not a second time on the page", async () => {
    app(
      {
        [itemsPath("w1", "active")]: () =>
          page([
            makeRow(1, { title: "Export reports", status: "in_progress" }),
            makeRow(2, { title: "Fix login", status: "blocked" }),
          ]),
      },
      { in_progress: 4, blocked: 2, done: 9 },
    );
    renderApp("/w/w1");

    await screen.findByRole("link", { name: /DEMO-1 Export reports/ });
    expect(screen.getByRole("link", { name: /DEMO-2 Fix login/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /In progress/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Blocked/ })).toBeTruthy();

    const tabs = within(screen.getByRole("navigation", { name: "Main" }));
    expect(within(screen.getByRole("main")).queryByRole("navigation")).toBeNull();
    await waitFor(() =>
      expect(tabs.getByRole("link", { name: /Active work/ }).textContent).toContain("6"),
    );
    expect(tabs.getByRole("link", { name: /Blocked/ }).textContent).toContain("2");
    expect(tabs.getByRole("link", { name: /Done recently/ }).textContent).toContain("9");
  });

  it("links a row to the item screen", async () => {
    app({
      [itemsPath("w1", "active")]: () => page([makeRow(14)]),
      [recordPath("w1", 14)]: () => json(200, makeRecord(14, [makeRound(1)], { title: "Export" })),
      [streamPath("w1", 14, 1)]: () => json(200, { items: [], next_cursor: null }),
    });
    const { router } = renderApp("/w/w1");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("link", { name: /DEMO-14/ }));
    expect(router.state.location.pathname).toBe("/w/w1/items/14");
    await screen.findByRole("heading", { name: "Export" });
  });

  it("changes the URL and the request when another view is clicked", async () => {
    const { calls } = app({
      [itemsPath("w1", "active")]: () => page([makeRow(1, { title: "Still going" })]),
      [itemsPath("w1", "blocked")]: () =>
        page([makeRow(2, { title: "Stuck on review", status: "blocked" })]),
    });
    const { router } = renderApp("/w/w1");
    const user = userEvent.setup();

    await screen.findByRole("link", { name: /Still going/ });
    const tabs = within(screen.getByRole("navigation", { name: "Main" }));
    await user.click(tabs.getByRole("link", { name: /Blocked/ }));

    await screen.findByRole("link", { name: /Stuck on review/ });
    expect(router.state.location.search).toBe("?status=blocked");
    expect(calls.map((call) => call.path)).toContain(
      "/workspaces/w1/items?status=blocked&limit=20",
    );
    expect(screen.queryByRole("link", { name: /Still going/ })).toBeNull();
  });

  it("marks only the current view in the sidebar", async () => {
    app({ [itemsPath("w1", "blocked")]: () => page([]) });
    renderApp("/w/w1?status=blocked");
    await screen.findByText("Nothing is blocked.");

    const nav = within(screen.getByRole("navigation", { name: "Main" }));
    const current = nav.getAllByRole("link").filter((link) => link.getAttribute("aria-current"));
    expect(current.map((link) => link.textContent)).toEqual([expect.stringContaining("Blocked")]);
  });

  it("uses the active tab for an unknown ?status=", async () => {
    const { calls } = app({ [itemsPath("w1", "active")]: () => page([]) });
    renderApp("/w/w1?status=nonsense");

    await screen.findByRole("heading", { name: "Active work" });
    expect(calls.map((call) => call.path)).toContain("/workspaces/w1/items?status=active&limit=20");
  });

  it("shows more rows with the cursor and keeps the first rows", async () => {
    const { calls } = app({
      [itemsPath("w1", "active")]: () => page([makeRow(1, { title: "First page" })], "abc"),
      [itemsPath("w1", "active", "abc")]: () => page([makeRow(2, { title: "Second page" })]),
    });
    renderApp("/w/w1");
    const user = userEvent.setup();

    await screen.findByRole("link", { name: /First page/ });
    await user.click(screen.getByRole("button", { name: "Show more" }));

    await screen.findByRole("link", { name: /Second page/ });
    expect(screen.getByRole("link", { name: /First page/ })).toBeTruthy();
    expect(calls.map((call) => call.path)).toContain(
      "/workspaces/w1/items?status=active&limit=20&cursor=abc",
    );
    // The last page has no cursor, so the button goes away.
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("says so when a page of more rows fails, and keeps the rows", async () => {
    app({
      [itemsPath("w1", "active")]: () => page([makeRow(1, { title: "First page" })], "abc"),
      [itemsPath("w1", "active", "abc")]: () => apiError(500, "INTERNAL", "Boom"),
    });
    renderApp("/w/w1");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Show more" }));
    await screen.findByText("Could not load more items.");
    expect(screen.getByRole("link", { name: /First page/ })).toBeTruthy();
  });

  it("shows the empty text of the tab", async () => {
    app({ [itemsPath("w1", "done")]: () => page([]) });
    renderApp("/w/w1?status=done");

    await screen.findByText("Nothing is done yet.");
  });

  it("shows a banner when the list fails, and Retry loads it", async () => {
    let fail = true;
    app({
      [itemsPath("w1", "active")]: () =>
        fail ? apiError(500, "INTERNAL", "Boom") : page([makeRow(1, { title: "Back again" })]),
    });
    renderApp("/w/w1");
    const user = userEvent.setup();

    await screen.findByText("Could not load the items");
    fail = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByRole("link", { name: /Back again/ });
  });
});

describe("sidebar", () => {
  it("shows the workspace and signs out", async () => {
    let signedIn = true;
    mockFetch({
      "GET /auth/me": () =>
        signedIn ? json(200, { user: USER }) : apiError(401, "UNAUTHENTICATED", "Login required"),
      "GET /workspaces": () => json(200, WORKSPACES),
      "GET /workspaces/w1/items/counts": () => json(200, { counts: NO_COUNTS }),
      [itemsPath("w1", "active")]: () => page([]),
      "POST /auth/logout": () => {
        signedIn = false;
        return new Response(null, { status: 204 });
      },
    });
    const { router } = renderApp("/w/w1");
    const user = userEvent.setup();

    const sidebar = within(await screen.findByRole("complementary", { name: "Workspace" }));
    expect(sidebar.getByText("Demo Studio")).toBeTruthy();
    expect(sidebar.getByText("DEMO")).toBeTruthy();
    expect(sidebar.getByText("Ana")).toBeTruthy();

    await signOutFromMenu(user);
    await screen.findByRole("heading", { name: "Sign in" });
    expect(router.state.location.pathname).toBe("/signin");
  });
});
