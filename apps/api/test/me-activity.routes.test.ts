import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { app, db, send, newUser, newUserWithItem } = useTestApp("@meactivity.example.test");

const activity = async (token: string) => (await send("GET", "/me/activity", token)).json();

describe("GET /me/activity", () => {
  it("needs a session", async () => {
    expect((await app.inject({ method: "GET", url: "/me/activity" })).statusCode).toBe(401);
  });

  it("is empty for a new user", async () => {
    const { token } = await newUser();

    expect(await activity(token)).toEqual({
      totals: {
        entries: 0,
        by_kind: { progress: 0, decision: 0, blocker: 0, context: 0 },
        since: null,
      },
      open_items: [],
      recent: [],
    });
  });

  it("counts what the user wrote, by kind, across workspaces", async () => {
    const user = await newUserWithItem();
    await send("POST", `${user.itemUrl}/entries`, user.token, { kind: "progress", body: "a" });
    await send("POST", `${user.itemUrl}/entries`, user.token, { kind: "decision", body: "b" });
    const other = (
      await send("POST", "/workspaces", user.token, { name: "Other", key_prefix: "OT" })
    ).json().workspace;
    await send("POST", `/workspaces/${other.id}/items`, user.token, { title: "In other" });
    await send("POST", `/workspaces/${other.id}/items/1/entries`, user.token, {
      kind: "progress",
      body: "c",
    });

    const { totals } = await activity(user.token);

    expect(totals.entries).toBe(3);
    expect(totals.by_kind).toEqual({ progress: 2, decision: 1, blocker: 0, context: 0 });
    expect(totals.since).toEqual(expect.any(String));
  });

  it("does not count entries of another user or of an agent", async () => {
    const mine = await newUserWithItem();
    const theirs = await newUserWithItem();
    await send("POST", `${theirs.itemUrl}/entries`, theirs.token, {
      kind: "progress",
      body: "theirs",
    });
    await db
      .insertInto("log_entries")
      .values({
        workspace_id: mine.workspaceId,
        work_item_id: mine.itemId,
        iteration_id: mine.iterationId,
        kind: "progress",
        body: "agent",
        author_type: "agent",
        author_user_id: (
          await db
            .selectFrom("workspaces")
            .select("created_by")
            .where("id", "=", mine.workspaceId)
            .executeTakeFirstOrThrow()
        ).created_by,
      })
      .execute();

    expect((await activity(mine.token)).totals.entries).toBe(0);
  });

  it("does not count what a teammate wrote in the same workspace", async () => {
    const mine = await newUserWithItem();
    const mate = await newUser();
    // Members are not part of v0.1 yet, so the second user joins by a direct insert.
    const mateId = (await send("GET", "/auth/me", mate.token)).json().user.id as string;
    await db
      .insertInto("workspace_members")
      .values({ workspace_id: mine.workspaceId, user_id: mateId, role: "member" })
      .execute();
    await send("POST", `${mine.itemUrl}/entries`, mate.token, {
      kind: "progress",
      body: "by mate",
    });
    await send("POST", `${mine.itemUrl}/entries`, mine.token, { kind: "progress", body: "by me" });

    const { totals, recent } = await activity(mine.token);

    expect(totals.entries).toBe(1);
    expect(recent.map((e: { excerpt: string }) => e.excerpt)).toEqual(["by me"]);
  });

  it("lists recent entries newest first, with the item key and round", async () => {
    const user = await newUserWithItem();
    for (const body of ["first", "second", "third"]) {
      await send("POST", `${user.itemUrl}/entries`, user.token, { kind: "progress", body });
    }
    await send("POST", `${user.itemUrl}/iterations`, user.token, { type: "bug_fix", why: "Two" });

    const { recent } = await activity(user.token);

    expect(recent.map((e: { excerpt: string }) => e.excerpt)).toEqual([
      "Two",
      "third",
      "second",
      "first",
    ]);
    expect(recent[0]).toMatchObject({ key: "TL-1", title: "Item", round: 2, kind: "context" });
    expect(recent[1].round).toBe(1);
  });

  it("caps recent entries at 8 and shortens the text", async () => {
    const user = await newUserWithItem();
    for (let i = 0; i < 10; i++) {
      await send("POST", `${user.itemUrl}/entries`, user.token, {
        kind: "progress",
        body: "x".repeat(500),
      });
    }

    const { recent } = await activity(user.token);

    expect(recent).toHaveLength(8);
    expect(recent[0].excerpt).toHaveLength(200);
  });

  it("lists open items the user wrote in, newest write first, with row details", async () => {
    const user = await newUserWithItem();
    await send("POST", user.itemsUrl, user.token, { title: "Second", stages: ["A", "B"] });
    await send("POST", `${user.itemUrl}/entries`, user.token, { kind: "progress", body: "on one" });
    await send("POST", `${user.itemsUrl}/2/entries`, user.token, {
      kind: "blocker",
      body: "on two",
    });

    const { open_items } = await activity(user.token);

    expect(open_items.map((i: { key: string }) => i.key)).toEqual(["TL-2", "TL-1"]);
    expect(open_items[0]).toMatchObject({
      title: "Second",
      workspace_id: user.workspaceId,
      current_iteration: { position: 1 },
      stage_progress: { done: 0, total: 2 },
      next_stage: { name: "A" },
      last_entry: { kind: "blocker" },
    });
  });

  it("leaves out done items, and items whose rounds are all closed", async () => {
    const user = await newUserWithItem();
    await send("POST", user.itemsUrl, user.token, { title: "Finished" });
    await send("POST", `${user.itemsUrl}/2/entries`, user.token, { kind: "progress", body: "x" });
    await send("PATCH", `${user.itemsUrl}/2`, user.token, { status: "done" });
    // Item 1: wrote in round 1, then round 2 opened. Round 1 is closed, round 2 has only the "why".
    await send("POST", `${user.itemUrl}/entries`, user.token, {
      kind: "progress",
      body: "old round",
    });
    await send("POST", `${user.itemUrl}/iterations`, user.token, { type: "bug_fix", why: "Two" });

    const { open_items } = await activity(user.token);

    // The "why" is an entry the user wrote in the open round, so item 1 stays; item 2 does not.
    expect(open_items.map((i: { key: string }) => i.key)).toEqual(["TL-1"]);
  });

  it("leaves out an item that was set back to in progress after its round closed", async () => {
    const user = await newUserWithItem();
    await send("POST", `${user.itemUrl}/entries`, user.token, { kind: "progress", body: "x" });
    await send("PATCH", user.itemUrl, user.token, { status: "done" });
    await send("PATCH", user.itemUrl, user.token, { status: "in_progress" });

    // Leaving done does not reopen the round, so there is nothing open to pick up.
    expect((await activity(user.token)).open_items).toEqual([]);
  });

  it("returns at most 3 open items", async () => {
    const user = await newUser();
    for (let n = 1; n <= 4; n++) {
      await send("POST", user.itemsUrl, user.token, { title: `Item ${n}` });
      await send("POST", `${user.itemsUrl}/${n}/entries`, user.token, {
        kind: "progress",
        body: "x",
      });
    }

    const { open_items } = await activity(user.token);

    expect(open_items.map((i: { key: string }) => i.key)).toEqual(["TL-4", "TL-3", "TL-2"]);
  });
});
