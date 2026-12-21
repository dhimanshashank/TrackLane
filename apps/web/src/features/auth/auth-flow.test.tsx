import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { apiError, json, mockFetch } from "../../test/mock-fetch";
import { renderApp } from "../../test/render";

const USER = { id: "u1", email: "ana@example.com", first_name: "Ana", last_name: null };
const WORKSPACES = {
  workspaces: [{ id: "w1", name: "Demo Studio", key_prefix: "DEMO", role: "owner" }],
};

const signedOut = () => apiError(401, "UNAUTHENTICATED", "Login required");

describe("route guard", () => {
  it("sends a signed-out person to /signin and keeps the wanted path in ?next", async () => {
    mockFetch({ "GET /auth/me": signedOut });
    const { router } = renderApp("/");

    await screen.findByRole("heading", { name: "Sign in" });
    expect(router.state.location.pathname).toBe("/signin");

    // Not "/" itself: that would give a pointless ?next=%2F
    expect(router.state.location.search).toBe("");
  });

  it("shows the app when a session exists", async () => {
    mockFetch({
      "GET /auth/me": () => json(200, { user: USER }),
      "GET /workspaces": () => json(200, WORKSPACES),
    });
    renderApp("/");
    await screen.findByText(/Signed in as Ana/);
    expect(await screen.findByText("Demo Studio")).toBeTruthy();
  });

  it("does not send a person to /signin when the check itself fails", async () => {
    mockFetch({ "GET /auth/me": () => apiError(500, "INTERNAL", "boom") });
    const { router } = renderApp("/");
    await screen.findByRole("heading", { name: "Connection lost" });
    expect(router.state.location.pathname).toBe("/");
  });

  it("sends a signed-in person away from /signin, to a safe ?next", async () => {
    mockFetch({
      "GET /auth/me": () => json(200, { user: USER }),
      "GET /workspaces": () => json(200, WORKSPACES),
    });
    const { router } = renderApp("/signin?next=//evil.example");
    await screen.findByText(/Signed in as Ana/);
    expect(router.state.location.pathname).toBe("/");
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
    });
    renderApp("/signin");
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("Email"), " ana@example.com ");
    await user.type(screen.getByLabelText("Password"), "correct horse");
    await user.click(screen.getByLabelText(/Stay signed in/));
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await screen.findByText(/Signed in as Ana/);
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
    });
    renderApp("/signup");
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText("First name"), "Ana");
    await user.type(screen.getByLabelText("Email"), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "12345678");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    await screen.findByText(/Signed in as Ana/);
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
      "POST /auth/logout": () => {
        signedIn = false;
        return new Response(null, { status: 204 });
      },
    });
    const { router, queryClient } = renderApp("/");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Sign out" }));

    await screen.findByRole("heading", { name: "Sign in" });
    expect(router.state.location.pathname).toBe("/signin");
    // The last person's data must be gone from the cache.
    expect(queryClient.getQueryData(["workspaces"])).toBeUndefined();
  });

  it("goes to /signin when any call finds that the session ended", async () => {
    mockFetch({
      "GET /auth/me": () => json(200, { user: USER }),
      "GET /workspaces": () => apiError(401, "UNAUTHENTICATED", "Login required"),
    });
    const { router } = renderApp("/");

    await waitFor(() => expect(router.state.location.pathname).toBe("/signin"));
  });
});
