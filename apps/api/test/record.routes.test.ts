import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { db, send, newUser, newUserWithItem } = useTestApp("@record.example.test");

// TL-1 with two iterations. Iteration 01: one entry and a commit. Iteration 02: the "why".
async function newUserWithHistory() {
  const user = await newUserWithItem();
  const { token, itemUrl, stageIds } = user;
  await send("PATCH", `${itemUrl}/stages/${stageIds[0]}`, token, { status: "done" });
  await send("POST", `${itemUrl}/entries`, token, { kind: "progress", body: "Form is ready" });
  await send("POST", `${itemUrl}/git-refs`, token, {
    kind: "commit",
    repo: "tracklane/web",
    ref: "abc1234",
  });
  await send("POST", `${itemUrl}/iterations`, token, { type: "ui_fixes", why: "Design review" });
  return { ...user, streamUrl: `${itemUrl}/iterations/1/stream` };
}

const actions = (body: { items: { action: string }[] }) => body.items.map((item) => item.action);

describe("GET /items/:number/record (U18–U22)", () => {
  it("returns every iteration, oldest first, with its own stages, refs and entry count", async () => {
    const { token, itemUrl } = await newUserWithHistory();

    const res = await send("GET", `${itemUrl}/record`, token);

    expect(res.statusCode).toBe(200);
    const { item, iterations } = res.json();
    expect(item).toMatchObject({ key: expect.stringMatching(/-1$/), external_id: null });
    expect(iterations).toMatchObject([
      { position: 1, entry_count: 1, closed_at: expect.any(String), summary: null },
      { position: 2, entry_count: 1, closed_at: null, type: "ui_fixes" },
    ]);
    expect(iterations[0].stages.map((s: { name: string }) => s.name)).toEqual([
      "Plan",
      "Build",
      "Review",
    ]);
    expect(iterations[1].stages.map((s: { name: string }) => s.name)).toEqual(["Build", "Review"]);
    expect(iterations[0].git_refs.map((r: { kind: string }) => r.kind)).toEqual([
      "branch",
      "commit",
    ]);
    expect(iterations[1].git_refs.map((r: { kind: string }) => r.kind)).toEqual(["branch"]);
    expect(iterations[0].stages[0]).not.toHaveProperty("iteration_id");
  });

  it("shows the ClickUp link that was typed at create", async () => {
    const { token, itemsUrl } = await newUser();
    await send("POST", itemsUrl, token, { title: "Linked", clickup_task_id: "86abc" });

    const res = await send("GET", `${itemsUrl}/1/record`, token);

    expect(res.json().item).toMatchObject({ external_source: "clickup", external_id: "86abc" });
  });

  it("returns 409 when one ClickUp task is linked twice in a workspace", async () => {
    const { token, itemsUrl } = await newUser();
    await send("POST", itemsUrl, token, { title: "First", clickup_task_id: "86abc" });

    const res = await send("POST", itemsUrl, token, { title: "Second", clickup_task_id: "86abc" });

    expect(res.statusCode).toBe(409);
    expect((await send("GET", itemsUrl, token)).json().items).toHaveLength(1);
  });

  it("returns 404 to a non-member and for a missing item", async () => {
    const { token, itemsUrl, itemUrl } = await newUserWithItem();
    const stranger = await newUser();

    expect((await send("GET", `${itemUrl}/record`, stranger.token)).statusCode).toBe(404);
    expect((await send("GET", `${itemsUrl}/99/record`, token)).statusCode).toBe(404);
  });
});

describe("GET /items/:number/iterations/:position/stream (U19)", () => {
  it("returns entries and events of one iteration, newest first", async () => {
    const { token, streamUrl } = await newUserWithHistory();

    const res = await send("GET", streamUrl, token);

    expect(res.statusCode).toBe(200);
    expect(actions(res.json())).toEqual([
      "git_ref.added",
      "entry.added",
      "stage.updated",
      "work_item.created",
    ]);
    expect(res.json().items[1].entry).toMatchObject({ kind: "progress", body: "Form is ready" });
    expect(res.json().items[0].entry).toBeNull();
    expect(res.json().next_cursor).toBeNull();
  });

  it.each([
    ["log", ["entry.added"]],
    ["git", ["git_ref.added"]],
    ["events", ["stage.updated", "work_item.created"]],
  ])("filters by %s", async (filter, expected) => {
    const { token, streamUrl } = await newUserWithHistory();

    const res = await send("GET", `${streamUrl}?filter=${filter}`, token);

    expect(actions(res.json())).toEqual(expected);
  });

  it("shows the current text of an edited entry", async () => {
    const { token, itemUrl, streamUrl } = await newUserWithHistory();
    const entry = await db
      .selectFrom("log_entries")
      .select("id")
      .where("body", "=", "Form is ready")
      .orderBy("created_at", "desc")
      .executeTakeFirstOrThrow();
    await send("PATCH", `${itemUrl}/entries/${entry.id}`, token, { body: "Form is done" });

    const res = await send("GET", `${streamUrl}?filter=log`, token);

    expect(res.json().items[0].entry).toMatchObject({
      body: "Form is done",
      edited_at: expect.any(String),
    });
  });

  it("pages through without repeats or gaps", async () => {
    const { token, streamUrl } = await newUserWithHistory();

    const first = (await send("GET", `${streamUrl}?limit=3`, token)).json();
    const second = (
      await send("GET", `${streamUrl}?limit=3&before=${first.next_cursor}`, token)
    ).json();

    expect(actions(first)).toEqual(["git_ref.added", "entry.added", "stage.updated"]);
    expect(actions(second)).toEqual(["work_item.created"]);
    expect(second.next_cursor).toBeNull();
  });

  it.each([
    ["filter=everything"],
    ["before=abc"],
    ["before=99999999999999999999"],
    ["limit=0"],
    ["limit=101"],
  ])("returns 400 for %s", async (query) => {
    const { token, itemUrl } = await newUserWithItem();

    const res = await send("GET", `${itemUrl}/iterations/1/stream?${query}`, token);

    expect(res.statusCode).toBe(400);
  });

  it("returns 404 for a missing iteration and to a non-member", async () => {
    const { token, itemUrl } = await newUserWithItem();
    const stranger = await newUser();

    const missing = await send("GET", `${itemUrl}/iterations/9/stream`, token);
    const hidden = await send("GET", `${itemUrl}/iterations/1/stream`, stranger.token);

    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe("ITERATION_NOT_FOUND");
    expect(hidden.statusCode).toBe(404);
  });
});
