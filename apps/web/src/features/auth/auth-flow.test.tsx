import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { apiError, json, mockFetch } from "../../test/mock-fetch";
import { shellMocks } from "../../test/fixtures";
import { renderApp } from "../../test/render";
import { signOutFromMenu } from "../../test/shell";
import { SESSION_ENDED_KEY } from "./session";

const USER = { id: "u1", email: "ana@example.com", first_name: "Ana", last_name: null };
const WORKSPACES = {
  workspaces: [{ id: "w1", name: "Demo Studio", key_prefix: "DEMO", role: "owner" }],
};

const signedOut = () => apiError(401, "UNAUTHENTICATED", "Login required");

describe("route guard", () => {
  it("sends a signed-out person to /signin and keeps the wanted path in ?next", async () => {
    mockFetch({ "GET /auth/me": signedOut });
    const { router } = renderApp("/w/w1/items/14");

    await screen.findByRole("heading", { name: "Sign in" });
    expect(router.state.location.pathname).toBe("/signin");
    expect(router.state.location.search).toBe("?next=%2Fw%2Fw1%2Fitems%2F14");
  });

  it("shows the app when a session exists", async () => {
    mockFetch({
      "GET /auth/me": () => json(200, { user: USER }),
      "GET /workspaces": () => json(200, WORKSPACES),
      ...shellMocks(),
    });
    renderApp("/w");
    await screen.findByRole("navigation", { name: "Main" });
    expect(await screen.findByText("Demo Studio")).toBeTruthy();
  });

  it("does not send a person to /signin when the check itself fails", async () => {
    mockFetch({ "GET /auth/me": () => apiError(500, "INTERNAL", "boom") });
    const { router } = renderApp("/w/w1");
    await screen.findByRole("heading", { name: "Connection lost" });
    expect(router.state.location.pathname).toBe("/w/w1");
  });

  it("sends a signed-in person away from /signin, to a safe ?next", async () => {
    mockFetch({
      "GET /auth/me": () => json(200, { user: USER }),
      "GET /workspaces": () => json(200, WORKSPACES),
      ...shellMocks(),
    });
    const { router } = renderApp("/signin?next=//evil.example");
    await screen.findByRole("navigation", { name: "Main" });
    // The safe fallback is /w, and /w goes on to the first workspace.
    expect(router.state.location.pathname).toBe("/w/w1");
  });
});

describe("sign in", () => {
  it("shows field errors and calls nothing when the form is empty", async () => {
    const { calls } = mockFetch({ "GET /auth/me": signedOut });
    renderApp("/signin");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Sign in" }));

    expect(screen.getByText("Enter your email.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Email"));
    expect(calls.some((call) => call.path === "/auth/login")).toBe(false);
  });

  it("sends the right body, then shows the app", async () => {
    let signedIn = false;
    const { calls } = mockFetch({
      "GET /auth/me": () => (signedIn ? json(200, { user: USER }) : signedOut()),
      "POST /auth/login": () => {
        signedIn = true;
        return json(200, { user: USER });
      },
      "GET /workspaces": () => json(200, WORKSPACES),
      ...shellMocks(),
    });
    renderApp("/signin");
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("Email"), " ana@example.com ");
    await user.type(screen.getByLabelText("Password"), "correct horse");
    await user.click(screen.getByLabelText(/Stay signed in/));
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await screen.findByRole("navigation", { name: "Main" });
    const login = calls.find((call) => call.path === "/auth/login");
    expect(login?.body).toEqual({
      email: "ana@example.com",
      password: "correct horse",
      stay_signed_in: false,
    });
  });

  it("shows the invalid-credentials banner and keeps what was typed", async () => {
    mockFetch({
      "GET /auth/me": signedOut,
      "POST /auth/login": () => apiError(401, "INVALID_CREDENTIALS", "x"),
    });
    renderApp("/signin");
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("Email"), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Invalid email or password");
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("ana@example.com");
  });

  it("locks the form while a 429 wait runs", async () => {
    mockFetch({
      "GET /auth/me": signedOut,
      "POST /auth/login": () => apiError(429, "TOO_MANY_REQUESTS", "x", { "retry-after": "30" }),
    });
    renderApp("/signin");
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("Email"), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "whatever1");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    const button = await screen.findByRole("button", { name: /Try again in/ });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("Too many attempts");
  });

  it("toggles the password between hidden and shown", async () => {
    mockFetch({ "GET /auth/me": signedOut });
    renderApp("/signin");
    const user = userEvent.setup();

    const field = await screen.findByLabelText("Password");
    expect(field.getAttribute("type")).toBe("password");
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(field.getAttribute("type")).toBe("text");
  });
});

describe("sign up", () => {
  it("forgets an earlier sign-out when the new account is created", async () => {
    let signedIn = false;
    mockFetch({
      "GET /auth/me": () => (signedIn ? json(200, { user: USER }) : signedOut()),
      "POST /auth/signup": () => {
        signedIn = true;
        return json(201, { user: USER });
      },
      "GET /workspaces": () => json(200, WORKSPACES),
      ...shellMocks(),
    });
    const { queryClient } = renderApp("/signup");
    queryClient.setQueryData(SESSION_ENDED_KEY, true);
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("First name"), "Ana");
    await user.type(screen.getByLabelText("Email"), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "12345678");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    // Step 2: the workspace that sign-up made. Keeping it needs no request.
    await user.click(await screen.findByRole("button", { name: "Keep these and continue" }));
    await screen.findByRole("navigation", { name: "Main" });
    expect(queryClient.getQueryData(SESSION_ENDED_KEY)).toBeUndefined();
  });

  it("refuses a short password before any request", async () => {
    const { calls } = mockFetch({ "GET /auth/me": signedOut });
    renderApp("/signup");
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("First name"), "Ana");
    await user.type(screen.getByLabelText("Email"), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "1234567");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(screen.getAllByText("Use at least 8 characters.").length).toBeGreaterThan(0);
    expect(calls.some((call) => call.path === "/auth/signup")).toBe(false);
  });

  it("omits last_name when it is empty", async () => {
    let signedIn = false;
    const { calls } = mockFetch({
      "GET /auth/me": () => (signedIn ? json(200, { user: USER }) : signedOut()),
      "POST /auth/signup": () => {
        signedIn = true;
        return json(201, { user: USER });
      },
      "GET /workspaces": () => json(200, WORKSPACES),
      ...shellMocks(),
    });
    renderApp("/signup");
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("First name"), "Ana");
    await user.type(screen.getByLabelText("Email"), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "12345678");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    await user.click(await screen.findByRole("button", { name: "Keep these and continue" }));
    await screen.findByRole("navigation", { name: "Main" });
    expect(calls.find((call) => call.path === "/auth/signup")?.body).toEqual({
      email: "ana@example.com",
      password: "12345678",
      first_name: "Ana",
    });
  });

  it("offers a sign-in link when the email is taken", async () => {
    mockFetch({
      "GET /auth/me": signedOut,
      "POST /auth/signup": () => apiError(409, "EMAIL_TAKEN", "x"),
    });
    renderApp("/signup");
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("First name"), "Ana");
    await user.type(screen.getByLabelText("Email"), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "12345678");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("An account with this email already exists");
    expect(screen.getByRole("link", { name: "Sign in with it" }).getAttribute("href")).toBe(
      "/signin",
    );
  });
});

describe("sign out and expiry", () => {
  it("clears the session on sign out and returns to /signin", async () => {
    let signedIn = true;
    mockFetch({
      "GET /auth/me": () => (signedIn ? json(200, { user: USER }) : signedOut()),
      "GET /workspaces": () => json(200, WORKSPACES),
      ...shellMocks(),
      "POST /auth/logout": () => {
        signedIn = false;
        return new Response(null, { status: 204 });
      },
    });
    const { router, queryClient } = renderApp("/w");
    const user = userEvent.setup();

    await signOutFromMenu(user);

    await screen.findByRole("heading", { name: "Sign in" });
    expect(router.state.location.pathname).toBe("/signin");
    // The person was on /w/w1, but the next person may not own that page.
    expect(router.state.location.search).toBe("");
    // The last person's data must be gone from the cache. This happens right after the draw.
    await waitFor(() => expect(queryClient.getQueryData(["workspaces"])).toBeUndefined());
  });

  it("keeps the page in ?next when the session expires, and forgets a sign-out after a new sign-in", async () => {
    let signedIn = true;
    let blockedRejected = false;
    mockFetch({
      "GET /auth/me": () => (signedIn ? json(200, { user: USER }) : signedOut()),
      "GET /workspaces": () => json(200, WORKSPACES),
      ...shellMocks(),
      "GET /workspaces/w1/items?status=blocked&limit=20": () => {
        blockedRejected = true;
        return apiError(401, "UNAUTHENTICATED", "Login required");
      },
      "POST /auth/logout": () => {
        signedIn = false;
        return new Response(null, { status: 204 });
      },
      "POST /auth/login": () => {
        signedIn = true;
        return json(200, { user: USER });
      },
    });
    const { router } = renderApp("/w/w1");
    const user = userEvent.setup();

    // Sign out, then sign in again.
    await signOutFromMenu(user);
    await user.type(await screen.findByLabelText("Email"), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "correct horse");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByRole("navigation", { name: "Main" });

    // Now a call finds that the session ended. This is not a sign-out by the person.
    const tabs = within(screen.getByRole("navigation", { name: "Main" }));
    await user.click(tabs.getByRole("link", { name: /Blocked/ }));

    await screen.findByRole("heading", { name: "Sign in" });
    expect(blockedRejected).toBe(true);
    expect(router.state.location.search).toBe("?next=%2Fw%2Fw1%3Fstatus%3Dblocked");
  });

  it("goes to /signin when any call finds that the session ended", async () => {
    mockFetch({
      "GET /auth/me": () => json(200, { user: USER }),
      "GET /workspaces": () => apiError(401, "UNAUTHENTICATED", "Login required"),
    });
    const { router } = renderApp("/w/w1");

    await waitFor(() => expect(router.state.location.pathname).toBe("/signin"));
  });
});
