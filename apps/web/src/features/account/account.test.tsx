import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Activity, DeviceSession, Member } from "../../api/account";
import type { Workspace } from "../../api/auth";
import { apiError, json, mockFetch, type Handler } from "../../test/mock-fetch";
import { shellMocks } from "../../test/fixtures";
import { renderApp } from "../../test/render";
import { setTheme } from "../../lib/theme";

const USER = { id: "u1", email: "ana@example.com", first_name: "Ana", last_name: "Lopez" };
const OWNED: Workspace = { id: "w1", name: "Demo Studio", key_prefix: "DEMO", role: "owner" };
const SHARED: Workspace = { id: "w1", name: "Demo Studio", key_prefix: "DEMO", role: "member" };

const DEVICES: DeviceSession[] = [
  {
    id: "s1",
    user_agent: "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36",
    ip: "1.1.1.1",
    created_at: "2026-12-01T10:00:00.000Z",
    last_seen_at: new Date().toISOString(),
    expires_at: "2027-01-21T10:00:00.000Z",
    current: true,
  },
  {
    id: "s2",
    user_agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17) Safari/604.1",
    ip: "1.1.1.2",
    created_at: "2026-12-01T10:00:00.000Z",
    last_seen_at: "2026-12-10T10:00:00.000Z",
    expires_at: "2027-01-09T10:00:00.000Z",
    current: false,
  },
];

const MEMBERS: Member[] = [
  {
    user_id: "u1",
    first_name: "Ana",
    last_name: "Lopez",
    role: "owner",
    joined_at: "2026-10-19T10:00:00.000Z",
  },
];

const ACTIVITY: Activity = {
  totals: {
    entries: 7,
    by_kind: { progress: 4, decision: 2, blocker: 1, context: 0 },
    since: "2026-10-19T10:00:00.000Z",
  },
  open_items: [
    {
      id: "i1",
      number: 14,
      key: "DEMO-14",
      title: "Export reports as PDF",
      status: "in_progress",
      workspace_id: "w1",
      current_iteration: { position: 2, type: "bug_fix", closed_at: null },
      stage_progress: { done: 1, total: 3 },
      next_stage: { id: "st1", name: "Render", status: "pending" },
    },
  ],
  recent: [
    {
      id: "e1",
      kind: "decision",
      created_at: "2026-12-20T10:00:00.000Z",
      excerpt: "Render on the server",
      workspace_id: "w1",
      key: "DEMO-14",
      number: 14,
      title: "Export reports as PDF",
      round: 2,
    },
  ],
};

function setup(workspace: Workspace = OWNED, extra: Record<string, Handler> = {}) {
  return mockFetch({
    "GET /auth/me": () => json(200, { user: USER }),
    "GET /workspaces": () => json(200, { workspaces: [{ ...workspace, item_count: 3 }] }),
    ...shellMocks("w1"),
    "GET /auth/sessions": () => json(200, { sessions: DEVICES }),
    "GET /workspaces/w1/members": () => json(200, { members: MEMBERS }),
    "GET /me/activity": () => json(200, ACTIVITY),
    ...extra,
  });
}

const patchOf = (calls: { method: string; path: string; body: unknown }[], path: string) =>
  calls.find((call) => call.method === "PATCH" && call.path === path)?.body;

describe("Settings: details", () => {
  it("keeps Save off until something changes, and sends only the name", async () => {
    const { calls } = setup(OWNED, {
      "PATCH /auth/me": () => json(200, { user: { ...USER, first_name: "Anna" } }),
    });
    renderApp("/w/w1/settings");
    const user = userEvent.setup();
    const details = within(await screen.findByRole("region", { name: "Details" }));
    const save = details.getByRole("button", { name: "Save changes" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    await user.clear(details.getByLabelText("First name"));
    await user.type(details.getByLabelText("First name"), "Anna");
    expect(details.getByText("Unsaved changes")).toBeTruthy();
    await user.click(save);

    expect(await details.findByText("Saved.")).toBeTruthy();
    expect(patchOf(calls, "/auth/me")).toEqual({ first_name: "Anna", last_name: "Lopez" });
    // The account menu reads the session, so it shows the new name at once.
    expect(await screen.findByRole("button", { name: "Account: Anna Lopez" })).toBeTruthy();
  });

  it("discards the edits", async () => {
    setup();
    renderApp("/w/w1/settings");
    const user = userEvent.setup();
    const details = within(await screen.findByRole("region", { name: "Details" }));

    await user.type(details.getByLabelText("First name"), "x");
    await user.click(details.getByRole("button", { name: "Discard" }));

    expect((details.getByLabelText("First name") as HTMLInputElement).value).toBe("Ana");
  });

  it("asks for the current password when the email changes, and says when it is wrong", async () => {
    const { calls } = setup(OWNED, {
      "PATCH /auth/me": () => apiError(403, "WRONG_PASSWORD", "x"),
    });
    renderApp("/w/w1/settings");
    const user = userEvent.setup();
    const details = within(await screen.findByRole("region", { name: "Details" }));
    expect(details.queryByLabelText("Current password")).toBeNull();

    await user.clear(details.getByLabelText("Email"));
    await user.type(details.getByLabelText("Email"), "new@example.com");
    await user.click(details.getByRole("button", { name: "Save changes" }));
    expect(details.getByText("Enter your current password.")).toBeTruthy();
    expect(calls.some((call) => call.method === "PATCH")).toBe(false);

    await user.type(details.getByLabelText("Current password"), "wrong-password");
    await user.click(details.getByRole("button", { name: "Save changes" }));
    expect(await details.findByText("That password is not right.")).toBeTruthy();
    expect(patchOf(calls, "/auth/me")).toEqual({
      first_name: "Ana",
      last_name: "Lopez",
      email: "new@example.com",
      current_password: "wrong-password",
    });
  });

  it("says when the email is taken, next to the field", async () => {
    setup(OWNED, { "PATCH /auth/me": () => apiError(409, "EMAIL_TAKEN", "x") });
    renderApp("/w/w1/settings");
    const user = userEvent.setup();
    const details = within(await screen.findByRole("region", { name: "Details" }));

    await user.clear(details.getByLabelText("Email"));
    await user.type(details.getByLabelText("Email"), "taken@example.com");
    await user.type(details.getByLabelText("Current password"), "correct horse");
    await user.click(details.getByRole("button", { name: "Save changes" }));

    expect(await details.findByText("An account with this email already exists.")).toBeTruthy();
  });

  it("refuses an empty first name before any request", async () => {
    const { calls } = setup();
    renderApp("/w/w1/settings");
    const user = userEvent.setup();
    const details = within(await screen.findByRole("region", { name: "Details" }));

    await user.clear(details.getByLabelText("First name"));
    await user.click(details.getByRole("button", { name: "Save changes" }));

    expect(details.getByText("Enter your first name.")).toBeTruthy();
    expect(calls.some((call) => call.method === "PATCH")).toBe(false);
  });
});

describe("Settings: preferences", () => {
  it("changes the theme and the sidebar, and keeps both on this device", async () => {
    setTheme("dark");
    setup();
    renderApp("/w/w1/settings");
    const user = userEvent.setup();
    const prefs = within(await screen.findByRole("region", { name: "Preferences" }));

    await user.click(prefs.getByRole("radio", { name: "Light" }));
    expect(localStorage.getItem("tl-theme")).toBe("light");
    expect(prefs.getByRole("radio", { name: "Light" }).getAttribute("aria-checked")).toBe("true");

    await user.click(prefs.getByRole("radio", { name: "Collapsed" }));
    expect(localStorage.getItem("tl-sidebar")).toBe("slim");
    setTheme("dark");
  });
});

describe("Settings: security", () => {
  it("changes the password and says how many devices were signed out", async () => {
    const { calls } = setup(OWNED, {
      "POST /auth/password": () => json(200, { signed_out: 2 }),
    });
    renderApp("/w/w1/settings");
    const user = userEvent.setup();
    const security = within(await screen.findByRole("region", { name: "Security" }));

    await user.type(security.getByLabelText("Current password"), "old password");
    await user.type(security.getByLabelText("New password"), "new password 1");
    await user.click(security.getByRole("button", { name: "Change password" }));

    expect(
      await security.findByText("Password changed. Your 2 other devices were signed out."),
    ).toBeTruthy();
    expect(calls.find((call) => call.path === "/auth/password")?.body).toEqual({
      current_password: "old password",
      new_password: "new password 1",
    });
    expect((security.getByLabelText("Current password") as HTMLInputElement).value).toBe("");
  });

  it("refuses a short new password before any request", async () => {
    const { calls } = setup();
    renderApp("/w/w1/settings");
    const user = userEvent.setup();
    const security = within(await screen.findByRole("region", { name: "Security" }));

    await user.type(security.getByLabelText("Current password"), "old password");
    await user.type(security.getByLabelText("New password"), "short");
    await user.click(security.getByRole("button", { name: "Change password" }));

    expect(security.getAllByText("Use at least 8 characters.").length).toBeGreaterThan(0);
    expect(calls.some((call) => call.path === "/auth/password")).toBe(false);
  });

  it("shows a wrong current password next to the field", async () => {
    setup(OWNED, { "POST /auth/password": () => apiError(403, "WRONG_PASSWORD", "x") });
    renderApp("/w/w1/settings");
    const user = userEvent.setup();
    const security = within(await screen.findByRole("region", { name: "Security" }));

    await user.type(security.getByLabelText("Current password"), "old password");
    await user.type(security.getByLabelText("New password"), "new password 1");
    await user.click(security.getByRole("button", { name: "Change password" }));

    expect(await security.findByText("That password is not right.")).toBeTruthy();
  });

  it("lists the devices and signs out the others", async () => {
    let devices = DEVICES;
    const { calls } = setup(OWNED, {
      "GET /auth/sessions": () => json(200, { sessions: devices }),
      "DELETE /auth/sessions/others": () => {
        devices = DEVICES.filter((device) => device.current);
        return json(200, { signed_out: 1 });
      },
    });
    renderApp("/w/w1/settings");
    const user = userEvent.setup();
    const security = within(await screen.findByRole("region", { name: "Security" }));

    expect(await security.findByText("Chrome on Windows")).toBeTruthy();
    expect(security.getByText("Safari on iPhone")).toBeTruthy();
    expect(security.getByText("This device")).toBeTruthy();

    await user.click(security.getByRole("button", { name: "Sign out of other devices" }));

    expect(await security.findByText("Only this device is signed in.")).toBeTruthy();
    expect(security.queryByText("Safari on iPhone")).toBeNull();
    // Nothing is left to sign out, so the button goes.
    expect(security.queryByRole("button", { name: "Sign out of other devices" })).toBeNull();
    expect(calls.some((call) => call.method === "DELETE")).toBe(true);
  });
});

describe("Settings: workspace", () => {
  it("renames the workspace and changes the key, and shows what the key will look like", async () => {
    const { calls } = setup(OWNED, {
      "PATCH /workspaces/w1": () =>
        json(200, { workspace: { ...OWNED, name: "Studio", key_prefix: "ST" } }),
    });
    renderApp("/w/w1/settings");
    const user = userEvent.setup();
    const section = within(await screen.findByRole("region", { name: "Demo Studio" }));

    await user.clear(section.getByLabelText("Workspace name"));
    await user.type(section.getByLabelText("Workspace name"), "Studio");
    await user.clear(section.getByLabelText("Key prefix"));
    await user.type(section.getByLabelText("Key prefix"), "st");

    expect(section.getByText(/stay as they are/)).toBeTruthy();
    expect((section.getByLabelText("Key prefix") as HTMLInputElement).value).toBe("ST");
    await user.click(section.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(patchOf(calls, "/workspaces/w1")).toEqual({ name: "Studio", key_prefix: "ST" }),
    );
  });

  it("refuses a key of one letter before any request", async () => {
    const { calls } = setup();
    renderApp("/w/w1/settings");
    const user = userEvent.setup();
    const section = within(await screen.findByRole("region", { name: "Demo Studio" }));

    await user.clear(section.getByLabelText("Key prefix"));
    await user.type(section.getByLabelText("Key prefix"), "a");
    await user.click(section.getByRole("button", { name: "Save changes" }));

    expect(section.getByText("Use 2 to 5 letters.")).toBeTruthy();
    expect(calls.some((call) => call.path === "/workspaces/w1" && call.method === "PATCH")).toBe(
      false,
    );
  });

  it("is read only for a member", async () => {
    setup(SHARED);
    renderApp("/w/w1/settings");
    const section = within(await screen.findByRole("region", { name: "Demo Studio" }));

    expect((section.getByLabelText("Workspace name") as HTMLInputElement).disabled).toBe(true);
    expect(section.queryByRole("button", { name: "Save changes" })).toBeNull();
    expect(section.getByText("Only the workspace owner can change these.")).toBeTruthy();
  });

  it("says when the server refuses because the person is not the owner", async () => {
    setup(OWNED, { "PATCH /workspaces/w1": () => apiError(403, "NOT_WORKSPACE_OWNER", "x") });
    renderApp("/w/w1/settings");
    const user = userEvent.setup();
    const section = within(await screen.findByRole("region", { name: "Demo Studio" }));

    await user.type(section.getByLabelText("Workspace name"), "x");
    await user.click(section.getByRole("button", { name: "Save changes" }));

    expect(await section.findByText("Only the owner can change the workspace.")).toBeTruthy();
  });
});

describe("Settings: members", () => {
  it("lists the members, with the email of the person only", async () => {
    setup();
    renderApp("/w/w1/settings");
    const members = within(await screen.findByRole("region", { name: "Members" }));

    expect(await members.findByText("Ana Lopez")).toBeTruthy();
    expect(members.getByText("ana@example.com")).toBeTruthy();
    expect(members.getByText("owner")).toBeTruthy();
  });
});

describe("Profile", () => {
  it("shows who the person is and what they did", async () => {
    setup();
    renderApp("/w/w1/profile");

    expect(await screen.findByRole("heading", { name: "Ana Lopez" })).toBeTruthy();
    expect(screen.getByText("Owner of Demo Studio")).toBeTruthy();

    const left = within(await screen.findByRole("region", { name: "Where you left off" }));
    expect(left.getByRole("link", { name: /Export reports as PDF/ }).getAttribute("href")).toBe(
      "/w/w1/items/14",
    );
    expect(left.getByText(/R2 Bug fix/)).toBeTruthy();

    const wrote = within(await screen.findByRole("region", { name: "What you wrote" }));
    expect(wrote.getByText(/7 entries since October/)).toBeTruthy();
    expect(wrote.getByText("Render on the server")).toBeTruthy();

    const spaces = within(screen.getByRole("region", { name: "Workspaces" }));
    expect(spaces.getByText("3 items")).toBeTruthy();
  });

  it("changes the name", async () => {
    const { calls } = setup(OWNED, {
      "PATCH /auth/me": () => json(200, { user: { ...USER, last_name: null, first_name: "Ann" } }),
    });
    renderApp("/w/w1/profile");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Edit profile" }));
    await user.clear(screen.getByLabelText("First name"));
    await user.type(screen.getByLabelText("First name"), "Ann");
    await user.clear(screen.getByLabelText(/Last name/));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(/Entries you wrote now show the new name/)).toBeTruthy();
    expect(patchOf(calls, "/auth/me")).toEqual({ first_name: "Ann", last_name: null });
    expect(await screen.findByRole("heading", { name: "Ann" })).toBeTruthy();
  });

  it("says so when nothing is open", async () => {
    setup(OWNED, {
      "GET /me/activity": () =>
        json(200, {
          totals: {
            entries: 0,
            by_kind: { progress: 0, decision: 0, blocker: 0, context: 0 },
            since: null,
          },
          open_items: [],
          recent: [],
        }),
    });
    renderApp("/w/w1/profile");

    expect(await screen.findByText(/Nothing is open/)).toBeTruthy();
    expect(await screen.findByText("0 entries")).toBeTruthy();
  });
});

describe("Sign-up, step 2", () => {
  function signUp(extra: Record<string, Handler> = {}) {
    let signedIn = false;
    return mockFetch({
      "GET /auth/me": () =>
        signedIn ? json(200, { user: USER }) : apiError(401, "UNAUTHENTICATED", "Login required"),
      "POST /auth/signup": () => {
        signedIn = true;
        return json(201, { user: USER });
      },
      "GET /workspaces": () =>
        json(200, {
          workspaces: [{ id: "w1", name: "Ana's workspace", key_prefix: "AL", role: "owner" }],
        }),
      ...shellMocks("w1"),
      ...extra,
    });
  }

  async function createAccount(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText("First name"), "Ana");
    await user.type(screen.getByLabelText("Email"), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "12345678");
    await user.click(screen.getByRole("button", { name: "Create account" }));
  }

  it("shows the workspace that sign-up made, and saves a new name and key", async () => {
    const { calls } = signUp({
      "PATCH /workspaces/w1": () =>
        json(200, { workspace: { id: "w1", name: "Studio", key_prefix: "ST", role: "owner" } }),
    });
    const { router } = renderApp("/signup");
    const user = userEvent.setup();
    await createAccount(user);

    expect(await screen.findByRole("heading", { name: "Your workspace is ready" })).toBeTruthy();
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Ana's workspace");
    expect(router.state.location.pathname).toBe("/welcome");

    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Studio");
    await user.clear(screen.getByLabelText("Prefix"));
    await user.type(screen.getByLabelText("Prefix"), "st");
    expect(screen.getByText("ST-1")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Save and open workspace" }));

    await screen.findByRole("navigation", { name: "Main" });
    expect(router.state.location.pathname).toBe("/w/w1");
    expect(patchOf(calls, "/workspaces/w1")).toEqual({ name: "Studio", key_prefix: "ST" });
  });

  it("makes no request when the person keeps what was picked", async () => {
    const { calls } = signUp();
    renderApp("/signup");
    const user = userEvent.setup();
    await createAccount(user);

    await user.click(await screen.findByRole("button", { name: "Save and open workspace" }));

    await screen.findByRole("navigation", { name: "Main" });
    expect(calls.some((call) => call.method === "PATCH")).toBe(false);
  });

  it("shows the step once: a later visit to /welcome goes to the app", async () => {
    signUp();
    const { router } = renderApp("/signup");
    const user = userEvent.setup();
    await createAccount(user);
    await user.click(await screen.findByRole("button", { name: "Keep these and continue" }));
    await screen.findByRole("navigation", { name: "Main" });

    await router.navigate("/welcome");

    await waitFor(() => expect(router.state.location.pathname).toBe("/w/w1"));
  });

  it("refuses a key of one letter", async () => {
    signUp();
    renderApp("/signup");
    const user = userEvent.setup();
    await createAccount(user);

    await user.clear(await screen.findByLabelText("Prefix"));
    await user.type(screen.getByLabelText("Prefix"), "a");
    await user.click(screen.getByRole("button", { name: "Save and open workspace" }));

    expect(screen.getAllByText("Use 2 to 5 letters.").length).toBeGreaterThan(0);
  });
});
