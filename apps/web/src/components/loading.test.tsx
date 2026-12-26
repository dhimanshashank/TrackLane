import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import indexHtml from "../../index.html?raw";
import { appStarted } from "../lib/boot";
import { setTheme } from "../lib/theme";
import {
  EMPTY_PAGE,
  itemsPath,
  makeRecord,
  makeRound,
  makeRow,
  makeStage,
  NO_COUNTS,
  recordPath,
  streamPath,
} from "../test/fixtures";
import { apiError, json, mockFetch, type Handler } from "../test/mock-fetch";
import { renderApp } from "../test/render";
import { signOutFromMenu } from "../test/shell";

const USER = { id: "u1", email: "ana@example.com", first_name: "Ana", last_name: "Rao" };
const WORKSPACES = {
  workspaces: [{ id: "w1", name: "Demo Studio", key_prefix: "DEMO", role: "owner" }],
};
const BUSY_COUNTS = { in_progress: 2, blocked: 0, done: 0 };

// A handler that answers only when the test opens it.
function gate(answer: () => Response) {
  let open!: () => void;
  const held = new Promise<void>((resolve) => (open = resolve));
  const handler: Handler = async () => {
    await held;
    return answer();
  };
  return { handler, open: () => act(async () => open()) };
}

function app(extra: Record<string, Handler> = {}) {
  const record = makeRecord(14, [makeRound(1, { stages: [makeStage(1), makeStage(2)] })]);
  return mockFetch({
    "GET /auth/me": () => json(200, { user: USER }),
    "GET /workspaces": () => json(200, WORKSPACES),
    "GET /workspaces/w1/items/counts": () => json(200, { counts: BUSY_COUNTS }),
    "GET /me/activity": () => json(200, { totals: { entries: 0 }, open_items: [], recent: [] }),
    "GET /me/sessions": () => json(200, { sessions: [] }),
    [itemsPath("w1", "active")]: () => json(200, { ...EMPTY_PAGE, items: [makeRow(1)] }),
    [recordPath("w1", 14)]: () => json(200, record),
    [streamPath("w1", 14, 1, "all")]: () => json(200, { items: [], next_cursor: null }),
    [streamPath("w1", 14, 1, "log")]: () => json(200, { items: [], next_cursor: null }),
    ...extra,
  });
}

describe("the first-load screen", () => {
  // index.html as the browser gets it: #boot is there before any code runs.
  function putBoot() {
    const page = new DOMParser().parseFromString(indexHtml, "text/html");
    const boot = document.importNode(page.getElementById("boot")!, true);
    document.body.append(boot);
    return boot;
  }
  beforeEach(() => document.getElementById("boot")?.remove());

  it("stays from the session check to the first real screen, with no gap between", async () => {
    const session = gate(() => json(200, { user: USER }));
    const workspaces = gate(() => json(200, WORKSPACES));
    app({ "GET /auth/me": session.handler, "GET /workspaces": workspaces.handler });
    const boot = putBoot();
    const seen: boolean[] = [];
    const observer = new MutationObserver(() => seen.push(Boolean(boot.hidden)));
    observer.observe(boot, { attributes: true });

    renderApp("/w/w1");
    appStarted();
    expect(boot.hidden).toBe(false);
    expect(screen.getByRole("status").textContent).toBe("Loading");

    await session.open();
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Loading"));
    expect(boot.hidden).toBe(false);
    // An observer hears after the whole change, like the browser before it paints.
    expect(seen).not.toContain(true);

    await workspaces.open();
    await screen.findByRole("heading", { name: "Active work" });
    expect(boot.hidden).toBe(true);
    observer.disconnect();
  });

  it("covers the landing page until its code and the session are there", async () => {
    app({ "GET /auth/me": () => apiError(401, "UNAUTHENTICATED", "Login required") });
    const boot = putBoot();
    renderApp("/");
    appStarted();
    expect(boot.hidden).toBe(false);

    await screen.findByRole("heading", { level: 1, name: /Know what you shipped/ });
    expect(boot.hidden).toBe(true);
  });

  it("goes away at once on a page that waits for nothing", () => {
    app();
    const boot = putBoot();
    renderApp("/privacy");
    appStarted();
    expect(boot.hidden).toBe(true);
  });

  it("comes back when a person tries again after a lost connection", async () => {
    app({ "GET /auth/me": () => apiError(500, "INTERNAL") });
    const boot = putBoot();
    renderApp("/w/w1");
    appStarted();
    const retry = await screen.findByRole("button", { name: "Retry" });
    expect(boot.hidden).toBe(true);

    const session = gate(() => json(200, { user: USER }));
    app({ "GET /auth/me": session.handler });
    fireEvent.click(retry);
    await waitFor(() => expect(boot.hidden).toBe(false));
    await session.open();
    await screen.findByRole("heading", { name: "Active work" });
    expect(boot.hidden).toBe(true);
  });

  it("leaves the page from the build on screen until React has drawn the same page", async () => {
    // "/" and "/privacy" come with their content (scripts/prerender.mjs), and #boot hidden.
    const boot = putBoot();
    boot.hidden = true;
    const early = document.createElement("div");
    early.id = "prerender";
    document.body.append(early);
    const session = gate(() => apiError(401, "UNAUTHENTICATED", "Login required"));
    mockFetch({ "GET /auth/me": session.handler });

    renderApp("/");
    appStarted();
    expect(early.isConnected).toBe(true);
    expect(boot.hidden).toBe(true);
    await session.open();
    await screen.findByRole("heading", { level: 1 });
    expect(early.isConnected).toBe(false);
    expect(boot.hidden).toBe(true);
  });

  it("says that it is still loading after five seconds", () => {
    vi.useFakeTimers();
    try {
      app({ "GET /auth/me": () => new Promise<Response>(() => {}) });
      renderApp("/w/w1");
      act(() => void vi.advanceTimersByTime(4900));
      expect(screen.getByRole("status").textContent).toBe("Loading");
      act(() => void vi.advanceTimersByTime(200));
      expect(screen.getByRole("status").textContent).toMatch(/up to a minute/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("takes the stored theme before the first paint", () => {
    const page = new DOMParser().parseFromString(indexHtml, "text/html");
    const script = page.querySelector("head script:not([src])")!.textContent;
    // The app writes the choice and the script in index.html reads it: the key must be the same.
    setTheme("light");
    delete document.documentElement.dataset.theme;
    new Function(script)();
    expect(document.documentElement.dataset.theme).toBe("light");

    setTheme("dark");
    new Function(script)();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});

describe("skeletons", () => {
  it("does not say that the list is empty before it knows if the workspace is new", async () => {
    const counts = gate(() => json(200, { counts: NO_COUNTS }));
    app({
      [itemsPath("w1", "active")]: () => json(200, EMPTY_PAGE),
      "GET /workspaces/w1/items/counts": counts.handler,
    });
    renderApp("/w/w1");

    expect(await screen.findByRole("status", { name: "Loading items" })).toBeTruthy();
    expect(screen.queryByText(/No active work/)).toBeNull();
    await counts.open();
    expect(await screen.findByRole("heading", { name: "Start DEMO-1" })).toBeTruthy();
  });

  it("keeps the place of the pick-up card while there is open work", async () => {
    const activity = gate(() => json(200, { totals: { entries: 0 }, open_items: [], recent: [] }));
    app({ "GET /me/activity": activity.handler });
    renderApp("/w/w1");
    const name = "Loading where you left off";
    expect(await screen.findByRole("status", { name })).toBeTruthy();
    await activity.open();
    await waitFor(() => expect(screen.queryByRole("status", { name })).toBeNull());
  });

  it("keeps no place for the pick-up card when nothing is open", async () => {
    const activity = gate(() => json(200, { totals: { entries: 0 }, open_items: [], recent: [] }));
    app({
      "GET /me/activity": activity.handler,
      "GET /workspaces/w1/items/counts": () =>
        json(200, { counts: { in_progress: 0, blocked: 0, done: 3 } }),
    });
    renderApp("/w/w1");
    await screen.findByText("Item 1", { selector: ".item-title" });
    // Longer than the 200 ms that a skeleton waits.
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(screen.queryByRole("status", { name: "Loading where you left off" })).toBeNull();
    await activity.open();
  });

  it("shows the search is still loading, and not that nothing matches", async () => {
    app();
    renderApp("/w/w1");
    await screen.findByText("Item 1", { selector: ".item-title" });
    const items = gate(() => json(200, EMPTY_PAGE));
    app({ "GET /workspaces/w1/items?status=active&limit=100": items.handler });

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await userEvent.type(await screen.findByRole("combobox", { name: "Search" }), "zzz");
    expect(await screen.findByText("Loading your items")).toBeTruthy();
    expect(screen.queryByText(/Nothing matches/)).toBeNull();
    await items.open();
    expect(await screen.findByText(/Nothing matches/)).toBeTruthy();
    expect(screen.queryByText("Loading your items")).toBeNull();
  });
});

describe("small loaders", () => {
  const busy = (el: Element) => el.hasAttribute("data-busy");

  it("marks only the stage that is being saved", async () => {
    const save = gate(() => json(200, { stage: makeStage(1, { status: "in_progress" }) }));
    app({ "PATCH /workspaces/w1/items/14/stages/stage-1": save.handler });
    renderApp("/w/w1/items/14");
    const first = await screen.findByRole("button", { name: /^Stage 1,/ });
    const second = screen.getByRole("button", { name: /^Stage 2,/ });

    await userEvent.click(first);
    await waitFor(() => expect(busy(first)).toBe(true));
    expect(busy(second)).toBe(false);
    await save.open();
    await waitFor(() => expect(busy(first)).toBe(false));
  });

  it("marks the status while it is being saved", async () => {
    const save = gate(() => json(200, { item: makeRecord(14).item }));
    app({ "PATCH /workspaces/w1/items/14": save.handler });
    renderApp("/w/w1/items/14");
    const status = await screen.findByRole("button", { name: /^Status:/ });
    await userEvent.click(status);
    await userEvent.click(screen.getByRole("menuitemradio", { name: /^Blocked/ }));

    await waitFor(() => expect(busy(status)).toBe(true));
    await save.open();
    await waitFor(() => expect(busy(status)).toBe(false));
  });

  it("says that a slow copy is running, and does not start it twice", async () => {
    app();
    renderApp("/w/w1/items/14");
    const button = await screen.findByRole("button", { name: "Copy for agent" });
    const log = gate(() => json(200, { items: [], next_cursor: null }));
    const { calls } = app({ [streamPath("w1", 14, 1, "log")]: log.handler });

    fireEvent.click(button);
    fireEvent.click(await screen.findByRole("button", { name: "Copying" }));
    expect(busy(button)).toBe(true);
    expect(calls).toHaveLength(1);
    await log.open();
    await waitFor(() => expect(busy(button)).toBe(false));
  });

  it("marks the sign-in button, and stops when the answer comes", async () => {
    const answer = gate(() => apiError(401, "INVALID_CREDENTIALS"));
    app({
      "GET /auth/me": () => apiError(401, "UNAUTHENTICATED"),
      "POST /auth/login": answer.handler,
    });
    renderApp("/signin");
    await userEvent.type(await screen.findByLabelText("Email"), "ana@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "long-enough");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(busy(await screen.findByRole("button", { name: "Signing in" }))).toBe(true);
    await answer.open();
    expect(busy(await screen.findByRole("button", { name: "Sign in" }))).toBe(false);
  });

  it("shows the sign-out in the account button, because its menu has closed", async () => {
    const answer = gate(() => new Response(null, { status: 204 }));
    app({ "POST /auth/logout": answer.handler });
    renderApp("/w/w1");
    await signOutFromMenu(userEvent.setup());
    expect(await screen.findByText("Signing out")).toBeTruthy();
    await answer.open();
  });

  it("shows the refresh line only when renewed data is slow, not on a first load", async () => {
    app();
    const { queryClient } = renderApp("/w/w1");
    await screen.findByText("Item 1", { selector: ".item-title" });
    const line = () => document.querySelector(".refresh-bar");
    expect(line()).toBeNull();

    const items = gate(() => json(200, { ...EMPTY_PAGE, items: [makeRow(1)] }));
    app({ [itemsPath("w1", "active")]: items.handler });
    act(() => void queryClient.invalidateQueries({ queryKey: ["workspace", "w1"] }));
    // The request runs by now, but it is not slow yet.
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(line()).toBeNull();
    await waitFor(() => expect(line()).toBeTruthy());
    await items.open();
    await waitFor(() => expect(line()).toBeNull());
  });
});
