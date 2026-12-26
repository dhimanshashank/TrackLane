import { screen, waitFor, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ItemRecord, Round, StreamEvent } from "../../api/record";
import { apiError, json, mockFetch, type Handler } from "../../test/mock-fetch";
import {
  EMPTY_PAGE,
  itemsPath,
  makeEvent,
  makeRecord,
  makeRound,
  makeStage,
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
const FILTERS = ["all", "log", "key", "git", "events"];

function setup(record: ItemRecord, extra: Record<string, Handler> = {}) {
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
        json(200, { items: [], next_cursor: null });
    }
  }
  return mockFetch({ ...handlers, ...extra });
}

const open = (overrides: Partial<Round> = {}) =>
  makeRound(2, {
    type: "bug_fix",
    summary: "Fix the blank page",
    entry_count: 5,
    entry_counts: { progress: 2, decision: 2, blocker: 1, context: 0, agent: 0 },
    latest_decision: {
      id: "d1",
      author_type: "user",
      created_at: "2026-11-14T10:00:00.000Z",
      excerpt: "The guard belongs in ReportService",
    },
    latest_blocker: {
      id: "b1",
      author_type: "user",
      created_at: "2026-11-15T10:00:00.000Z",
      excerpt: "Staging has no sample data",
    },
    stages: [makeStage(1, { status: "done" }), makeStage(2)],
    ...overrides,
  });

const closed = () => makeRound(1, { closed_at: "2026-11-05T10:00:00.000Z", summary: "First pass" });
const twoRounds = (second = open()) => makeRecord(14, [closed(), second]);

describe("briefing strip and filters", () => {
  it("shows the newest decision and blocker, with how many there are", async () => {
    setup(twoRounds());
    renderApp("/w/w1/items/14");

    const brief = within(await screen.findByRole("group", { name: "Round 2 briefing" }));
    expect(brief.getByText("The guard belongs in ReportService")).toBeTruthy();
    expect(brief.getByText("Staging has no sample data")).toBeTruthy();
    expect(brief.getByRole("button", { name: /^Decisions: 2/ })).toBeTruthy();
    expect(brief.getByRole("button", { name: /^Blockers: 1/ })).toBeTruthy();
  });

  const NOTHING = {
    summary: null,
    latest_decision: null,
    latest_blocker: null,
    entry_counts: { progress: 0, decision: 0, blocker: 0, context: 1, agent: 0 },
  };

  it("is one line while the round has no summary, decision or blocker", async () => {
    setup(twoRounds(open(NOTHING)));
    renderApp("/w/w1/items/14");

    const brief = await screen.findByRole("group", { name: "Round 2 briefing" });
    expect(brief.textContent).toBe("+ Add round summary0 decisions0 blockers");
    expect(within(brief).getAllByRole("button")).toHaveLength(1);

    await userEvent.setup().click(within(brief).getByRole("button"));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Round summary" }));
  });

  it("shows only the card that has something in it", async () => {
    setup(
      twoRounds(
        open({
          latest_blocker: null,
          entry_counts: { progress: 0, decision: 2, blocker: 0, context: 0, agent: 0 },
        }),
      ),
    );
    renderApp("/w/w1/items/14");

    const brief = within(await screen.findByRole("group", { name: "Round 2 briefing" }));
    expect(brief.getByRole("button", { name: /^Decisions: 2/ })).toBeTruthy();
    expect(brief.queryByRole("button", { name: /Blockers/ })).toBeNull();
    expect(brief.getByText("0 blockers")).toBeTruthy();
    expect(brief.queryByText("0 decisions")).toBeNull();
  });

  it("does the same for a round that has only a blocker", async () => {
    setup(
      twoRounds(
        open({
          latest_decision: null,
          entry_counts: { progress: 0, decision: 0, blocker: 1, context: 0, agent: 0 },
        }),
      ),
    );
    renderApp("/w/w1/items/14");

    const brief = within(await screen.findByRole("group", { name: "Round 2 briefing" }));
    expect(brief.getByRole("button", { name: /^Blockers: 1/ })).toBeTruthy();
    expect(brief.queryByRole("button", { name: /Decisions/ })).toBeNull();
    expect(brief.getByText("0 decisions")).toBeTruthy();
  });

  it("opens the decisions and blockers from the strip, and keeps it in the address", async () => {
    const { calls } = setup(twoRounds());
    const { router } = renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /^Decisions: 2/ }));

    expect(router.state.location.search).toBe("?show=key");
    await waitFor(() =>
      expect(calls.some((c) => c.path === streamPath("w1", 14, 2, "key").slice(4))).toBe(true),
    );
    expect(
      screen.getByRole("button", { name: /^Decisions & blockers/, pressed: true }),
    ).toBeTruthy();
  });

  it("shows a count on the filters that have one", async () => {
    setup(twoRounds());
    renderApp("/w/w1/items/14");
    const filters = within(await screen.findByRole("group", { name: "Filter the record" }));

    expect(filters.getByRole("button", { name: /^Log\s*5$/ })).toBeTruthy();
    expect(filters.getByRole("button", { name: /^Decisions & blockers\s*3$/ })).toBeTruthy();
    expect(
      filters.getAllByRole("button").map((one) => one.textContent?.replace(/\d+$/, "")),
    ).toEqual(["All", "Decisions & blockers", "Log", "Git", "Events"]);
  });

  it("starts on the filter in the address, and drops it when another round is picked", async () => {
    setup(twoRounds());
    const { router } = renderApp("/w/w1/items/14?show=git&round=2");
    const user = userEvent.setup();

    expect(await screen.findByRole("button", { name: "Git", pressed: true })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /^Round 1, / }));

    expect(router.state.location.search).toBe("?round=1");
  });

  it("falls back to All for a filter that does not exist", async () => {
    setup(twoRounds());
    renderApp("/w/w1/items/14?show=nonsense");

    expect(await screen.findByRole("button", { name: "All", pressed: true })).toBeTruthy();
  });
});

describe("stages that came from an earlier round", () => {
  it("shows where a carried stage came from", async () => {
    setup(
      twoRounds(
        open({
          stages: [
            makeStage(5, { name: "Tests", carried_from_round: 1 }),
            makeStage(6, { name: "Docs" }),
          ],
        }),
      ),
    );
    renderApp("/w/w1/items/14");

    const carried = await screen.findByRole("button", { name: /Tests.*carried from round 1/ });
    expect(carried.textContent).toContain("↩R1");
    expect(screen.getByRole("button", { name: /^Docs, To do/ }).textContent).not.toContain("↩");
  });
});

describe("round summary", () => {
  const SUMMARY = `PATCH ${ITEM}/iterations/2`;

  it("edits the summary of the open round", async () => {
    const { calls } = setup(twoRounds(), { [SUMMARY]: () => json(200, { iteration: {} }) });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Edit summary" }));
    const box = screen.getByRole("textbox", { name: "Round summary" });
    await user.clear(box);
    await user.type(box, "A better reason");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ summary: "A better reason" }),
    );
  });

  it("sends null when the text is cleared", async () => {
    const { calls } = setup(twoRounds(), { [SUMMARY]: () => json(200, { iteration: {} }) });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Edit summary" }));
    await user.clear(screen.getByRole("textbox", { name: "Round summary" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ summary: null }),
    );
  });

  it("makes no request when nothing changed", async () => {
    const { calls } = setup(twoRounds());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Edit summary" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(calls.some((c) => c.method === "PATCH")).toBe(false);
    expect(screen.queryByRole("textbox", { name: "Round summary" })).toBeNull();
  });

  it("says when the round was closed in the meantime", async () => {
    setup(twoRounds(), { [SUMMARY]: () => apiError(409, "ITERATION_CLOSED", "x") });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Edit summary" }));
    await user.type(screen.getByRole("textbox", { name: "Round summary" }), "!");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("This round is closed, so it cannot change.")).toBeTruthy();
  });

  it("has no Edit button on a closed round", async () => {
    setup(twoRounds());
    renderApp("/w/w1/items/14?round=1");

    expect(await screen.findByText("First pass", { selector: "p" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit summary" })).toBeNull();
  });
});

describe("Mark done asks first", () => {
  async function ask(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole("button", { name: /^Status: In progress/ }));
    await user.click(screen.getByRole("menuitemradio", { name: /^Done/ }));
    return screen.getByRole("group", { name: "Mark DEMO-14 done" });
  }

  it("says what will close and how many stages are open", async () => {
    setup(twoRounds());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    const panel = within(await ask(user));

    expect(panel.getByText(/Round 2 closes with it/)).toBeTruthy();
    expect(panel.getByText(/1 stage is not done yet/)).toBeTruthy();
    // Enter by habit must not finish the work.
    expect(document.activeElement).toBe(panel.getByRole("button", { name: "Not yet" }));
  });

  it("changes nothing on Not yet and on Escape", async () => {
    const { calls } = setup(twoRounds());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    const panel = within(await ask(user));
    await user.click(panel.getByRole("button", { name: "Not yet" }));
    expect(screen.queryByRole("group", { name: "Mark DEMO-14 done" })).toBeNull();

    await ask(user);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "Mark DEMO-14 done" })).toBeNull();
    expect(calls.some((c) => c.method === "PATCH")).toBe(false);
  });

  it("sends done once the person confirms", async () => {
    const { calls } = setup(twoRounds(), { [`PATCH ${ITEM}`]: () => json(200, { item: {} }) });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    const panel = within(await ask(user));
    await user.click(panel.getByRole("button", { name: "Close the round and finish" }));

    await waitFor(() =>
      expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ status: "done" }),
    );
  });

  it("does not ask for the other statuses", async () => {
    const { calls } = setup(twoRounds(), { [`PATCH ${ITEM}`]: () => json(200, { item: {} }) });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /^Status: In progress/ }));
    await user.click(screen.getByRole("menuitemradio", { name: /^Blocked/ }));

    await waitFor(() =>
      expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ status: "blocked" }),
    );
    expect(screen.queryByRole("group", { name: "Mark DEMO-14 done" })).toBeNull();
  });
});

describe("composer", () => {
  const field = () => screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Write an entry" });

  it("is one row until it gets the focus, and then stays open", async () => {
    setup(twoRounds());
    renderApp("/w/w1/items/14");
    const box = await field();
    const user = userEvent.setup();
    expect(box.rows).toBe(1);
    expect(box.closest("[data-compact]")).toBeTruthy();

    await user.click(box);
    expect(box.rows).toBe(3);
    await user.click(document.body);
    expect(box.rows).toBe(3);
    expect(box.closest("[data-compact]")).toBeNull();
  });

  it("opens with L, and with 1 to 4 for a kind, from anywhere on the page", async () => {
    setup(twoRounds());
    renderApp("/w/w1/items/14");
    const box = await field();
    const user = userEvent.setup();

    await user.keyboard("{Control>}l{/Control}");
    expect(document.activeElement).not.toBe(box);

    await user.keyboard("l");
    expect(document.activeElement).toBe(box);
    expect(box.value).toBe("");

    box.blur();
    await user.keyboard("3");
    expect(document.activeElement).toBe(box);
    expect(screen.getByRole("button", { name: /Blocker/, pressed: true })).toBeTruthy();
    expect(box.value).toBe("");
  });

  it("leaves the keys alone in another field", async () => {
    setup(twoRounds());
    renderApp("/w/w1/items/14");
    await field();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "+ Commit or MR" }));
    const other = screen
      .getAllByRole<HTMLInputElement>("textbox")
      .find((el) => el.tagName === "INPUT")!;
    await user.type(other, "l2");
    expect(document.activeElement).toBe(other);
    expect(other.value).toContain("l2");
  });

  it("picks the kind with 1 to 4 while the box is empty", async () => {
    setup(twoRounds());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();
    const box = await screen.findByRole("textbox", { name: "Write an entry" });

    await user.type(box, "2");
    expect(screen.getByRole("button", { name: /Decision/, pressed: true })).toBeTruthy();
    expect((box as HTMLTextAreaElement).value).toBe("");

    await user.type(box, "3");
    expect(screen.getByRole("button", { name: /Blocker/, pressed: true })).toBeTruthy();

    // 5 is not a kind.
    await user.type(box, "5");
    expect((box as HTMLTextAreaElement).value).toBe("5");
  });

  it("types a digit as text once the box has text", async () => {
    setup(twoRounds());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();
    const box = (await screen.findByRole("textbox", {
      name: "Write an entry",
    })) as HTMLTextAreaElement;

    await user.type(box, "Fixed 2 bugs");

    expect(box.value).toBe("Fixed 2 bugs");
    expect(screen.getByRole("button", { name: /Progress/, pressed: true })).toBeTruthy();
  });

  it("adds a commit as a reference, with the repository of the branch", async () => {
    const withBranch = open({
      git_refs: [
        {
          id: "g1",
          kind: "branch",
          repo: "acme/app",
          ref: "fix/blank",
          title: null,
          url: null,
          mr_state: null,
          created_at: "2026-11-06T10:00:00.000Z",
        },
      ],
    });
    const { calls } = setup(twoRounds(withBranch), {
      [`POST ${ITEM}/git-refs`]: () => json(201, { git_ref: {} }),
    });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "+ Commit or MR" }));
    const form = within(screen.getByRole("form", { name: "Commit or merge request" }));
    expect((form.getByLabelText("Repository") as HTMLInputElement).value).toBe("acme/app");
    await user.type(form.getByLabelText("Commit SHA"), "3e9a1f0");
    await user.type(form.getByLabelText("Message"), "add the guard");
    await user.click(form.getByRole("button", { name: "Add reference" }));

    await waitFor(() =>
      expect(calls.find((c) => c.method === "POST")?.body).toEqual({
        kind: "commit",
        repo: "acme/app",
        ref: "3e9a1f0",
        title: "add the guard",
      }),
    );
  });

  it("adds a merge request by its number", async () => {
    const { calls } = setup(twoRounds(), {
      [`POST ${ITEM}/git-refs`]: () => json(201, { git_ref: {} }),
    });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "+ Commit or MR" }));
    const form = within(screen.getByRole("form", { name: "Commit or merge request" }));
    await user.click(form.getByRole("button", { name: "Merge request" }));
    await user.type(form.getByLabelText("Repository"), "acme/app");
    await user.type(form.getByLabelText("Merge request number"), "42");
    await user.click(form.getByRole("button", { name: "Add reference" }));

    await waitFor(() =>
      expect(calls.find((c) => c.method === "POST")?.body).toEqual({
        kind: "merge_request",
        repo: "acme/app",
        ref: "42",
      }),
    );
  });

  it("checks the SHA and the repository before any request", async () => {
    const { calls } = setup(twoRounds());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "+ Commit or MR" }));
    const form = within(screen.getByRole("form", { name: "Commit or merge request" }));
    await user.click(form.getByRole("button", { name: "Add reference" }));
    expect(form.getByText(/Use the commit SHA/)).toBeTruthy();

    await user.type(form.getByLabelText("Commit SHA"), "zzzzzzz");
    await user.click(form.getByRole("button", { name: "Add reference" }));
    expect(form.getByText(/Use the commit SHA/)).toBeTruthy();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("says when the reference is already on the round", async () => {
    setup(twoRounds(), { [`POST ${ITEM}/git-refs`]: () => apiError(409, "ALREADY_EXISTS", "x") });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "+ Commit or MR" }));
    const form = within(screen.getByRole("form", { name: "Commit or merge request" }));
    await user.type(form.getByLabelText("Repository"), "acme/app");
    await user.type(form.getByLabelText("Commit SHA"), "3e9a1f0");
    await user.click(form.getByRole("button", { name: "Add reference" }));

    expect(await form.findByText("This reference is already on the round.")).toBeTruthy();
  });
});

describe("MCP context", () => {
  const LOG: StreamEvent[] = [
    makeEvent(2, {
      entry: {
        id: "e2",
        kind: "decision",
        body: "Use the queue",
        author_type: "user",
        edited_at: null,
      },
    }),
  ];

  it("shows the packet and an estimate of its size", async () => {
    setup(twoRounds(), {
      [streamPath("w1", 14, 2, "log")]: () => json(200, { items: LOG, next_cursor: null }),
    });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("tab", { name: "MCP context" }));

    const panel = within(await screen.findByRole("region", { name: "MCP context" }));
    expect(await panel.findByText(/# DEMO-14 Item 14/)).toBeTruthy();
    expect(panel.getByText(/\[Decision\] Use the queue/)).toBeTruthy();
    expect(panel.getByText(/about \d+ tokens/)).toBeTruthy();
    expect(screen.getByRole("tab", { name: "MCP context", selected: true })).toBeTruthy();
  });

  it("copies with the keyboard shortcut", async () => {
    setup(twoRounds());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();
    await screen.findByRole("button", { name: "Copy for agent" });

    await user.keyboard("{Control>}{Shift>}c{/Shift}{/Control}");

    expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
    expect(await navigator.clipboard.readText()).toContain("# DEMO-14 Item 14");
  });

  it("does not copy on Ctrl and C alone", async () => {
    setup(twoRounds());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();
    await screen.findByRole("button", { name: "Copy for agent" });

    await user.keyboard("{Control>}c{/Control}");

    expect(screen.queryByRole("button", { name: "Copied" })).toBeNull();
  });

  it("goes back to the stages", async () => {
    setup(twoRounds());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("tab", { name: "MCP context" }));
    await user.click(screen.getByRole("tab", { name: "Stages & Git" }));

    expect(await screen.findByRole("region", { name: "Round 2 stages" })).toBeTruthy();
  });
});

describe("the stage list", () => {
  const STAGE = `PATCH ${ITEM}/stages/stage-2`;

  it("says what a click does, and marks a stage as blocked with its own button", async () => {
    const { calls } = setup(twoRounds(), { [STAGE]: () => json(200, { stage: {} }) });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    const list = within(await screen.findByRole("region", { name: "Round 2 stages" }));
    expect(list.getByText("→ In progress")).toBeTruthy();
    // Not on the stage that is done.
    const block = list.getAllByRole("button", { name: /^Mark .* as blocked$/ });
    expect(block).toHaveLength(1);
    await user.click(block[0]!);

    await waitFor(() =>
      expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ status: "blocked" }),
    );
  });

  it("has no block button on a closed round", async () => {
    setup(
      makeRecord(14, [
        makeRound(1, { closed_at: "2026-11-05T10:00:00.000Z", stages: [makeStage(1)] }),
        open(),
      ]),
    );
    renderApp("/w/w1/items/14?round=1");

    const list = within(await screen.findByRole("region", { name: "Round 1 stages" }));
    expect(list.queryByRole("button", { name: /as blocked$/ })).toBeNull();
  });
});
