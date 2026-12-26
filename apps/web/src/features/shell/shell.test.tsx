import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Workspace } from "../../api/auth";
import { apiError, json, mockFetch, type Handler } from "../../test/mock-fetch";
import { makeRecord, makeRound, recordPath, shellMocks, streamPath } from "../../test/fixtures";
import { renderApp } from "../../test/render";
import { resetPinsCache } from "../../lib/pins";
import { resetSidebarFromStorage } from "../../lib/sidebar";

const USER = { id: "u1", email: "ana@example.com", first_name: "Ana", last_name: "Lopez" };
const W1: Workspace = { id: "w1", name: "Demo Studio", key_prefix: "DEMO", role: "owner" };
const W2: Workspace = { id: "w2", name: "Side projects", key_prefix: "SP", role: "owner" };

function setup(workspaces: Workspace[] = [W1, W2], extra: Record<string, Handler> = {}) {
  const state = { workspaces };
  const handlers: Record<string, Handler> = {
    "GET /auth/me": () => json(200, { user: USER }),
    "GET /workspaces": () => json(200, { workspaces: state.workspaces }),
    ...shellMocks("w1"),
    ...shellMocks("w2"),
    ...shellMocks("w3"),
    ...extra,
  };
  return { state, ...mockFetch(handlers) };
}

const sidebar = async () => within(await screen.findByRole("complementary", { name: "Workspace" }));

describe("sidebar groups", () => {
  it("lists the ledger, the ecosystem and the planned features", async () => {
    setup();
    renderApp("/w/w1");
    const nav = within(await screen.findByRole("navigation", { name: "Main" }));

    expect(nav.getByRole("link", { name: /Active work/ }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(nav.getByRole("link", { name: /Blocked/ })).toBeTruthy();
    expect(nav.getByRole("link", { name: /Done recently/ })).toBeTruthy();
    expect(nav.getByRole("link", { name: /MCP & agents/ }).getAttribute("href")).toBe("/w/w1/mcp");

    // Planned: named with a version, and not a link.
    expect(nav.queryByRole("link", { name: /Audit timeline/ })).toBeNull();
    expect(nav.queryByRole("link", { name: /ClickUp/ })).toBeNull();
    expect(nav.getByText("v0.2")).toBeTruthy();
    expect(nav.getByText("v0.3")).toBeTruthy();
  });

  it("has no Pinned group until something is pinned", async () => {
    setup();
    renderApp("/w/w1");
    const nav = within(await screen.findByRole("navigation", { name: "Main" }));

    expect(nav.queryByText("Pinned")).toBeNull();
  });

  it("opens the palette from the Search button in the sidebar", async () => {
    setup();
    renderApp("/w/w1");
    const user = userEvent.setup();

    await user.click((await sidebar()).getByRole("button", { name: "Search" }));

    expect(document.querySelector("dialog.palette")?.hasAttribute("open")).toBe(true);
  });
});

describe("collapse", () => {
  it("collapses and expands, and remembers the choice on this device", async () => {
    setup();
    renderApp("/w/w1");
    const user = userEvent.setup();
    const aside = await screen.findByRole("complementary", { name: "Workspace" });
    expect(aside.getAttribute("data-slim")).toBe("false");

    await user.click(within(aside).getByRole("button", { name: "Collapse sidebar" }));
    expect(aside.getAttribute("data-slim")).toBe("true");
    expect(localStorage.getItem("tl-sidebar")).toBe("slim");
    // The names stay in the page for a screen reader.
    expect(within(aside).getByRole("link", { name: /Active work/ })).toBeTruthy();

    await user.click(within(aside).getByRole("button", { name: "Expand sidebar" }));
    expect(aside.getAttribute("data-slim")).toBe("false");
    expect(localStorage.getItem("tl-sidebar")).toBe("full");
  });

  it("starts collapsed when the device chose that", async () => {
    localStorage.setItem("tl-sidebar", "slim");
    resetSidebarFromStorage();
    setup();
    renderApp("/w/w1");

    const aside = await screen.findByRole("complementary", { name: "Workspace" });
    expect(aside.getAttribute("data-slim")).toBe("true");
  });
});

describe("workspace switcher", () => {
  it("shows the current workspace and lists all of them, with a tick on the current one", async () => {
    setup();
    renderApp("/w/w1");
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole("button", { name: "Workspace: Demo Studio. Switch workspace" }),
    );

    const menu = within(screen.getByRole("menu", { name: "Workspaces" }));
    const items = menu.getAllByRole("menuitemradio");
    expect(items.map((item) => item.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    expect(menu.getByRole("menuitemradio", { name: /Side projects/ })).toBeTruthy();
    expect(menu.getByRole("menuitem", { name: "New workspace" })).toBeTruthy();
  });

  it("opens on the current workspace, so Enter at once changes nothing", async () => {
    setup();
    // The second workspace is current, so "first item" and "ticked item" are not the same.
    const { router } = renderApp("/w/w2");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /Switch workspace/ }));
    expect(document.activeElement?.textContent).toContain("Side projects");
    await user.keyboard("{Enter}");

    expect(router.state.location.pathname).toBe("/w/w2");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("goes to another workspace", async () => {
    setup();
    const { router } = renderApp("/w/w1");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /Switch workspace/ }));
    await user.click(screen.getByRole("menuitemradio", { name: /Side projects/ }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/w/w2"));
    expect(
      await screen.findByRole("button", { name: "Workspace: Side projects. Switch workspace" }),
    ).toBeTruthy();
  });

  it("moves with the arrow keys, wraps, and gives the focus back on Escape", async () => {
    setup();
    renderApp("/w/w1");
    const user = userEvent.setup();
    const trigger = await screen.findByRole("button", { name: /Switch workspace/ });

    await user.click(trigger);
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toContain("Side projects");
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toContain("New workspace");
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toContain("Demo Studio");

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("closes on a click outside", async () => {
    setup();
    renderApp("/w/w1");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /Switch workspace/ }));
    await user.click(document.body);

    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("new workspace", () => {
  async function openDialog(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: /Switch workspace/ }));
    await user.click(screen.getByRole("menuitem", { name: "New workspace" }));
    return within(document.querySelector("dialog.modal") as HTMLElement);
  }

  it("suggests a key from the name until the person types their own", async () => {
    setup();
    renderApp("/w/w1");
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.type(dialog.getByLabelText("Name"), "Client work");
    expect((dialog.getByLabelText("Key") as HTMLInputElement).value).toBe("CW");
    expect(dialog.getByText("2 to 5 letters. Items are called CW-1, CW-2.")).toBeTruthy();

    await user.clear(dialog.getByLabelText("Key"));
    await user.type(dialog.getByLabelText("Key"), "acme");
    expect((dialog.getByLabelText("Key") as HTMLInputElement).value).toBe("ACME");

    // Their own key stays when the name changes.
    await user.type(dialog.getByLabelText("Name"), " two");
    expect((dialog.getByLabelText("Key") as HTMLInputElement).value).toBe("ACME");
  });

  it("only takes capital letters, five at most", async () => {
    setup();
    renderApp("/w/w1");
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.type(dialog.getByLabelText("Key"), "a1b-c2defgh");

    expect((dialog.getByLabelText("Key") as HTMLInputElement).value).toBe("ABCDE");
  });

  it("shows what is missing and moves the focus to the first problem", async () => {
    const { calls } = setup();
    renderApp("/w/w1");
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.click(dialog.getByRole("button", { name: "Create workspace" }));

    expect(dialog.getByText("Enter a name.")).toBeTruthy();
    expect(dialog.getByText("Use 2 to 5 letters.")).toBeTruthy();
    expect(document.activeElement).toBe(dialog.getByLabelText("Name"));
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("creates the workspace and goes to it", async () => {
    const created = { id: "w3", name: "Client work", key_prefix: "CW", role: "owner" };
    const { calls, state } = setup([W1], {
      "POST /workspaces": () => {
        state.workspaces = [W1, created];
        return json(201, { workspace: created });
      },
    });
    const { router } = renderApp("/w/w1");
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.type(dialog.getByLabelText("Name"), "  Client work ");
    await user.click(dialog.getByRole("button", { name: "Create workspace" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/w/w3"));
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      name: "Client work",
      key_prefix: "CW",
    });
    expect(
      await screen.findByRole("button", { name: "Workspace: Client work. Switch workspace" }),
    ).toBeTruthy();
    expect(document.querySelector("dialog.modal")?.hasAttribute("open")).toBe(false);
  });

  it("sends one request when the button is pressed twice", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { calls, state } = setup([W1], {
      "POST /workspaces": async () => {
        await gate;
        const created = { id: "w3", name: "Two", key_prefix: "TW", role: "owner" };
        state.workspaces = [W1, created];
        return json(201, { workspace: created });
      },
    });
    renderApp("/w/w1");
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.type(dialog.getByLabelText("Name"), "Two");
    await user.click(dialog.getByRole("button", { name: "Create workspace" }));
    await user.click(dialog.getByRole("button", { name: "Creating" }));
    release();

    await waitFor(() => expect(calls.filter((call) => call.method === "POST")).toHaveLength(1));
  });

  it("says when the limit is reached, and keeps what was typed", async () => {
    setup([W1], {
      "POST /workspaces": () =>
        apiError(409, "WORKSPACE_LIMIT_REACHED", "You can own up to 10 workspaces"),
    });
    renderApp("/w/w1");
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.type(dialog.getByLabelText("Name"), "Eleventh");
    await user.click(dialog.getByRole("button", { name: "Create workspace" }));

    expect(await dialog.findByText("You have reached the limit")).toBeTruthy();
    expect((dialog.getByLabelText("Name") as HTMLInputElement).value).toBe("Eleventh");
  });
});

describe("account menu", () => {
  it("shows the name, the email and the three choices", async () => {
    setup();
    renderApp("/w/w1");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Account: Ana Lopez" }));

    const menu = within(screen.getByRole("menu", { name: "Account" }));
    expect(menu.getByText("ana@example.com")).toBeTruthy();
    expect(menu.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Profile",
      "Settings",
      "Sign out",
    ]);
  });

  it("goes to Profile and Settings, and the breadcrumb follows", async () => {
    setup();
    const { router } = renderApp("/w/w1");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /^Account:/ }));
    await user.click(screen.getByRole("menuitem", { name: "Profile" }));
    expect(router.state.location.pathname).toBe("/w/w1/profile");
    expect(
      within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByText("Profile"),
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /^Account:/ }));
    await user.click(screen.getByRole("menuitem", { name: "Settings" }));
    expect(router.state.location.pathname).toBe("/w/w1/settings");
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeTruthy();
  });

  it("uses the initials of the name on the avatar", async () => {
    setup();
    renderApp("/w/w1");

    const trigger = await screen.findByRole("button", { name: "Account: Ana Lopez" });
    expect(trigger.querySelector(".avatar")?.textContent).toBe("AL");
  });
});

describe("breadcrumb", () => {
  it("names the list tab", async () => {
    setup([W1], {
      [`GET /workspaces/w1/items?status=blocked&limit=20`]: () =>
        json(200, { items: [], next_cursor: null }),
    });
    renderApp("/w/w1?status=blocked");

    const crumbs = within(await screen.findByRole("navigation", { name: "Breadcrumb" }));
    expect(crumbs.getByText("Blocked")).toBeTruthy();
  });

  it("shows the item key after a link back to the list", async () => {
    const record = makeRecord(14, [makeRound(1)]);
    setup([W1], {
      [recordPath("w1", 14)]: () => json(200, record),
      [streamPath("w1", 14, 1, "all")]: () => json(200, { items: [], next_cursor: null }),
    });
    renderApp("/w/w1/items/14");

    const crumbs = within(await screen.findByRole("navigation", { name: "Breadcrumb" }));
    expect(crumbs.getByRole("link", { name: "Active work" }).getAttribute("href")).toBe("/w/w1");
    expect(crumbs.getByText("DEMO-14")).toBeTruthy();
  });
});

describe("pinned items", () => {
  function itemSetup(title = "Export reports as PDF", type: "bug_fix" | "ui_fixes" = "bug_fix") {
    const record = makeRecord(14, [makeRound(1, { type })], { title });
    return setup([W1], {
      [recordPath("w1", 14)]: () => json(200, record),
      [streamPath("w1", 14, 1, "all")]: () => json(200, { items: [], next_cursor: null }),
    });
  }

  it("pins an item from its page and shows it in the sidebar", async () => {
    itemSetup();
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Pin" }));

    const nav = within(await screen.findByRole("navigation", { name: "Main" }));
    const link = nav.getByRole("link", { name: /Export reports as PDF/ });
    expect(link.getAttribute("href")).toBe("/w/w1/items/14");
    expect(link.getAttribute("aria-current")).toBe("page");
    expect(nav.getByText("DEMO-14")).toBeTruthy();
    // On an item page the list tabs are not "current": the pin is.
    expect(nav.getByRole("link", { name: /Active work/ }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("button", { name: "Pinned" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(JSON.parse(localStorage.getItem("tl-pins:w1")!)).toEqual([
      { number: 14, key: "DEMO-14", title: "Export reports as PDF", type: "bug_fix" },
    ]);
  });

  it("unpins", async () => {
    itemSetup();
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Pin" }));
    await user.click(screen.getByRole("button", { name: "Pinned" }));

    expect(screen.queryByText("Pinned", { selector: "p" })).toBeNull();
    expect(JSON.parse(localStorage.getItem("tl-pins:w1")!)).toEqual([]);
  });

  it("keeps pins per workspace", async () => {
    localStorage.setItem(
      "tl-pins:w2",
      JSON.stringify([{ number: 3, key: "SP-3", title: "Other", type: null }]),
    );
    resetPinsCache();
    setup();
    renderApp("/w/w1");

    const nav = within(await screen.findByRole("navigation", { name: "Main" }));
    expect(nav.queryByText("SP-3")).toBeNull();
  });

  it("renews the title of a pin when the item is opened", async () => {
    localStorage.setItem(
      "tl-pins:w1",
      JSON.stringify([{ number: 14, key: "DEMO-14", title: "Old title", type: "ui_fixes" }]),
    );
    resetPinsCache();
    itemSetup("New title", "bug_fix");
    renderApp("/w/w1/items/14");

    const nav = within(await screen.findByRole("navigation", { name: "Main" }));
    expect(await nav.findByRole("link", { name: /New title/ })).toBeTruthy();
    expect(nav.queryByText("Old title")).toBeNull();
    expect(JSON.parse(localStorage.getItem("tl-pins:w1")!)[0].type).toBe("bug_fix");
  });

  it("ignores a broken value in storage", async () => {
    localStorage.setItem("tl-pins:w1", "{not json");
    resetPinsCache();
    setup();
    renderApp("/w/w1");

    const nav = within(await screen.findByRole("navigation", { name: "Main" }));
    expect(nav.queryByText("Pinned")).toBeNull();
  });

  it("stops at five and says why", async () => {
    const five = [1, 2, 3, 4, 5].map((number) => ({
      number,
      key: `DEMO-${number}`,
      title: `Pinned ${number}`,
      type: null,
    }));
    localStorage.setItem("tl-pins:w1", JSON.stringify(five));
    resetPinsCache();
    itemSetup();
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    const button = await screen.findByRole("button", { name: "Pin" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.getAttribute("data-tip")).toMatch(/Unpin an item first/);
    await user.click(button);

    expect(JSON.parse(localStorage.getItem("tl-pins:w1")!)).toHaveLength(5);
  });
});
