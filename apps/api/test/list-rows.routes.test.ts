import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { send, newUser, newUserWithItem } = useTestApp("@listrows.example.test");

interface Row {
  number: number;
  status: string;
  current_iteration: { position: number; type: string; closed_at: string | null };
  stage_progress: { done: number; total: number };
  next_stage: { name: string; status: string } | null;
  branch: { ref: string } | null;
  last_entry: { kind: string; excerpt: string } | null;
}

const listRows = async (url: string, token: string) =>
  (await send("GET", url, token)).json().items as Row[];

describe("GET /items row details (U10, U13)", () => {
  it("shows iteration, stage progress, next stage, branch and last entry", async () => {
    const { token, itemsUrl, itemUrl, stageIds } = await newUserWithItem();
    await send("PATCH", `${itemUrl}/stages/${stageIds[0]}`, token, { status: "done" });
    // Newer than the branch, but a row shows the branch.
    await send("POST", `${itemUrl}/git-refs`, token, {
      kind: "commit",
      repo: "tracklane/web",
      ref: "abc1234",
    });
    await send("POST", `${itemUrl}/entries`, token, { kind: "progress", body: "First" });
    await send("POST", `${itemUrl}/entries`, token, { kind: "decision", body: "a".repeat(500) });

    const [row] = await listRows(itemsUrl, token);

    expect(row).toMatchObject({
      current_iteration: { position: 1, type: "initial_integration", closed_at: null },
      stage_progress: { done: 1, total: 3 },
      next_stage: { name: "Build", status: "pending" },
      branch: { ref: "feat/login" },
      last_entry: { kind: "decision", excerpt: "a".repeat(200) },
    });
  });

  it("takes a started stage as next, then a new one, and a blocked one last", async () => {
    const { token, itemsUrl, itemUrl, stageIds } = await newUserWithItem();
    const set = (index: number, status: string) =>
      send("PATCH", `${itemUrl}/stages/${stageIds[index]}`, token, { status });
    const next = async () => (await listRows(itemsUrl, token))[0]!.next_stage?.status;

    await set(0, "blocked");
    expect(await next()).toBe("pending");
    await set(2, "in_progress");
    expect(await next()).toBe("in_progress");
    await set(1, "done");
    await set(2, "done");
    expect(await next()).toBe("blocked");
  });

  it("uses the latest iteration only", async () => {
    const { token, itemsUrl, itemUrl } = await newUserWithItem();
    await send("POST", `${itemUrl}/iterations`, token, {
      type: "bug_fix",
      why: "QA",
      carry_over: false,
      branch: { repo: "tracklane/web", ref: "fix/login" },
    });

    const [row] = await listRows(itemsUrl, token);

    expect(row).toMatchObject({
      current_iteration: { position: 2, type: "bug_fix" },
      stage_progress: { done: 0, total: 0 },
      next_stage: null,
      branch: { ref: "fix/login" },
    });
  });

  it("gives each row its own details", async () => {
    const { token, itemsUrl, itemUrl } = await newUserWithItem();
    await send("POST", `${itemUrl}/entries`, token, { kind: "progress", body: "On TL-1" });
    await send("POST", itemsUrl, token, { title: "Empty", stages: ["Only"] });

    const rows = await listRows(itemsUrl, token);
    const byNumber = new Map(rows.map((row) => [row.number, row]));

    expect(byNumber.get(1)).toMatchObject({ stage_progress: { total: 3 } });
    expect(byNumber.get(1)!.last_entry).toMatchObject({ excerpt: "On TL-1" });
    expect(byNumber.get(2)).toMatchObject({
      stage_progress: { total: 1 },
      next_stage: { name: "Only" },
      branch: null,
      last_entry: null,
    });
  });
});

async function newUserWithThreeStatuses() {
  const user = await newUser();
  for (const title of ["One", "Two", "Three", "Four"]) {
    await send("POST", user.itemsUrl, user.token, { title });
  }
  await send("PATCH", `${user.itemsUrl}/2`, user.token, { status: "blocked" });
  await send("PATCH", `${user.itemsUrl}/3`, user.token, { status: "done" });
  return user;
}

describe("GET /items?status=active and /items/counts (U11, U14)", () => {
  it("returns in-progress and blocked items as active", async () => {
    const { token, itemsUrl } = await newUserWithThreeStatuses();

    const rows = await listRows(`${itemsUrl}?status=active`, token);

    expect(rows.map((row) => row.number).sort()).toEqual([1, 2, 4]);
  });

  it("counts items by status, with zero for none", async () => {
    const { token, itemsUrl } = await newUserWithThreeStatuses();
    const fresh = await newUser();

    expect((await send("GET", `${itemsUrl}/counts`, token)).json()).toEqual({
      counts: { in_progress: 2, blocked: 1, done: 1 },
    });
    expect((await send("GET", `${fresh.itemsUrl}/counts`, fresh.token)).json()).toEqual({
      counts: { in_progress: 0, blocked: 0, done: 0 },
    });
  });

  it("hides counts from a non-member", async () => {
    const { itemsUrl } = await newUser();
    const stranger = await newUser();

    expect((await send("GET", `${itemsUrl}/counts`, stranger.token)).statusCode).toBe(404);
  });
});
