import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { isDemoUser } from "../../lib/demo";
import { apiError, json, mockFetch, type Handler } from "../../test/mock-fetch";
import { shellMocks } from "../../test/fixtures";
import { renderApp } from "../../test/render";

const VISITOR = {
  id: "u9",
  email: "sandbox-1b2c@sandbox.tracklane.invalid",
  first_name: "Demo",
  last_name: null,
};
const ANA = { id: "u1", email: "ana@example.com", first_name: "Ana", last_name: null };
const WORKSPACE = { id: "w1", name: "Demo Studio", key_prefix: "DEMO", role: "owner" };

const signedOut = () => apiError(401, "UNAUTHENTICATED", "Login required");

// A signed-out app whose demo route answers with `demo`.
function signedOutApp(demo: Handler, extra: Record<string, Handler> = {}) {
  let user: typeof VISITOR | null = null;
  const app = mockFetch({
    "GET /auth/me": () => (user ? json(200, { user }) : signedOut()),
    "POST /demo/sandbox": (request) => {
      const answer = demo(request);
      user = VISITOR;
      return answer;
    },
    "GET /workspaces": () => json(200, { workspaces: [WORKSPACE] }),
    ...shellMocks(),
    ...extra,
  });
  return app;
}

const OK = () => json(201, { user: VISITOR, workspace: WORKSPACE });

describe("isDemoUser", () => {
  it("is true only for the reserved sandbox domain", () => {
    expect(isDemoUser(VISITOR)).toBe(true);
    expect(isDemoUser({ email: "SANDBOX-X@Sandbox.Tracklane.Invalid" })).toBe(true);
    expect(isDemoUser(ANA)).toBe(false);
    // A real address that only contains the words is not a demo.
    expect(isDemoUser({ email: "a@sandbox.tracklane.invalid.example.com" })).toBe(false);
    expect(isDemoUser({ email: "sandbox.tracklane.invalid@example.com" })).toBe(false);
    expect(isDemoUser(null)).toBe(false);
    expect(isDemoUser(undefined)).toBe(false);
  });
});

describe("the demo button", () => {
  it("is on the sign-in page and on the sign-up page", async () => {
    mockFetch({ "GET /auth/me": signedOut });
    const first = renderApp("/signin");
    expect(await screen.findByRole("button", { name: "Open the live demo" })).toBeTruthy();
    first.router.dispose();
    document.body.innerHTML = "";

    renderApp("/signup");
    expect(await screen.findByRole("button", { name: "Open the live demo" })).toBeTruthy();
  });

  it("starts a sandbox with no body and opens the app with the demo strip", async () => {
    const { calls } = signedOutApp(OK);
    renderApp("/signin");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Open the live demo" }));

    await screen.findByRole("navigation", { name: "Main" });
    const call = calls.find((c) => c.path === "/demo/sandbox");
    expect(call?.method).toBe("POST");
    expect(call?.body).toBeUndefined();
    const strip = within(screen.getByRole("note"));
    expect(strip.getByText("Live demo")).toBeTruthy();
    expect(strip.getByRole("button", { name: "Create your own account" })).toBeTruthy();
  });

  it("is disabled and says so while the sandbox is made, so it cannot start two", async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const { calls } = signedOutApp(OK, {
      "POST /demo/sandbox": async () => {
        await held;
        return OK();
      },
    });
    renderApp("/signin");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Open the live demo" }));
    const busy = await screen.findByRole("button", { name: "Opening the demo" });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    await user.click(busy);

    release();
    await screen.findByRole("navigation", { name: "Main" });
    expect(calls.filter((c) => c.path === "/demo/sandbox")).toHaveLength(1);
  });

  it("tells the person to wait, in minutes, when there are too many demos from one network", async () => {
    mockFetch({
      "GET /auth/me": signedOut,
      "POST /demo/sandbox": () =>
        apiError(429, "TOO_MANY_REQUESTS", "x", { "Retry-After": "1501" }),
    });
    renderApp("/signin");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Open the live demo" }));

    expect(await screen.findByText("Too many demos from this network")).toBeTruthy();
    expect(screen.getByText("Try again in about 26 min.")).toBeTruthy();
    // The button is usable again.
    expect(
      (screen.getByRole("button", { name: "Open the live demo" }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("says when the demo is busy", async () => {
    mockFetch({
      "GET /auth/me": signedOut,
      "POST /demo/sandbox": () => apiError(503, "DEMO_BUSY", "x"),
    });
    renderApp("/signin");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Open the live demo" }));

    expect(await screen.findByText("The demo is busy")).toBeTruthy();
    expect(screen.getByText("Try again in a few minutes.")).toBeTruthy();
  });

  it("says when the server has no demo switched on, and points to sign-up", async () => {
    mockFetch({
      "GET /auth/me": signedOut,
      "POST /demo/sandbox": () => apiError(404, "NOT_FOUND", "x"),
    });
    renderApp("/signin");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Open the live demo" }));

    expect(await screen.findByText("The live demo is not open here")).toBeTruthy();
  });

  it("says when the server cannot be reached", async () => {
    mockFetch({
      "GET /auth/me": signedOut,
      "POST /demo/sandbox": () => {
        throw new TypeError("Failed to fetch");
      },
    });
    renderApp("/signin");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Open the live demo" }));

    expect(await screen.findByText("Cannot reach the server")).toBeTruthy();
  });
});

describe("the demo strip", () => {
  it("is not shown to a person with a real account", async () => {
    mockFetch({
      "GET /auth/me": () => json(200, { user: ANA }),
      "GET /workspaces": () => json(200, { workspaces: [WORKSPACE] }),
      ...shellMocks(),
    });
    renderApp("/w");

    await screen.findByRole("navigation", { name: "Main" });
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.queryByText("Live demo")).toBeNull();
  });

  it("signs the visitor out and opens sign-up", async () => {
    let signedIn = true;
    const { calls } = mockFetch({
      "GET /auth/me": () => (signedIn ? json(200, { user: VISITOR }) : signedOut()),
      "GET /workspaces": () => json(200, { workspaces: [WORKSPACE] }),
      ...shellMocks(),
      "POST /auth/logout": () => {
        signedIn = false;
        return new Response(null, { status: 204 });
      },
    });
    const { router } = renderApp("/w");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Create your own account" }));

    await screen.findByRole("heading", { name: "Create your account" });
    expect(router.state.location.pathname).toBe("/signup");
    expect(calls.some((c) => c.path === "/auth/logout")).toBe(true);
  });
});

describe("the demo account", () => {
  const LINE = "Demo workspace · Expires in 24h";
  const demoApp = () =>
    mockFetch({
      "GET /auth/me": () => json(200, { user: VISITOR }),
      "GET /workspaces": () => json(200, { workspaces: [WORKSPACE] }),
      ...shellMocks(),
      "GET /workspaces/w1/members": () =>
        json(200, {
          members: [
            {
              user_id: "u9",
              first_name: "Demo",
              last_name: null,
              role: "owner",
              joined_at: "2026-12-01T10:00:00.000Z",
            },
          ],
        }),
      "GET /me/activity": () =>
        json(200, { totals: { entries: 0, by_kind: {}, since: null }, open_items: [], recent: [] }),
      "GET /auth/sessions": () => json(200, { sessions: [] }),
    });

  it.each(["/w/w1", "/w/w1/profile", "/w/w1/settings"])(
    "never shows its made-up address on %s",
    async (path) => {
      demoApp();
      renderApp(path);
      const user = userEvent.setup();
      await user.click(await screen.findByRole("button", { name: /^Account:/ }));

      expect(screen.getAllByText(LINE, { exact: false }).length).toBeGreaterThan(0);
      expect(document.body.innerHTML).not.toContain("sandbox.tracklane.invalid");
    },
  );

  it("has no email field and no password section in Settings", async () => {
    demoApp();
    renderApp("/w/w1/settings");

    expect(await screen.findByRole("heading", { name: "Details" })).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Email" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Security" })).toBeNull();
  });
});

describe("a forgotten password", () => {
  it("leads to a person, and does not promise a reset", async () => {
    mockFetch({ "GET /auth/me": signedOut });
    renderApp("/signin");

    await userEvent.setup().click(await screen.findByText("Forgot password?"));
    expect(screen.getByText(/There is no automatic reset yet/)).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "contact@shashankdhiman.in" }).getAttribute("href"),
    ).toBe("mailto:contact@shashankdhiman.in?subject=TrackLane%20password");
  });
});
