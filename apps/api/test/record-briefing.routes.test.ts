import { describe, expect, it } from "vitest";
import { sql } from "@tracklane/db";
import { useTestApp } from "./helpers";

const { db, send, newUser, newUserWithItem } = useTestApp("@briefing.example.test");

type Entry = { kind: string; body: string };

async function addEntries(user: { token: string; itemUrl: string }, entries: Entry[]) {
  for (const entry of entries) await send("POST", `${user.itemUrl}/entries`, user.token, entry);
}

// The API only writes entries for people, so an agent entry is written straight into the tables.
async function addAgentEntry(
  user: { itemId: string; iterationId: string; workspaceId: string },
  kind: string,
  body: string,
) {
  const author = await db
    .selectFrom("workspaces")
    .select("created_by as author_user_id")
    .where("id", "=", user.workspaceId)
    .executeTakeFirstOrThrow();
  const entry = await db
    .insertInto("log_entries")
    .values({
      workspace_id: user.workspaceId,
      work_item_id: user.itemId,
      iteration_id: user.iterationId,
      kind,
      body,
      author_type: "agent",
      author_user_id: author.author_user_id,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("events")
    .values({
      workspace_id: user.workspaceId,
      work_item_id: user.itemId,
      iteration_id: user.iterationId,
      actor_type: "agent",
      actor_user_id: author.author_user_id,
      action: "entry.added",
      payload: JSON.stringify({ entry_id: entry.id }),
    })
    .execute();
}

const record = async (user: { token: string; itemUrl: string }) =>
  (await send("GET", `${user.itemUrl}/record`, user.token)).json();

describe("record: entry counts and the briefing", () => {
  it("counts entries by kind, per iteration", async () => {
    const user = await newUserWithItem();
    await addEntries(user, [
      { kind: "progress", body: "a" },
      { kind: "progress", body: "b" },
      { kind: "decision", body: "c" },
      { kind: "blocker", body: "d" },
    ]);
    await send("POST", `${user.itemUrl}/iterations`, user.token, { type: "bug_fix", why: "Again" });
    await addEntries(user, [{ kind: "context", body: "e" }]);

    const { iterations } = await record(user);

    expect(iterations[0]).toMatchObject({
      entry_count: 4,
      entry_counts: { progress: 2, decision: 1, blocker: 1, context: 0, agent: 0 },
    });
    // The "why" of round 2 is a context entry too.
    expect(iterations[1]).toMatchObject({
      entry_count: 2,
      entry_counts: { progress: 0, decision: 0, blocker: 0, context: 2, agent: 0 },
    });
  });

  it("counts agent entries on their own, as well as under their kind", async () => {
    const user = await newUserWithItem();
    await addEntries(user, [{ kind: "decision", body: "mine" }]);
    await addAgentEntry(user, "blocker", "agent found a blocker");

    const [round] = (await record(user)).iterations;

    expect(round.entry_counts).toMatchObject({ decision: 1, blocker: 1, agent: 1 });
    expect(round.entry_count).toBe(2);
  });

  it("returns null for the latest decision and blocker when there are none", async () => {
    const user = await newUserWithItem();
    await addEntries(user, [{ kind: "progress", body: "only progress" }]);

    const [round] = (await record(user)).iterations;

    expect(round.latest_decision).toBeNull();
    expect(round.latest_blocker).toBeNull();
  });

  it("returns the newest decision and the newest blocker of each iteration", async () => {
    const user = await newUserWithItem();
    await addEntries(user, [
      { kind: "decision", body: "old decision" },
      { kind: "decision", body: "new decision" },
      { kind: "blocker", body: "the blocker" },
    ]);
    await send("POST", `${user.itemUrl}/iterations`, user.token, { type: "bug_fix", why: "Again" });
    await addEntries(user, [{ kind: "decision", body: "round two decision" }]);

    const { iterations } = await record(user);

    expect(iterations[0].latest_decision).toMatchObject({
      excerpt: "new decision",
      author_type: "user",
    });
    expect(iterations[0].latest_blocker).toMatchObject({ excerpt: "the blocker" });
    expect(iterations[1].latest_decision.excerpt).toBe("round two decision");
    expect(iterations[1].latest_blocker).toBeNull();
  });

  it("follows an edit that changes the kind, and shortens a long body", async () => {
    const user = await newUserWithItem();
    await addEntries(user, [{ kind: "progress", body: "x".repeat(900) }]);
    const entryId = (
      await db
        .selectFrom("log_entries")
        .select("id")
        .where("work_item_id", "=", user.itemId)
        .executeTakeFirstOrThrow()
    ).id;

    await send("PATCH", `${user.itemUrl}/entries/${entryId}`, user.token, { kind: "decision" });
    const [round] = (await record(user)).iterations;

    expect(round.latest_decision.excerpt).toHaveLength(300);
    expect(round.entry_counts).toMatchObject({ progress: 0, decision: 1 });
  });
});

describe("record: stage lineage", () => {
  it("names the round a stage was carried from", async () => {
    const user = await newUserWithItem();
    await send("PATCH", `${user.itemUrl}/stages/${user.stageIds[0]}`, user.token, {
      status: "done",
    });
    await send("POST", `${user.itemUrl}/iterations`, user.token, { type: "bug_fix", why: "Two" });
    await send("POST", `${user.itemUrl}/iterations`, user.token, { type: "bug_fix", why: "Three" });

    const { iterations } = await record(user);
    const names = (round: { stages: { name: string; carried_from_round: number | null }[] }) =>
      round.stages.map((s) => [s.name, s.carried_from_round]);

    expect(names(iterations[0])).toEqual([
      ["Plan", null],
      ["Build", null],
      ["Review", null],
    ]);
    // "Plan" was done, so only Build and Review move on. Round 3 copies from round 2, not round 1.
    expect(names(iterations[1])).toEqual([
      ["Build", 1],
      ["Review", 1],
    ]);
    expect(names(iterations[2])).toEqual([
      ["Build", 2],
      ["Review", 2],
    ]);
  });

  it("gives null to a stage that was added in the round", async () => {
    const user = await newUserWithItem();
    await send("POST", `${user.itemUrl}/stages`, user.token, { name: "Extra" });

    const [round] = (await record(user)).iterations;

    expect(round.stages.at(-1)).toMatchObject({ name: "Extra", carried_from_round: null });
  });
});

describe("stream filters key, notes and agent", () => {
  async function setup() {
    const user = await newUserWithItem();
    await addEntries(user, [
      { kind: "progress", body: "p" },
      { kind: "decision", body: "d" },
      { kind: "blocker", body: "b" },
      { kind: "context", body: "c" },
    ]);
    await send("POST", `${user.itemUrl}/git-refs`, user.token, {
      kind: "commit",
      repo: "a/b",
      ref: "abc1234",
    });
    await addAgentEntry(user, "progress", "agent progress");
    return { ...user, url: `${user.itemUrl}/iterations/1/stream` };
  }
  const bodies = (res: { json: () => { items: { entry: { body: string } | null }[] } }) =>
    res.json().items.map((i) => i.entry?.body ?? null);

  it("key returns decisions and blockers only", async () => {
    const { token, url } = await setup();
    expect(bodies(await send("GET", `${url}?filter=key`, token))).toEqual(["b", "d"]);
  });

  it("notes returns progress and context, agent entries included", async () => {
    const { token, url } = await setup();
    expect(bodies(await send("GET", `${url}?filter=notes`, token))).toEqual([
      "agent progress",
      "c",
      "p",
    ]);
  });

  it("agent returns what coding agents wrote", async () => {
    const { token, url } = await setup();
    expect(bodies(await send("GET", `${url}?filter=agent`, token))).toEqual(["agent progress"]);
  });

  it("log still returns every entry, and git no entry", async () => {
    const { token, url } = await setup();
    expect(bodies(await send("GET", `${url}?filter=log`, token))).toHaveLength(5);
    const git = (await send("GET", `${url}?filter=git`, token)).json().items;
    expect(git.every((i: { entry: unknown }) => i.entry === null)).toBe(true);
  });

  it("rejects an unknown filter", async () => {
    const { token, url } = await setup();
    expect((await send("GET", `${url}?filter=nope`, token)).statusCode).toBe(400);
  });
});

describe("PATCH /items/:number/iterations/:position (round summary)", () => {
  it("sets and clears the summary of the open round and records the change", async () => {
    const user = await newUserWithItem();
    const url = `${user.itemUrl}/iterations/1`;

    const set = await send("PATCH", url, user.token, {
      summary: "  Export works for one report  ",
    });
    expect(set.statusCode).toBe(200);
    expect(set.json().iteration).toMatchObject({
      position: 1,
      summary: "Export works for one report",
    });
    expect((await record(user)).iterations[0].summary).toBe("Export works for one report");

    const cleared = await send("PATCH", url, user.token, { summary: null });
    expect(cleared.json().iteration.summary).toBeNull();

    const events = await db
      .selectFrom("events")
      .select(["action", "payload"])
      .where("work_item_id", "=", user.itemId)
      .where("action", "=", "iteration.updated")
      .orderBy("id")
      .execute();
    expect(events).toHaveLength(2);
    expect(events[1]!.payload).toEqual({
      before: { summary: "Export works for one report" },
      after: { summary: null },
    });
  });

  it("writes no event when nothing changes", async () => {
    const user = await newUserWithItem();
    await send("PATCH", `${user.itemUrl}/iterations/1`, user.token, { summary: "Same" });
    await send("PATCH", `${user.itemUrl}/iterations/1`, user.token, { summary: "Same" });

    const count = await db
      .selectFrom("events")
      .select(sql<number>`count(*)::int`.as("n"))
      .where("work_item_id", "=", user.itemId)
      .where("action", "=", "iteration.updated")
      .executeTakeFirstOrThrow();
    expect(count.n).toBe(1);
  });

  it("refuses a closed round with 409", async () => {
    const user = await newUserWithItem();
    await send("POST", `${user.itemUrl}/iterations`, user.token, { type: "bug_fix", why: "Two" });

    const res = await send("PATCH", `${user.itemUrl}/iterations/1`, user.token, {
      summary: "Late",
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe("ITERATION_CLOSED");
  });

  it.each([[{ summary: "" }], [{ summary: "x".repeat(301) }], [{}], [{ summary: 5 }]])(
    "rejects %j",
    async (body) => {
      const user = await newUserWithItem();
      expect(
        (await send("PATCH", `${user.itemUrl}/iterations/1`, user.token, body)).statusCode,
      ).toBe(400);
    },
  );

  it("accepts exactly 300 characters", async () => {
    const user = await newUserWithItem();
    const res = await send("PATCH", `${user.itemUrl}/iterations/1`, user.token, {
      summary: "x".repeat(300),
    });
    expect(res.statusCode).toBe(200);
  });

  it("answers 404 for a missing round, a missing item and a non-member", async () => {
    const user = await newUserWithItem();
    const stranger = await newUser();

    expect(
      (await send("PATCH", `${user.itemUrl}/iterations/9`, user.token, { summary: "x" }))
        .statusCode,
    ).toBe(404);
    expect(
      (await send("PATCH", `${user.itemsUrl}/99/iterations/1`, user.token, { summary: "x" }))
        .statusCode,
    ).toBe(404);
    expect(
      (await send("PATCH", `${user.itemUrl}/iterations/1`, stranger.token, { summary: "x" }))
        .statusCode,
    ).toBe(404);
  });
});
