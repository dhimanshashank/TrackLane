import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ItemRecord, StreamEvent } from "../../api/record";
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
const PAGE = (items: StreamEvent[], next_cursor: string | null = null) => ({ items, next_cursor });
const ITEM = "/workspaces/w1/items/14";

// The record is a variable, so a test can change it between two reads, like the server does.
function setup(
  initial: ItemRecord,
  streams: Record<number, StreamEvent[]> = {},
  extra: Record<string, Handler> = {},
) {
  const state = { record: initial };
  const handlers: Record<string, Handler> = {
    "GET /auth/me": () => json(200, { user: USER }),
    "GET /workspaces": () => json(200, WORKSPACES),
    "GET /workspaces/w1/items/counts": () => json(200, { counts: NO_COUNTS }),
    [itemsPath("w1", "active")]: () => json(200, EMPTY_PAGE),
    [recordPath("w1", 14)]: () => json(200, state.record),
    ...extra,
  };
  for (const round of initial.iterations) {
    for (const filter of ["all", "log", "git", "events"]) {
      const key = streamPath("w1", 14, round.position, filter);
      handlers[key] ??= () => json(200, PAGE(streams[round.position] ?? []));
    }
  }
  return { state, ...mockFetch(handlers) };
}

const twoRounds = () =>
  makeRecord(
    14,
    [
      makeRound(1, {
        type: "initial_integration",
        summary: "First pass",
        closed_at: "2026-11-05T10:00:00.000Z",
        stages: [makeStage(1, { status: "done" })],
      }),
      makeRound(2, {
        type: "bug_fix",
        summary: "Fix the blank page",
        stages: [makeStage(2), makeStage(3, { status: "in_progress", name: "Ship it" })],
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
          {
            id: "g2",
            kind: "merge_request",
            repo: "acme/app",
            ref: "432",
            title: null,
            url: null,
            mr_state: "open",
            created_at: "2026-11-06T11:00:00.000Z",
          },
        ],
      }),
    ],
    { title: "Export reports", description: "As PDF" },
  );

describe("item screen: reading", () => {
  it("shows the title, the key, the rounds, the stages and the Git references", async () => {
    setup(twoRounds(), {
      2: [
        makeEvent(2),
        makeEvent(1, {
          entry: {
            id: "e1",
            kind: "decision",
            body: "Use a worker",
            author_type: "user",
            edited_at: null,
          },
        }),
      ],
    });
    renderApp("/w/w1/items/14");

    await screen.findByRole("heading", { name: "Export reports" });
    expect(screen.getByText("As PDF")).toBeTruthy();
    expect(screen.getAllByText("DEMO-14").length).toBeGreaterThan(0);

    const rounds = within(screen.getByRole("group", { name: "Rounds" }));
    expect(rounds.getAllByRole("button")).toHaveLength(2);
    expect(
      rounds.getByRole("button", { name: /Round 2, Bug fix, open/ }).getAttribute("aria-pressed"),
    ).toBe("true");

    const stages = within(await screen.findByRole("region", { name: "Round 2 stages" }));
    expect(stages.getByRole("button", { name: /Stage 2, To do/ })).toBeTruthy();
    expect(stages.getByRole("button", { name: /Ship it, In progress/ })).toBeTruthy();

    const git = within(screen.getByRole("region", { name: "Git and links" }));
    expect(git.getByText("fix/blank")).toBeTruthy();
    expect(git.getByText("!432 open")).toBeTruthy();
  });

  it("shows the record with the oldest entry first", async () => {
    setup(twoRounds(), {
      2: [
        makeEvent(2, {
          entry: {
            id: "e2",
            kind: "progress",
            body: "Second",
            author_type: "user",
            edited_at: null,
          },
        }),
        makeEvent(1, {
          entry: {
            id: "e1",
            kind: "progress",
            body: "First",
            author_type: "user",
            edited_at: null,
          },
        }),
      ],
    });
    renderApp("/w/w1/items/14");

    const feed = await screen.findByRole("list", { name: "Round record" });
    const text = within(feed)
      .getAllByRole("listitem")
      .map((li) => li.textContent ?? "");
    expect(text[0]).toContain("First");
    expect(text[1]).toContain("Second");
  });

  it("describes an event that is not an entry in plain words", async () => {
    setup(twoRounds(), {
      2: [
        makeEvent(1, {
          action: "stage.updated",
          entry: null,
          payload: {
            stage_id: "stage-3",
            before: { status: "pending" },
            after: { status: "in_progress" },
          },
        }),
      ],
    });
    renderApp("/w/w1/items/14");
    await screen.findByText("Ship it: To do to In progress");
  });

  it("shows a closed round when the address asks for it", async () => {
    setup(twoRounds(), {
      1: [
        makeEvent(5, {
          entry: {
            id: "e5",
            kind: "context",
            body: "Old text",
            author_type: "user",
            edited_at: null,
          },
        }),
      ],
    });
    const { router } = renderApp("/w/w1/items/14?round=1");

    await screen.findByText("Old text");
    expect(
      screen
        .getByRole("button", { name: /Round 1, Initial integration, closed/ })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(router.state.location.search).toBe("?round=1");
  });

  it("falls back to the newest round for a broken ?round", async () => {
    setup(twoRounds());
    renderApp("/w/w1/items/14?round=zz");
    await screen.findByRole("region", { name: "Round 2 stages" });
  });

  it("changes the address when a round is picked, and drops it for the newest round", async () => {
    setup(twoRounds());
    const { router } = renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /Round 1, / }));
    expect(router.state.location.search).toBe("?round=1");
    await screen.findByRole("region", { name: "Round 1 stages" });

    await user.click(screen.getByRole("button", { name: /Round 2, / }));
    expect(router.state.location.search).toBe("");
  });

  it("asks for the right filter when a filter is pressed", async () => {
    const { calls } = setup(twoRounds());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await screen.findByText("Nothing recorded in this round yet.");
    await user.click(screen.getByRole("button", { name: "Git" }));
    await screen.findByText("No Git events in this round.");
    expect(calls.some((c) => c.path.includes("/iterations/2/stream?filter=git"))).toBe(true);
  });

  it("loads an earlier page with the cursor", async () => {
    setup(
      twoRounds(),
      {},
      {
        [streamPath("w1", 14, 2)]: () =>
          json(
            200,
            PAGE(
              [
                makeEvent(30, {
                  entry: {
                    id: "e30",
                    kind: "progress",
                    body: "Newest",
                    author_type: "user",
                    edited_at: null,
                  },
                }),
              ],
              "30",
            ),
          ),
        [streamPath("w1", 14, 2, "all", "30")]: () =>
          json(
            200,
            PAGE([
              makeEvent(10, {
                entry: {
                  id: "e10",
                  kind: "progress",
                  body: "Oldest",
                  author_type: "user",
                  edited_at: null,
                },
              }),
            ]),
          ),
      },
    );
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await screen.findByText("Newest");
    await user.click(screen.getByRole("button", { name: "Show earlier" }));
    await screen.findByText("Oldest");
    expect(screen.queryByRole("button", { name: "Show earlier" })).toBeNull();
    const items = within(screen.getByRole("list", { name: "Round record" })).getAllByRole(
      "listitem",
    );
    expect(items[0]?.textContent).toContain("Oldest");
  });

  it("shows page not found for an item that does not exist", async () => {
    setup(twoRounds(), {}, { [recordPath("w1", 14)]: () => apiError(404, "WORK_ITEM_NOT_FOUND") });
    renderApp("/w/w1/items/14");
    await screen.findByRole("heading", { name: "Page not found" });
  });

  it("shows page not found, without a request, for a number that is not a number", async () => {
    const { calls } = setup(twoRounds());
    renderApp("/w/w1/items/abc");
    await screen.findByRole("heading", { name: "Page not found" });
    expect(calls.some((c) => c.path.includes("/items/abc"))).toBe(false);
  });

  it("offers a retry when the record cannot load", async () => {
    setup(twoRounds(), {}, { [recordPath("w1", 14)]: () => apiError(500, "INTERNAL") });
    renderApp("/w/w1/items/14");
    await screen.findByRole("button", { name: /try again|retry/i });
  });
});

describe("item screen: stages", () => {
  it("sends the next status and shows the new list", async () => {
    const { state, calls } = setup(
      twoRounds(),
      {},
      {
        [`PATCH ${ITEM}/stages/stage-2`]: () => json(200, { stage: {} }),
      },
    );
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    const stage = await screen.findByRole("button", { name: /Stage 2, To do/ });
    state.record = makeRecord(14, [
      twoRounds().iterations[0]!,
      makeRound(2, {
        stages: [
          makeStage(2, { status: "in_progress" }),
          makeStage(3, { status: "in_progress", name: "Ship it" }),
        ],
      }),
    ]);
    await user.click(stage);

    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ status: "in_progress" });
    await screen.findByRole("button", { name: /Stage 2, In progress/ });
  });

  it("does not let a closed round change", async () => {
    const { calls } = setup(twoRounds());
    renderApp("/w/w1/items/14?round=1");
    const user = userEvent.setup();

    const stage = await screen.findByRole("button", { name: /Stage 1, Done/ });
    expect((stage as HTMLButtonElement).disabled).toBe(true);
    await user.click(stage);
    expect(calls.some((c) => c.method === "PATCH")).toBe(false);
    expect(screen.queryByRole("button", { name: "+ Add stage" })).toBeNull();
  });

  it("adds a stage and rejects an empty name without a request", async () => {
    const { calls } = setup(
      twoRounds(),
      {},
      {
        [`POST ${ITEM}/stages`]: () => json(201, { stage: {} }),
      },
    );
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "+ Add stage" }));
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByText("Give the stage a name.")).toBeTruthy();
    expect(calls.some((c) => c.method === "POST")).toBe(false);

    await user.type(screen.getByRole("textbox", { name: "Stage name" }), "  Review  ");
    await user.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(calls.find((c) => c.method === "POST")?.body).toEqual({ name: "Review" }),
    );
  });

  it("shows the reason when the API refuses a stage change", async () => {
    setup(
      twoRounds(),
      {},
      {
        [`PATCH ${ITEM}/stages/stage-2`]: () => apiError(409, "ITERATION_CLOSED"),
      },
    );
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: /Stage 2, To do/ }));
    await screen.findByText("This round is closed, so it cannot change.");
  });
});

describe("item screen: entries", () => {
  it("logs an entry in the open round and clears the box", async () => {
    const { calls } = setup(
      twoRounds(),
      {},
      {
        [`POST ${ITEM}/entries`]: () => json(201, { entry: {} }),
      },
    );
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Decision" }));
    const box = screen.getByRole("textbox", { name: "Write an entry" }) as HTMLTextAreaElement;
    await user.type(box, "  Use a queue  ");
    await user.click(screen.getByRole("button", { name: "Log entry" }));

    await waitFor(() => expect(box.value).toBe(""));
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({
      kind: "decision",
      body: "Use a queue",
    });
  });

  it("does not log an empty or blank entry", async () => {
    const { calls } = setup(twoRounds());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    const submit = await screen.findByRole("button", { name: "Log entry" });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByRole("textbox", { name: "Write an entry" }), "   ");
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(submit.closest("form")!);
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("logs once when the form is sent twice", async () => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const { calls } = setup(
      twoRounds(),
      {},
      {
        [`POST ${ITEM}/entries`]: async () => {
          await held;
          return json(201, { entry: {} });
        },
      },
    );
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.type(await screen.findByRole("textbox", { name: "Write an entry" }), "Once");
    const form = screen.getByRole("button", { name: "Log entry" }).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    release();
    await waitFor(() => expect(screen.getByRole("button", { name: "Log entry" })).toBeTruthy());
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("sends Cmd or Ctrl and Enter as a submit", async () => {
    const { calls } = setup(
      twoRounds(),
      {},
      {
        [`POST ${ITEM}/entries`]: () => json(201, { entry: {} }),
      },
    );
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.type(
      await screen.findByRole("textbox", { name: "Write an entry" }),
      "Quick{Control>}{Enter}{/Control}",
    );
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
  });

  it("can also block the next stage with a blocker entry", async () => {
    const { calls } = setup(
      twoRounds(),
      {},
      {
        [`POST ${ITEM}/entries`]: () => json(201, { entry: {} }),
      },
    );
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Blocker" }));
    await user.click(screen.getByRole("checkbox", { name: /Also mark “Stage 2” as blocked/ }));
    await user.type(screen.getByRole("textbox", { name: "Write an entry" }), "Waiting on design");
    await user.click(screen.getByRole("button", { name: "Log entry" }));

    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({
      kind: "blocker",
      body: "Waiting on design",
      blocked_stage_id: "stage-2",
    });
  });

  it("keeps the text and shows the reason when the API refuses", async () => {
    setup(
      twoRounds(),
      {},
      {
        [`POST ${ITEM}/entries`]: () => apiError(409, "NO_OPEN_ITERATION"),
      },
    );
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    const box = (await screen.findByRole("textbox", {
      name: "Write an entry",
    })) as HTMLTextAreaElement;
    await user.type(box, "Do not lose me");
    await user.click(screen.getByRole("button", { name: "Log entry" }));

    await screen.findByText("This item has no open round. Start a new round first.");
    expect(box.value).toBe("Do not lose me");
  });

  it("locks the box on a closed round and points to the open round", async () => {
    setup(twoRounds());
    const { router } = renderApp("/w/w1/items/14?round=1");
    const user = userEvent.setup();

    await screen.findByText(/Round 1 is closed. New entries go to round 2./);
    expect(screen.queryByRole("textbox", { name: "Write an entry" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Go to round 2" }));
    expect(router.state.location.search).toBe("");
    await screen.findByRole("textbox", { name: "Write an entry" });
  });
});

describe("item screen: rounds and status", () => {
  it("starts a new round with a reason and carries stages over", async () => {
    const { calls } = setup(
      twoRounds(),
      {},
      {
        [`POST ${ITEM}/iterations`]: () => json(201, { iteration: { position: 3 } }),
      },
    );
    const { router } = renderApp("/w/w1/items/14?round=1");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Start round 3" }));
    const panel = within(screen.getByRole("form", { name: "Start round 3" }));
    await user.click(panel.getByRole("radio", { name: "Requirement update" }));
    await user.type(panel.getByRole("textbox"), "  The client changed the format  ");
    await user.click(panel.getByRole("button", { name: "Start round 3" }));

    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({
      type: "requirement_update",
      why: "The client changed the format",
      carry_over: true,
    });
    await waitFor(() => expect(router.state.location.search).toBe(""));
    expect(screen.queryByRole("form", { name: "Start round 3" })).toBeNull();
  });

  it("needs a reason, and sends no request without it", async () => {
    const { calls } = setup(twoRounds());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Start round 3" }));
    const panel = within(screen.getByRole("form", { name: "Start round 3" }));
    await user.click(panel.getByRole("button", { name: "Start round 3" }));

    expect(screen.getByText("Say why this round starts.")).toBeTruthy();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("can leave the stages behind", async () => {
    const { calls } = setup(
      twoRounds(),
      {},
      {
        [`POST ${ITEM}/iterations`]: () => json(201, { iteration: { position: 3 } }),
      },
    );
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Start round 3" }));
    const panel = within(screen.getByRole("form", { name: "Start round 3" }));
    await user.click(panel.getByRole("checkbox", { name: /Carry over 2 unfinished stages/ }));
    await user.type(panel.getByRole("textbox"), "Fresh start");
    await user.click(panel.getByRole("button", { name: "Start round 3" }));

    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(
      (calls.find((c) => c.method === "POST")?.body as { carry_over: boolean }).carry_over,
    ).toBe(false);
  });

  it("marks the item done and can reopen it", async () => {
    const { state, calls } = setup(
      twoRounds(),
      {},
      {
        [`PATCH ${ITEM}`]: () => json(200, { item: {} }),
      },
    );
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    const markDone = await screen.findByRole("button", { name: "Mark done" });
    state.record = makeRecord(14, twoRounds().iterations, { status: "done" });
    await user.click(markDone);
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ status: "done" });

    await user.click(await screen.findByRole("button", { name: "Reopen" }));
    expect(calls.filter((c) => c.method === "PATCH")[1]?.body).toEqual({ status: "in_progress" });
  });
});

describe("item screen: header", () => {
  it("sends only the title that changed", async () => {
    const { calls } = setup(twoRounds(), {}, { [`PATCH ${ITEM}`]: () => json(200, { item: {} }) });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Edit title and description" }));
    const title = screen.getByRole("textbox", { name: "Title" });
    await user.clear(title);
    await user.type(title, "  New title  ");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ title: "New title" });
  });

  it("sends nothing when nothing changed", async () => {
    const { calls } = setup(twoRounds());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Edit title and description" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(calls.some((c) => c.method === "PATCH")).toBe(false);
    await screen.findByRole("heading", { name: "Export reports" });
  });

  it("refuses an empty title", async () => {
    const { calls } = setup(twoRounds());
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Edit title and description" }));
    await user.clear(screen.getByRole("textbox", { name: "Title" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Give the item a title.")).toBeTruthy();
    expect(calls.some((c) => c.method === "PATCH")).toBe(false);
  });

  it("clears the description with null", async () => {
    const { calls } = setup(twoRounds(), {}, { [`PATCH ${ITEM}`]: () => json(200, { item: {} }) });
    renderApp("/w/w1/items/14");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "Edit title and description" }));
    await user.clear(screen.getByRole("textbox", { name: "Description" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ description: null });
  });
});
