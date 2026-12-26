import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Activity } from "../../api/account";
import { apiError, json, mockFetch, type Handler } from "../../test/mock-fetch";
import { itemsPath, makeRow, NO_COUNTS } from "../../test/fixtures";
import { renderApp } from "../../test/render";

const USER = { id: "u1", email: "ana@example.com", first_name: "Ana", last_name: null };
const WORKSPACES = {
  workspaces: [{ id: "w1", name: "Demo Studio", key_prefix: "DEMO", role: "owner" }],
};
const SOME = { in_progress: 2, blocked: 0, done: 0 };

const NO_ACTIVITY: Activity = {
  totals: {
    entries: 0,
    by_kind: { progress: 0, decision: 0, blocker: 0, context: 0 },
    since: null,
  },
  open_items: [],
  recent: [],
};

const ACTIVITY: Activity = {
  totals: {
    entries: 3,
    by_kind: { progress: 1, decision: 2, blocker: 0, context: 0 },
    since: null,
  },
  open_items: [
    {
      id: "i2",
      number: 3,
      key: "SP-3",
      title: "Other workspace item",
      status: "in_progress",
      workspace_id: "w2",
      current_iteration: { position: 1, type: "ui_fixes", closed_at: null },
      stage_progress: { done: 0, total: 1 },
      next_stage: null,
    },
    {
      id: "i1",
      number: 14,
      key: "DEMO-14",
      title: "Export reports as PDF",
      status: "in_progress",
      workspace_id: "w1",
      current_iteration: { position: 4, type: "bug_fix", closed_at: null },
      stage_progress: { done: 1, total: 3 },
      next_stage: { id: "s1", name: "Regression test", status: "pending" },
    },
  ],
  recent: [
    {
      id: "e1",
      kind: "progress",
      created_at: "2026-12-20T10:00:00.000Z",
      excerpt: "Asked QA for a seeded empty report.",
      workspace_id: "w1",
      key: "DEMO-14",
      number: 14,
      title: "Export reports as PDF",
      round: 4,
    },
  ],
};

function app(extra: Record<string, Handler> = {}, counts = SOME, activity = NO_ACTIVITY) {
  return mockFetch({
    "GET /auth/me": () => json(200, { user: USER }),
    "GET /workspaces": () => json(200, WORKSPACES),
    "GET /workspaces/w1/items/counts": () => json(200, { counts }),
    "GET /me/activity": () => json(200, activity),
    ...extra,
  });
}

const page = (items: ReturnType<typeof makeRow>[]) => json(200, { items, next_cursor: null });

describe("a new workspace", () => {
  const BRAND_NEW = { ...NO_COUNTS };

  it("shows the one thing to do, with the key of the first item", async () => {
    app({ [itemsPath("w1", "active")]: () => page([]) }, BRAND_NEW);
    renderApp("/w/w1");

    expect(await screen.findByRole("heading", { name: "Start DEMO-1" })).toBeTruthy();
    expect(screen.getByText("Round 1 opens here")).toBeTruthy();
  });

  it("asks for a title before any request", async () => {
    const { calls } = app({ [itemsPath("w1", "active")]: () => page([]) }, BRAND_NEW);
    renderApp("/w/w1");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Start DEMO-1" }));

    expect(screen.getByText("Give it a title first.")).toBeTruthy();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("makes the item with round 1 and goes to it", async () => {
    const { calls } = app(
      {
        [itemsPath("w1", "active")]: () => page([]),
        "POST /workspaces/w1/items": () =>
          json(201, { item: { id: "i1", number: 1, key: "DEMO-1", title: "First" } }),
        "GET /workspaces/w1/items/1/record": () => apiError(404, "WORK_ITEM_NOT_FOUND", "x"),
      },
      BRAND_NEW,
    );
    const { router } = renderApp("/w/w1");
    const user = userEvent.setup();

    const title = await screen.findByLabelText("Title of the first item");
    // The item does not exist yet, so the card must not say that it does.
    expect(screen.queryByText(/DEMO-1 is on record/)).toBeNull();
    await user.type(title, "  First  ");
    await user.click(screen.getByRole("button", { name: "Start DEMO-1" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/w/w1/items/1"));
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({
      title: "First",
      iteration_type: "initial_integration",
      stages: [],
    });
  });

  it("is not shown when the workspace has items in another tab", async () => {
    app({ [itemsPath("w1", "active")]: () => page([]) }, { in_progress: 0, blocked: 0, done: 4 });
    renderApp("/w/w1");

    expect(await screen.findByText(/No active work/)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Start DEMO-1" })).toBeNull();
  });
});

describe("pick up where you left off", () => {
  const rows = () => [makeRow(14)];

  it("shows the open round that the person wrote in last, in this workspace only", async () => {
    app({ [itemsPath("w1", "active")]: () => page(rows()) }, SOME, ACTIVITY);
    renderApp("/w/w1");

    const card = within(await screen.findByRole("region", { name: "Pick up where you left off" }));
    expect(card.getByText("Export reports as PDF")).toBeTruthy();
    expect(card.getByText(/Round 4 open, Bug fix/)).toBeTruthy();
    expect(card.getByText("Asked QA for a seeded empty report.")).toBeTruthy();
    expect(card.getByText("Regression test")).toBeTruthy();
    expect(card.getByRole("link", { name: "Resume" }).getAttribute("href")).toBe("/w/w1/items/14");
    expect(screen.queryByText("Other workspace item")).toBeNull();
  });

  it("is not shown on the other tabs, or when a round type is chosen", async () => {
    app(
      {
        [itemsPath("w1", "blocked")]: () => page([]),
        [`GET /workspaces/w1/items?status=active&limit=20&type=bug_fix`]: () => page(rows()),
      },
      SOME,
      ACTIVITY,
    );
    const first = renderApp("/w/w1?status=blocked");
    await screen.findByRole("heading", { name: "Blocked" });
    expect(screen.queryByRole("region", { name: "Pick up where you left off" })).toBeNull();
    first.router.dispose();
  });

  it("is not shown with a round type chosen", async () => {
    app(
      { [`GET /workspaces/w1/items?status=active&limit=20&type=bug_fix`]: () => page(rows()) },
      SOME,
      ACTIVITY,
    );
    renderApp("/w/w1?type=bug_fix");

    await screen.findByText("Item 14", { selector: ".item-title" });
    expect(screen.queryByRole("region", { name: "Pick up where you left off" })).toBeNull();
  });

  it("is not shown when nothing is open", async () => {
    app({ [itemsPath("w1", "active")]: () => page(rows()) });
    renderApp("/w/w1");

    await screen.findByText("Item 14", { selector: ".item-title" });
    expect(screen.queryByRole("region", { name: "Pick up where you left off" })).toBeNull();
  });
});

describe("round type filter", () => {
  const BUG = `GET /workspaces/w1/items?status=active&limit=20&type=bug_fix`;

  it("asks the API for the type and keeps it in the address", async () => {
    const { calls } = app({
      [itemsPath("w1", "active")]: () => page([makeRow(1), makeRow(2)]),
      [BUG]: () => page([makeRow(2)]),
    });
    const { router } = renderApp("/w/w1");
    const user = userEvent.setup();
    await screen.findByText("Item 1", { selector: ".item-title" });

    await user.selectOptions(screen.getByLabelText("Round type"), "bug_fix");

    await waitFor(() =>
      expect(screen.queryByText("Item 1", { selector: ".item-title" })).toBeNull(),
    );
    expect(router.state.location.search).toBe("?type=bug_fix");
    expect(calls.some((c) => c.path.endsWith("&type=bug_fix"))).toBe(true);
  });

  it("starts on the type in the address, and ignores a type that does not exist", async () => {
    app({
      [BUG]: () => page([makeRow(2)]),
      [itemsPath("w1", "active")]: () => page([makeRow(1)]),
    });
    renderApp("/w/w1?type=bug_fix");
    expect(((await screen.findByLabelText("Round type")) as HTMLSelectElement).value).toBe(
      "bug_fix",
    );
  });

  it("falls back to any type for a broken value", async () => {
    app({ [itemsPath("w1", "active")]: () => page([makeRow(1)]) });
    renderApp("/w/w1?type=nonsense");

    expect(((await screen.findByLabelText("Round type")) as HTMLSelectElement).value).toBe("");
  });

  it("says when nothing matches, and Clear filters brings the list back", async () => {
    app({
      [BUG]: () => page([]),
      [itemsPath("w1", "active")]: () => page([makeRow(1)]),
    });
    const { router } = renderApp("/w/w1?type=bug_fix");
    const user = userEvent.setup();

    expect(await screen.findByText("Nothing matches these filters")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));

    await screen.findByText("Item 1", { selector: ".item-title" });
    expect(router.state.location.search).toBe("");
  });

  it("keeps the type when the tab changes", async () => {
    app({ [BUG]: () => page([makeRow(2)]) });
    renderApp("/w/w1?type=bug_fix");

    const nav = within(await screen.findByRole("navigation", { name: "Filter" }));
    const blocked = nav.getByRole("link", { name: /Blocked/ });
    expect(blocked.getAttribute("href")).toBe("/w/w1?status=blocked&type=bug_fix");
  });
});

describe("loading", () => {
  it("shows no skeleton while a quick answer is on its way", async () => {
    app({
      [itemsPath("w1", "active")]: async () => {
        await new Promise((resolve) => setTimeout(resolve, 80));
        return page([makeRow(1)]);
      },
    });
    renderApp("/w/w1");

    // The page is there and the items are on their way: still no skeleton.
    await screen.findByRole("heading", { name: "Active work" });
    expect(screen.queryByRole("status", { name: "Loading items" })).toBeNull();
    await screen.findByText("Item 1", { selector: ".item-title" });
    expect(screen.queryByRole("status", { name: "Loading items" })).toBeNull();
  });

  it("shows the skeleton when the answer is slow", async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    app({
      [itemsPath("w1", "active")]: async () => {
        await held;
        return page([makeRow(1)]);
      },
    });
    renderApp("/w/w1");

    expect(await screen.findByRole("status", { name: "Loading items" })).toBeTruthy();
    release();
    await screen.findByText("Item 1", { selector: ".item-title" });
    expect(screen.queryByRole("status", { name: "Loading items" })).toBeNull();
  });
});
