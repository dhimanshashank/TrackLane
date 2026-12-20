import { describe, expect, it } from "vitest";
import { createDb, sql } from "@tracklane/db";
import * as itemRepo from "../src/modules/work-items/work-items.repository";
import { useTestApp } from "./helpers";

const { db, send, newUser, newUserWithItem, laterEvents } = useTestApp("@iterations.example.test");

const NEXT = { type: "bug_fix", why: "QA found a bug" };

const iterationsOf = (itemId: string) =>
  db
    .selectFrom("iterations")
    .select(["id", "position", "type", "closed_at"])
    .where("work_item_id", "=", itemId)
    .orderBy("position")
    .execute();

describe("POST /items/:number/iterations (U25)", () => {
  it("closes the open iteration and opens the next one", async () => {
    const { token, itemUrl, itemId, iterationId } = await newUserWithItem();

    const res = await send("POST", `${itemUrl}/iterations`, token, NEXT);

    expect(res.statusCode).toBe(201);
    const next = res.json().iteration;
    expect(next).toMatchObject({ position: 2, type: "bug_fix", closed_at: null });
    expect(await iterationsOf(itemId)).toMatchObject([
      { id: iterationId, closed_at: expect.any(Date) },
      { id: next.id, closed_at: null },
    ]);
  });

  it("copies unfinished stages and leaves the old ones unchanged", async () => {
    const { token, itemUrl, iterationId, stageIds } = await newUserWithItem();
    await send("PATCH", `${itemUrl}/stages/${stageIds[0]}`, token, { status: "done" });
    await send("PATCH", `${itemUrl}/stages/${stageIds[2]}`, token, { status: "blocked" });

    const res = await send("POST", `${itemUrl}/iterations`, token, NEXT);

    const next = res.json().iteration;
    expect(next.stages).toMatchObject([
      { position: 1, name: "Build", status: "pending" },
      { position: 2, name: "Review", status: "blocked" },
    ]);
    const copies = await db
      .selectFrom("stages")
      .select("carried_from_stage_id")
      .where("iteration_id", "=", next.id)
      .orderBy("position")
      .execute();
    expect(copies.map((row) => row.carried_from_stage_id)).toEqual([stageIds[1], stageIds[2]]);
    const old = await db
      .selectFrom("stages")
      .select("id")
      .where("iteration_id", "=", iterationId)
      .execute();
    expect(old).toHaveLength(3);
  });

  it("copies no stages when carry_over is false", async () => {
    const { token, itemUrl } = await newUserWithItem();

    const res = await send("POST", `${itemUrl}/iterations`, token, { ...NEXT, carry_over: false });

    expect(res.json().iteration.stages).toEqual([]);
  });

  it("keeps the branch, or replaces it with the new one", async () => {
    const { token, itemUrl } = await newUserWithItem();

    const kept = await send("POST", `${itemUrl}/iterations`, token, NEXT);
    const changed = await send("POST", `${itemUrl}/iterations`, token, {
      ...NEXT,
      branch: { repo: "tracklane/web", ref: "fix/login" },
    });

    expect(kept.json().iteration.git_refs).toMatchObject([{ kind: "branch", ref: "feat/login" }]);
    expect(changed.json().iteration.git_refs).toMatchObject([{ ref: "fix/login" }]);
    expect(changed.json().iteration.git_refs).toHaveLength(1);
  });

  it("saves the why as the first entry and writes both events", async () => {
    const { token, itemUrl, itemId } = await newUserWithItem();

    const res = await send("POST", `${itemUrl}/iterations`, token, NEXT);

    const next = res.json().iteration;
    expect(next.entries).toMatchObject([{ kind: "context", body: NEXT.why }]);
    const events = await laterEvents(itemId);
    expect(events.map((event) => [event.action, event.iteration_id])).toEqual([
      ["iteration.started", next.id],
      ["entry.added", next.id],
    ]);
  });

  it("puts a done item back in progress", async () => {
    const { token, itemUrl, itemId } = await newUserWithItem();
    await send("PATCH", itemUrl, token, { status: "done" });

    const res = await send("POST", `${itemUrl}/iterations`, token, NEXT);

    expect(res.statusCode).toBe(201);
    const item = (await send("GET", itemUrl, token)).json().item;
    expect(item).toMatchObject({ status: "in_progress", completed_at: null });
    expect((await iterationsOf(itemId)).filter((row) => !row.closed_at)).toHaveLength(1);
  });

  it("leaves nothing behind when a late step fails", async () => {
    const { token, itemUrl, itemId, iterationId } = await newUserWithItem();

    // A NUL character passes Zod but Postgres refuses it, at the entry insert.
    const res = await send("POST", `${itemUrl}/iterations`, token, { ...NEXT, why: "a\u0000b" });

    expect(res.statusCode).toBe(400);
    expect(await iterationsOf(itemId)).toMatchObject([{ id: iterationId, closed_at: null }]);
    expect(await laterEvents(itemId)).toEqual([]);
  });

  it("gives parallel starts different positions", async () => {
    const { token, itemUrl, itemId } = await newUserWithItem();

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => send("POST", `${itemUrl}/iterations`, token, NEXT)),
    );

    expect(responses.map((res) => res.statusCode)).toEqual([201, 201, 201, 201, 201]);
    const rows = await iterationsOf(itemId);
    expect(rows.map((row) => row.position)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(rows.filter((row) => !row.closed_at)).toHaveLength(1);
  });

  // now() is the transaction start, so an older transaction can close a newer iteration.
  it("closes an iteration that started after the closing transaction", async () => {
    const { token, itemUrl, itemId } = await newUserWithItem();
    const other = createDb(process.env.DATABASE_URL!);

    await other.transaction().execute(async (trx) => {
      await sql`select now()`.execute(trx);
      await new Promise((resolve) => setTimeout(resolve, 30));
      await send("POST", `${itemUrl}/iterations`, token, NEXT);
      await itemRepo.closeOpenIteration(trx, itemId);
    });
    await other.destroy();

    expect((await iterationsOf(itemId)).every((row) => row.closed_at)).toBe(true);
  });

  it.each([
    ["no why", { type: "bug_fix" }],
    ["a blank why", { type: "bug_fix", why: "  " }],
    ["an unknown type", { type: "other", why: "x" }],
  ])("returns 400 for %s", async (_name, payload) => {
    const { token, itemUrl, itemId } = await newUserWithItem();

    const res = await send("POST", `${itemUrl}/iterations`, token, payload);

    expect(res.statusCode).toBe(400);
    expect(await iterationsOf(itemId)).toHaveLength(1);
  });

  it("returns 404 to a non-member", async () => {
    const { itemUrl, itemId } = await newUserWithItem();
    const stranger = await newUser();

    const res = await send("POST", `${itemUrl}/iterations`, stranger.token, NEXT);

    expect(res.statusCode).toBe(404);
    expect(await iterationsOf(itemId)).toHaveLength(1);
  });
});
