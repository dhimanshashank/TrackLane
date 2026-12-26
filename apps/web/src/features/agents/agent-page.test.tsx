import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { json, mockFetch, type Handler } from "../../test/mock-fetch";
import {
  itemsPath,
  makeEvent,
  makeRecord,
  makeRound,
  makeRow,
  recordPath,
  shellMocks,
  streamPath,
} from "../../test/fixtures";
import { renderApp } from "../../test/render";

const USER = { id: "u1", email: "ana@example.com", first_name: "Ana", last_name: null };
const WORKSPACE = { id: "w1", name: "Demo Studio", key_prefix: "DEMO", role: "owner" };

const log = (body: string) => () =>
  json(200, {
    items: [
      makeEvent(1, {
        entry: { id: "e1", kind: "decision", body, author_type: "user", edited_at: null },
      }),
    ],
    next_cursor: null,
  });

function app(rows = [makeRow(14), makeRow(9)], extra: Record<string, Handler> = {}) {
  return mockFetch({
    "GET /auth/me": () => json(200, { user: USER }),
    "GET /workspaces": () => json(200, { workspaces: [WORKSPACE] }),
    ...shellMocks(),
    [itemsPath("w1", "active")]: () => json(200, { items: rows, next_cursor: null }),
    [recordPath("w1", 14)]: () =>
      json(
        200,
        makeRecord(14, [makeRound(1, { closed_at: "2026-11-05T10:00:00.000Z" }), makeRound(2)]),
      ),
    [streamPath("w1", 14, 2, "log")]: log("Use the queue"),
    [recordPath("w1", 9)]: () => json(200, makeRecord(9, [makeRound(1)])),
    [streamPath("w1", 9, 1, "log")]: log("Keep it small"),
    ...extra,
  });
}

const packet = () => screen.findByLabelText("Context to copy");

describe("the MCP & agents page", () => {
  it("shows the open round of the newest item, ready to copy", async () => {
    const user = userEvent.setup();
    app();
    renderApp("/w/w1/mcp");

    const text = (await packet()).textContent!;
    expect(text).toContain("# DEMO-14 Item 14");
    expect(text).toContain("Use the queue");
    expect(text).toContain("## Round 2");

    await user.click(screen.getByRole("button", { name: "Copy for agent" }));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
    expect(await navigator.clipboard.readText()).toBe(text);
  });

  it("changes the item, and keeps the choice in the address", async () => {
    app();
    const { router } = renderApp("/w/w1/mcp");
    await packet();

    await userEvent
      .setup()
      .selectOptions(screen.getByRole("combobox", { name: "Work item" }), "DEMO-9 Item 9");
    expect(await screen.findByText(/Keep it small/)).toBeTruthy();
    expect(router.state.location.search).toBe("?item=9");
  });

  it("starts on the item in the address, and ignores a number that is not there", async () => {
    app();
    const first = renderApp("/w/w1/mcp?item=9");
    expect((await packet()).textContent).toContain("# DEMO-9");
    first.router.dispose();
    document.body.innerHTML = "";

    renderApp("/w/w1/mcp?item=404");
    expect((await packet()).textContent).toContain("# DEMO-14");
  });

  it("says that the MCP server cannot be used yet", async () => {
    app();
    renderApp("/w/w1/mcp");

    const later = within(await screen.findByRole("region", { name: /^MCP server/ }));
    expect(later.getByText("Planned for v0.5")).toBeTruthy();
    expect(later.getByText(/You cannot connect it yet/)).toBeTruthy();
    for (const tool of ["get_work_item_context", "log_entry", "update_stage"]) {
      expect(later.getByText(tool)).toBeTruthy();
    }
    expect(later.queryByRole("button")).toBeNull();
  });

  it("points to the first item while there is no active work", async () => {
    app([]);
    renderApp("/w/w1/mcp");

    const link = await screen.findByRole("link", { name: "Start your first item" });
    expect(link.getAttribute("href")).toBe("/w/w1");
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});
