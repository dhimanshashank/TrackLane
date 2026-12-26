import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ItemRecord } from "../../api/record";
import { apiError, json, mockFetch, type Handler } from "../../test/mock-fetch";
import {
  EMPTY_PAGE,
  itemsPath,
  makeEvent,
  makeRecord,
  makeRound,
  NO_COUNTS,
  recordPath,
  streamPath,
} from "../../test/fixtures";
import { renderApp } from "../../test/render";

const USER = { id: "u1", email: "ana@example.com", first_name: "Ana", last_name: null };
const WORKSPACES = {
  workspaces: [{ id: "w1", name: "Demo Studio", key_prefix: "DEMO", role: "owner" }],
};
const ITEM = "/workspaces/w1/items/14";
const FILTERS = ["all", "log", "key", "notes", "agent", "git", "events"];

function setup(record: ItemRecord, extra: Record<string, Handler> = {}, withEvents = false) {
  const handlers: Record<string, Handler> = {
    "GET /auth/me": () => json(200, { user: USER }),
    "GET /workspaces": () => json(200, WORKSPACES),
    "GET /workspaces/w1/items/counts": () => json(200, { counts: NO_COUNTS }),
    [itemsPath("w1", "active")]: () => json(200, EMPTY_PAGE),
    [recordPath("w1", 14)]: () => json(200, record),
  };
  for (const round of record.iterations) {
    for (const filter of FILTERS) {
      handlers[streamPath("w1", 14, round.position, filter)] = () =>
        json(200, { items: withEvents ? [makeEvent(1)] : [], next_cursor: null });
    }
  }
  return mockFetch({ ...handlers, ...extra });
}

const openRecord = () => makeRecord(14, [makeRound(1, { type: "bug_fix" })]);

const box = async () =>
  (await screen.findByRole("textbox", { name: "Write an entry" })) as HTMLTextAreaElement;

describe("local drafts", () => {
  it("keeps what is typed in this tab, and brings it back after a reload", async () => {
    setup(openRecord());
    const first = renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /Decision$/ }));
    await user.type(await box(), "Retry three times");
    expect(JSON.parse(sessionStorage.getItem("tl-draft:w1:14")!)).toEqual({
      kind: "decision",
      body: "Retry three times",
    });
    first.router.dispose();
    document.body.innerHTML = "";

    renderApp("/w/w1/items/14");
    expect((await box()).value).toBe("Retry three times");
    expect(screen.getByRole("button", { name: /Decision$/, pressed: true })).toBeTruthy();
  });

  it("keeps a draft per item", async () => {
    sessionStorage.setItem(
      "tl-draft:w1:99",
      JSON.stringify({ kind: "blocker", body: "Another item" }),
    );
    setup(openRecord());
    renderApp("/w/w1/items/14");

    expect((await box()).value).toBe("");
  });

  it("ignores a draft with a kind that does not exist", async () => {
    sessionStorage.setItem("tl-draft:w1:14", JSON.stringify({ kind: "nonsense", body: "text" }));
    setup(openRecord());
    renderApp("/w/w1/items/14");

    expect((await box()).value).toBe("");
  });

  it("ignores a broken draft", async () => {
    sessionStorage.setItem("tl-draft:w1:14", "{not json");
    setup(openRecord());
    renderApp("/w/w1/items/14");

    expect((await box()).value).toBe("");
    expect(screen.getByRole("button", { name: /Progress/, pressed: true })).toBeTruthy();
  });

  it("removes the draft once the server has the entry", async () => {
    setup(openRecord(), { [`POST ${ITEM}/entries`]: () => json(201, { entry: {} }) });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.type(await box(), "Done with it");
    await user.click(screen.getByRole("button", { name: "Log entry" }));

    await waitFor(() =>
      expect(
        (screen.getByRole("textbox", { name: "Write an entry" }) as HTMLTextAreaElement).value,
      ).toBe(""),
    );
    expect(sessionStorage.getItem("tl-draft:w1:14")).toBeNull();
  });

  it("keeps the text when the connection is lost, says so, and does not call it saved", async () => {
    let online = false;
    const { calls } = setup(openRecord(), {
      [`POST ${ITEM}/entries`]: () => {
        if (!online) throw new TypeError("Failed to fetch");
        return json(201, { entry: {} });
      },
    });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.type(await box(), "Seeded an empty report");
    await user.click(screen.getByRole("button", { name: "Log entry" }));

    const alert = within(await screen.findByRole("alert"));
    expect(alert.getByText("Connection lost while writing")).toBeTruthy();
    expect(alert.getByText(/kept in this tab/)).toBeTruthy();
    expect((await box()).value).toBe("Seeded an empty report");
    expect(JSON.parse(sessionStorage.getItem("tl-draft:w1:14")!).body).toBe(
      "Seeded an empty report",
    );

    online = true;
    await user.click(alert.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(2));
    await waitFor(() => expect(screen.queryByText("Connection lost while writing")).toBeNull());
    await waitFor(() => expect(sessionStorage.getItem("tl-draft:w1:14")).toBeNull());
  });

  it("keeps the text for a server refusal too", async () => {
    setup(openRecord(), {
      [`POST ${ITEM}/entries`]: () => apiError(409, "NO_OPEN_ITERATION", "x"),
    });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.type(await box(), "Still here");
    await user.click(screen.getByRole("button", { name: "Log entry" }));

    expect(await screen.findByText(/no open round/)).toBeTruthy();
    expect((await box()).value).toBe("Still here");
  });
});

describe("a round with nothing written", () => {
  it("asks the four questions", async () => {
    setup(openRecord());
    renderApp("/w/w1/items/14");

    expect(await screen.findByText("What moved forward?")).toBeTruthy();
    expect(screen.getByText("What did you choose, and why?")).toBeTruthy();
    expect(screen.getByText("What is stopping you?")).toBeTruthy();
    expect(screen.getByText("What will you have forgotten in three weeks?")).toBeTruthy();
  });

  it("fills the composer when a question is picked", async () => {
    setup(openRecord());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByText("What is stopping you?"));

    expect(screen.getByRole("button", { name: /Blocker/, pressed: true })).toBeTruthy();
    const field = (await box()) as HTMLTextAreaElement;
    expect(document.activeElement).toBe(field);
    // The box asks the same question.
    expect(field.placeholder).toBe("What is stopping you?");
  });

  it("is still shown when only an event such as Work item created is in the feed", async () => {
    setup(openRecord(), {}, true);
    renderApp("/w/w1/items/14");

    await screen.findByText("Entry 1");
    expect(screen.getByText("What moved forward?")).toBeTruthy();
  });

  it("is not shown once something is written", async () => {
    setup(makeRecord(14, [makeRound(1, { type: "bug_fix", entry_count: 1 })]), {}, true);
    renderApp("/w/w1/items/14");

    await screen.findByText("Entry 1");
    expect(screen.queryByText("What moved forward?")).toBeNull();
  });

  it("is not shown on a closed round, where nothing can be written", async () => {
    setup(makeRecord(14, [makeRound(1, { closed_at: "2026-11-05T10:00:00.000Z" })]));
    renderApp("/w/w1/items/14");

    expect(await screen.findByText("Nothing recorded in this round yet.")).toBeTruthy();
    expect(screen.queryByText("What moved forward?")).toBeNull();
  });
});

describe("loading the item", () => {
  it("shows no skeleton while a quick answer is on its way", async () => {
    setup(openRecord(), {
      [recordPath("w1", 14)]: async () => {
        await new Promise((resolve) => setTimeout(resolve, 80));
        return json(200, openRecord());
      },
    });
    renderApp("/w/w1/items/14");

    // The shell is there and the item is on its way: still no skeleton.
    await screen.findByRole("navigation", { name: "Main" });
    expect(screen.queryByRole("status", { name: "Loading the item" })).toBeNull();
    await screen.findByRole("heading", { name: "Item 14" });
    expect(screen.queryByRole("status", { name: "Loading the item" })).toBeNull();
  });
});
