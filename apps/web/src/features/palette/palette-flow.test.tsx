import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { json, mockFetch, type Handler } from "../../test/mock-fetch";
import {
  itemsPath,
  makeRecord,
  makeRow,
  NO_COUNTS,
  recordPath,
  streamPath,
  EMPTY_PAGE,
} from "../../test/fixtures";
import { renderApp } from "../../test/render";

const USER = { id: "u1", email: "ana@example.com", first_name: "Ana", last_name: null };
const WORKSPACES = {
  workspaces: [{ id: "w1", name: "Demo Studio", key_prefix: "DEMO", role: "owner" }],
};
const PALETTE_PATH = "GET /workspaces/w1/items?status=active&limit=100";

function app(extra: Record<string, Handler> = {}) {
  return mockFetch({
    "GET /auth/me": () => json(200, { user: USER }),
    "GET /workspaces": () => json(200, WORKSPACES),
    "GET /workspaces/w1/items/counts": () => json(200, { counts: NO_COUNTS }),
    [itemsPath("w1", "active")]: () => json(200, EMPTY_PAGE),
    [PALETTE_PATH]: () =>
      json(200, {
        items: [
          makeRow(1, { title: "Export reports as PDF" }),
          makeRow(2, { title: "Fix login redirect" }),
        ],
        next_cursor: null,
      }),
    ...extra,
  });
}

// By class, not by role: a closed <dialog> is not in the accessibility tree.
const dialog = () => document.querySelector("dialog.palette") as HTMLDialogElement;

describe("palette", () => {
  it("opens with Ctrl+K, and asks for the items only then", async () => {
    const { calls } = app();
    renderApp("/w/w1");
    await screen.findByRole("heading", { name: "Active work" });
    expect(calls.some((c) => c.path.includes("limit=100"))).toBe(false);

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await screen.findByRole("option", { name: /DEMO-1/ });
    expect(dialog().hasAttribute("open")).toBe(true);
    expect(calls.filter((c) => c.path.includes("limit=100"))).toHaveLength(1);
  });

  it("also opens with the Search button", async () => {
    app();
    renderApp("/w/w1");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Search" }));
    await screen.findByRole("option", { name: /Active work/ });
  });

  it("filters by what is typed and opens the item on Enter", async () => {
    app({
      [recordPath("w1", 2)]: () =>
        json(200, makeRecord(2, undefined, { title: "Fix login redirect" })),
      [streamPath("w1", 2, 1)]: () => json(200, { items: [], next_cursor: null }),
    });
    const { router } = renderApp("/w/w1");
    const user = userEvent.setup();

    await screen.findByRole("heading", { name: "Active work" });
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await screen.findByRole("option", { name: /DEMO-2/ });

    await user.type(screen.getByRole("combobox", { name: "Search" }), "login");
    const options = within(screen.getByRole("listbox", { name: "Results" })).getAllByRole("option");
    expect(options).toHaveLength(1);

    await user.keyboard("{Enter}");
    await waitFor(() => expect(router.state.location.pathname).toBe("/w/w1/items/2"));
    expect(dialog().hasAttribute("open")).toBe(false);
    await screen.findByRole("heading", { name: "Fix login redirect" });
  });

  it("moves the selection with the arrow keys", async () => {
    app();
    renderApp("/w/w1");
    const user = userEvent.setup();
    await screen.findByRole("heading", { name: "Active work" });
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await screen.findByRole("option", { name: /DEMO-1/ });

    // A browser puts the focus in the input when showModal() runs. jsdom does not.
    screen.getByRole("combobox", { name: "Search" }).focus();
    const selected = () =>
      within(screen.getByRole("listbox"))
        .getAllByRole("option")
        .findIndex((o) => o.getAttribute("aria-selected") === "true");
    expect(selected()).toBe(0);
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(selected()).toBe(2);
    await user.keyboard("{ArrowUp}");
    expect(selected()).toBe(1);
    await user.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}");
    expect(selected()).toBe(0);

    // Past the last row, the selection stays on the last row.
    const last = within(screen.getByRole("listbox")).getAllByRole("option").length - 1;
    await user.keyboard("{ArrowDown>12/}");
    expect(selected()).toBe(last);
  });

  it("goes back to the first row when the text changes", async () => {
    app();
    renderApp("/w/w1");
    const user = userEvent.setup();
    await screen.findByRole("heading", { name: "Active work" });
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await screen.findByRole("option", { name: /DEMO-1/ });

    const box = screen.getByRole("combobox", { name: "Search" });
    box.focus();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    await user.type(box, "demo");
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options[0]?.getAttribute("aria-selected")).toBe("true");
    expect(options.filter((o) => o.getAttribute("aria-selected") === "true")).toHaveLength(1);
  });

  it("says so when nothing matches, and Enter does nothing", async () => {
    app();
    const { router } = renderApp("/w/w1");
    const user = userEvent.setup();
    await screen.findByRole("heading", { name: "Active work" });
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await screen.findByRole("option", { name: /DEMO-1/ });

    await user.type(screen.getByRole("combobox", { name: "Search" }), "zzzz{Enter}");
    screen.getByText("Nothing matches “zzzz”.");
    expect(router.state.location.pathname).toBe("/w/w1");
  });

  it("closes on Ctrl+K again, and starts empty the next time", async () => {
    app();
    renderApp("/w/w1");
    const user = userEvent.setup();
    await screen.findByRole("heading", { name: "Active work" });

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await user.type(await screen.findByRole("combobox", { name: "Search" }), "pdf");
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await waitFor(() => expect(dialog().hasAttribute("open")).toBe(false));

    fireEvent.keyDown(document, { key: "k", metaKey: true });
    await waitFor(() => expect(dialog().hasAttribute("open")).toBe(true));
    expect((screen.getByRole("combobox", { name: "Search" }) as HTMLInputElement).value).toBe("");
  });

  it("opens the new item drawer from the New work item command", async () => {
    app();
    renderApp("/w/w1");
    const user = userEvent.setup();
    await screen.findByRole("heading", { name: "Active work" });

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await user.type(await screen.findByRole("combobox", { name: "Search" }), "new{Enter}");
    await waitFor(() => expect(dialog().hasAttribute("open")).toBe(false));
    expect(document.querySelector("dialog.drawer")?.hasAttribute("open")).toBe(true);
  });
});
