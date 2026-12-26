import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shellMocks } from "../../test/fixtures";
import { apiError, json, mockFetch } from "../../test/mock-fetch";
import { renderApp } from "../../test/render";
import { SESSION_KEY } from "../auth/session";
import { AgentBoundary } from "./AgentBoundary";
import { MAKER_URL, REPO_URL } from "./content";
import { HeroRecord } from "./HeroRecord";
import { Lineage } from "./Lineage";
import { chapterAt, clock, LENGTH, sceneAt } from "./sample";
import { Walkthrough } from "./Walkthrough";

const HEADLINE = "Know what you shipped, why it changed, and what comes next.";
const VISITOR = {
  id: "u9",
  email: "sandbox-1b2c@sandbox.tracklane.invalid",
  first_name: "Demo",
  last_name: null,
};
const WORKSPACE = { id: "w1", name: "Demo Studio", key_prefix: "DEMO", role: "owner" };
const signedOut = () => apiError(401, "UNAUTHENTICATED", "Login required");
const headline = () => screen.findByRole("heading", { level: 1, name: HEADLINE });

describe("the home address", () => {
  it("shows the landing page to a signed-out visitor, with ways in", async () => {
    mockFetch({ "GET /auth/me": signedOut });
    const { router } = renderApp("/");

    await headline();
    expect(router.state.location.pathname).toBe("/");
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe("/signin");
    const signUp = screen.getAllByRole("link", { name: "Create an account" });
    expect(signUp.map((link) => link.getAttribute("href"))).toEqual(["/signup", "/signup"]);
  });

  it("links the maker and the code in the footer only", async () => {
    mockFetch({ "GET /auth/me": signedOut });
    renderApp("/");
    await headline();

    const footer = within(screen.getByRole("contentinfo"));
    expect(footer.getByRole("link", { name: "Shashank Dhiman" }).getAttribute("href")).toBe(
      MAKER_URL,
    );
    expect(footer.getByRole("link", { name: "GitHub" }).getAttribute("href")).toBe(REPO_URL);
    expect(document.querySelectorAll("main a[target=_blank]")).toHaveLength(0);
  });

  it("gives every section link a section", async () => {
    mockFetch({ "GET /auth/me": signedOut });
    renderApp("/");
    await headline();

    const links = within(screen.getByRole("navigation", { name: "Page" })).getAllByRole("link");
    expect(links).toHaveLength(4);
    for (const link of links) {
      expect(document.querySelector(`section${link.getAttribute("href")}`)).toBeTruthy();
    }
  });

  // Signed in as `email`, on the landing page.
  async function signedInAs(email: string) {
    const { calls } = mockFetch({
      "GET /auth/me": () => json(200, { user: { ...VISITOR, email } }),
      "GET /workspaces": () => json(200, { workspaces: [WORKSPACE] }),
      ...shellMocks(),
    });
    const { router } = renderApp("/");
    await headline();
    return { router, calls };
  }

  it("shows the landing page to a signed-in person too, with the way back to the app", async () => {
    const { router, calls } = await signedInAs("ana@example.com");
    expect(router.state.location.pathname).toBe("/");

    await screen.findAllByRole("link", { name: "Open your workspace" });
    // Nothing here may start a demo: it would replace this person's session.
    expect(screen.queryByRole("button", { name: /demo/i })).toBeNull();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Create an account" })).toBeNull();

    const links = screen.getAllByRole("link", { name: "Open your workspace" });
    expect(links).toHaveLength(3);
    await userEvent.setup().click(links[0]!);
    await waitFor(() => expect(router.state.location.pathname).toBe("/w/w1"));
    expect(calls.some((call) => call.path === "/demo/sandbox")).toBe(false);
  });

  it("offers a demo visitor the way back to the demo", async () => {
    await signedInAs(VISITOR.email);
    expect(await screen.findAllByRole("link", { name: "Return to the demo" })).toHaveLength(3);
  });

  it("asks a signed-out person who opens /w to sign in, without a pointless ?next", async () => {
    mockFetch({ "GET /auth/me": signedOut });
    const { router } = renderApp("/w");
    await screen.findByRole("heading", { name: "Sign in" });
    expect(router.state.location.search).toBe("");
  });

  it.each([
    ["/nowhere", "This page does not exist", "Go to the home page", "/"],
    ["/w/not-mine", "You cannot open this workspace", "Open your workspace", "/w"],
    ["/w/w1/nothing", "This page does not exist", "Go to active work", "/w/w1"],
    ["/w/w1/items/abc", "This work item does not exist", "Go to active work", "/w/w1"],
  ])("has a way on from the dead end %s", async (path, title, name, to) => {
    mockFetch({
      "GET /auth/me": () => json(200, { user: VISITOR }),
      "GET /workspaces": () => json(200, { workspaces: [WORKSPACE] }),
      ...shellMocks(),
    });
    renderApp(path);
    await screen.findByRole("heading", { level: 1, name: title });
    expect(screen.getByRole("link", { name }).getAttribute("href")).toBe(to);
    expect(document.title).toBe("Page not found · TrackLane");
    // Inside a workspace the sidebar stays. Outside it, the logo leads home.
    const inside = path.startsWith("/w/w1/");
    expect(screen.queryByRole("link", { name: "tracklane" }) === null).toBe(inside);
    expect(document.querySelectorAll("main")).toHaveLength(1);
  });

  it("lets a person with two accounts change from a workspace they cannot open", async () => {
    let user: typeof VISITOR | null = { ...VISITOR, email: "ana@example.com" };
    mockFetch({
      "GET /auth/me": () => json(200, { user }),
      "GET /workspaces": () => json(200, { workspaces: [WORKSPACE] }),
      "POST /auth/logout": () => {
        user = null;
        return new Response(null, { status: 204 });
      },
    });
    const { router } = renderApp("/w/not-mine");
    await screen.findByText(/You are signed in as ana@example.com/);
    await userEvent.setup().click(screen.getByRole("button", { name: "Use another account" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/signin"));
  });

  it("still shows when the API is down", async () => {
    mockFetch({ "GET /auth/me": () => Promise.reject(new TypeError("Failed to fetch")) });
    renderApp("/");
    await headline();
    expect(screen.queryByText("Connection lost")).toBeNull();
  });

  it("does not wait for an API that never answers", async () => {
    mockFetch({ "GET /auth/me": () => new Promise<Response>(() => {}) });
    renderApp("/");
    await headline();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();
  });

  it("knows a visitor from the answer { user: null } too", async () => {
    mockFetch({ "GET /auth/me": () => json(200, { user: null }) });
    const { queryClient } = renderApp("/");
    await waitFor(() => expect(queryClient.getQueryData(SESSION_KEY)).toBeNull());
  });

  it("keeps a signed-in person who opens the demo before the session check is done", async () => {
    let answer: (response: Response) => void = () => {};
    const { calls } = mockFetch({
      "GET /auth/me": () => new Promise<Response>((resolve) => (answer = resolve)),
      "GET /workspaces": () => json(200, { workspaces: [WORKSPACE] }),
      ...shellMocks(),
    });
    const { router } = renderApp("/");
    await headline();
    await userEvent
      .setup()
      .click(screen.getAllByRole("button", { name: "Open the live demo" })[0]!);
    expect(calls.some((call) => call.path === "/demo/sandbox")).toBe(false);

    answer(json(200, { user: { ...VISITOR, email: "ana@example.com" } }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/w/w1"));
    expect(calls.some((call) => call.path === "/demo/sandbox")).toBe(false);
  });

  it("forgets the data of the last person when the session is gone", async () => {
    mockFetch({ "GET /auth/me": signedOut });
    const { queryClient } = renderApp("/");
    queryClient.setQueryData(["workspaces"], [WORKSPACE]);

    await headline();
    await waitFor(() => expect(queryClient.getQueryData(["workspaces"])).toBeUndefined());
    expect(queryClient.getQueryData(SESSION_KEY)).toBeNull();
  });
});

describe("the demo buttons", () => {
  it("open one demo, and lock each other while it opens", async () => {
    let answer: (response: Response) => void = () => {};
    let user: typeof VISITOR | null = null;
    const { calls } = mockFetch({
      "GET /auth/me": () => (user ? json(200, { user }) : signedOut()),
      "POST /demo/sandbox": () => new Promise<Response>((resolve) => (answer = resolve)),
      "GET /workspaces": () => json(200, { workspaces: [WORKSPACE] }),
      ...shellMocks(),
    });
    const { router } = renderApp("/");
    await headline();

    const person = userEvent.setup();
    const all = screen.getAllByRole<HTMLButtonElement>("button", { name: "Open the live demo" });
    expect(all).toHaveLength(3);
    await person.click(all[1]!);
    // Only the clicked one says that it works. The others wait, so nobody opens a second demo.
    await waitFor(() =>
      expect(all.map((button) => button.textContent)).toEqual([
        // The bar of a phone shows only the short name.
        "Open the live demoLive demo",
        "Opening the demo",
        "Open the live demo",
      ]),
    );
    expect(all.map((button) => button.disabled)).toEqual([true, true, true]);
    expect(all.map((button) => button.dataset.busy)).toEqual([undefined, "true", undefined]);

    user = VISITOR;
    answer(json(201, { user: VISITOR, workspace: WORKSPACE }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/w/w1"));
    expect(calls.filter((call) => call.path === "/demo/sandbox")).toHaveLength(1);
  });

  it("say what went wrong in the top bar, which is always on screen", async () => {
    mockFetch({
      "GET /auth/me": signedOut,
      "POST /demo/sandbox": () => apiError(503, "DEMO_BUSY"),
    });
    renderApp("/");
    await headline();

    const last = screen.getAllByRole("button", { name: "Open the live demo" }).at(-1)!;
    await userEvent.setup().click(last);
    const alert = await within(screen.getByRole("banner")).findByRole("alert");
    expect(alert.textContent).toContain("The demo is busy");
  });
});

describe("the sample record", () => {
  const log = () => screen.getByRole("log");

  it("shows another round, read only, and comes back to the open one", async () => {
    render(<HeroRecord />);
    const person = userEvent.setup();

    await person.click(screen.getByRole("button", { name: /^R3/ }));
    expect(log().textContent).toContain("Peak memory went from 38 MB to 6 MB.");
    expect(screen.getByText("2/3 done")).toBeTruthy();
    expect(screen.getByText("merged")).toBeTruthy();
    expect(screen.getByText("Round 3 is closed. New entries go to round 4.")).toBeTruthy();
    expect(screen.queryByLabelText("Write an entry")).toBeNull();

    await person.click(screen.getByRole("button", { name: "Back to round 4" }));
    expect(screen.getByLabelText("Write an entry")).toBeTruthy();
    expect(screen.getByText("2/4 done")).toBeTruthy();
  });

  it("adds an entry of the chosen kind to round 4 only", async () => {
    render(<HeroRecord />);
    const person = userEvent.setup();

    await person.click(screen.getByRole("button", { name: "Decision" }));
    expect(document.activeElement).toBe(screen.getByLabelText("Write an entry"));
    await person.keyboard("Keep the guard in one place{Enter}");

    const row = screen.getByText("Keep the guard in one place").parentElement!;
    expect(row.textContent).toContain("Decision");
    expect(row.textContent).toContain("Just now");
    expect(screen.getByLabelText<HTMLInputElement>("Write an entry").value).toBe("");
    // The record keeps its height: the oldest row leaves.
    expect(log().children).toHaveLength(4);

    await person.click(screen.getByRole("button", { name: /^R1/ }));
    expect(log().textContent).not.toContain("Keep the guard");
  });

  it("does not log an empty entry", async () => {
    render(<HeroRecord />);
    await userEvent.setup().type(screen.getByLabelText("Write an entry"), "   {Enter}");
    expect(log().textContent).not.toContain("Just now");
  });
});

describe("the rounds section", () => {
  it("joins the unfinished stage to its copy, and only that one", () => {
    const { container } = render(<Lineage />);
    expect(container.querySelectorAll(".lp-lead")).toHaveLength(1);
    expect(container.querySelector(".lp-lead")!.closest("li")!.textContent).toBe(
      "Verify on staging",
    );
    expect(screen.getAllByText("R3", { exact: false }).length).toBeGreaterThan(0);
    expect(screen.getByText("copied from")).toBeTruthy();
  });
});

describe("the agent section", () => {
  it("shows both directions, and that source files stay", async () => {
    render(<AgentBoundary />);
    expect(screen.getByText("Sends back the round")).toBeTruthy();
    await userEvent.setup().click(screen.getByRole("button", { name: "Log an entry" }));
    expect(screen.getByText("Adds it to round 4")).toBeTruthy();
    expect(screen.queryByText("Sends back the round")).toBeNull();
    expect(screen.getByText("Source files")).toBeTruthy();
    expect(screen.getByText("Diffs")).toBeTruthy();
  });
});

describe("sceneAt", () => {
  const states = (t: number) => sceneAt(t).stages.map((stage) => stage.state);

  it("starts with three closed rounds and opens the fourth", () => {
    expect(sceneAt(0).rounds.map((round) => round.open)).toEqual([false, false, false]);
    expect(sceneAt(0).rows).toEqual([]);
    expect(sceneAt(3).rounds.map((round) => round.open)).toEqual([false, false, false, true]);
  });

  it("types the decision, then logs it", () => {
    const typing = sceneAt(5.5);
    expect(typing.line.kind).toBe("Decision");
    expect("The guard belongs in ReportService, not the controller.").toContain(typing.line.text);
    expect(typing.rows.some((row) => row.kind === "Decision")).toBe(false);
    expect(sceneAt(7).rows.at(-1)?.kind).toBe("Decision");
  });

  it("blocks the last stage while the agent waits, then finishes everything", () => {
    expect(states(11.6)).toEqual(["done", "done", "done", "blocked"]);
    expect(states(12.5)).toEqual(["done", "done", "done", "blocked"]);
    expect(states(LENGTH)).toEqual(["done", "done", "done", "done"]);
    expect(sceneAt(LENGTH).ended).toBe(true);
    expect(sceneAt(LENGTH).rounds.every((round) => !round.open)).toBe(true);
  });

  it("names the chapter and the clock, also at the very end", () => {
    expect([0, 3.9, 4, 15.9, 16].map(chapterAt)).toEqual([0, 0, 1, 3, 3]);
    expect(clock(9.7)).toBe("0:09");
  });
});

describe("the walkthrough player", () => {
  type Callback = (entries: { isIntersecting: boolean }[]) => void;
  let see: (visible: boolean) => void;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: Callback) {
          see = (visible) => act(() => callback([{ isIntersecting: visible }]));
        }
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const position = () => Number(screen.getByRole<HTMLInputElement>("slider").value);
  const button = (name: string) => screen.getByRole("button", { name });

  it("plays once when it comes on screen, stops off screen, and ends on Replay", () => {
    render(<Walkthrough />);
    expect(position()).toBe(11.6);

    see(true);
    expect(position()).toBe(0);
    pass(2000);
    expect(position()).toBeCloseTo(2, 0);

    see(false);
    const left = position();
    pass(2000);
    expect(position()).toBe(left);

    // Back on screen: it waits for the visitor, it does not start again.
    see(true);
    pass(1000);
    expect(position()).toBe(left);

    fireEvent.click(button("Play"));
    pass(16000);
    expect(position()).toBe(LENGTH);
    fireEvent.click(button("Replay"));
    pass(1000);
    expect(position()).toBeCloseTo(1, 0);
  });

  it("stops where the visitor drags it, and a chapter plays from its start", () => {
    render(<Walkthrough />);
    see(true);
    fireEvent.change(screen.getByRole("slider"), { target: { value: "9" } });
    pass(1000);
    expect(position()).toBe(9);
    expect(button("Play")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^You write down why/ }));
    expect(position()).toBe(4);
    pass(1000);
    expect(position()).toBeCloseTo(5, 0);
  });

  it("does not move by itself for a person who asked for less motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    see = () => {};
    render(<Walkthrough />);
    see(true);
    pass(1000);
    expect(position()).toBe(11.6);

    fireEvent.click(screen.getByRole("button", { name: /^You write down why/ }));
    pass(1000);
    expect(position()).toBe(7.9);
  });
});
