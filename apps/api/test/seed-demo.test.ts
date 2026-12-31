import { beforeAll, describe, expect, it } from "vitest";
import { seedDemo } from "../src/demo/seed-demo";
import { workday } from "../src/demo/timeline";
import { useTestApp } from "./helpers";

const DOMAIN = "@seed.example.test";
const { db, app, send } = useTestApp(DOMAIN);
const account = { email: `demo${DOMAIN}`, password: "demo-password-123" };

async function signIn() {
  const res = await app.inject({ method: "POST", url: "/auth/login", payload: account });
  return res.cookies[0]!.value;
}

const workspaces = async (token: string) =>
  (await send("GET", "/workspaces", token)).json().workspaces as { id: string; name: string }[];

describe("demo data", () => {
  let token: string;
  let base: string;

  beforeAll(async () => {
    // Twice: a second run must replace the data, not add to it or fail.
    await seedDemo(db, account);
    await seedDemo(db, account);
    token = await signIn();
    base = `/workspaces/${(await workspaces(token))[0]!.id}`;
  }, 30_000);

  it("makes one workspace for the demo account", async () => {
    expect(await workspaces(token)).toMatchObject([{ name: "Demo Studio", key_prefix: "DEMO" }]);
  });

  it("has items in every status", async () => {
    const res = await send("GET", `${base}/items/counts`, token);

    expect(res.json()).toEqual({ counts: { in_progress: 4, blocked: 1, done: 1 } });
  });

  it("puts the item to pick up at the top of the list", async () => {
    const res = await send("GET", `${base}/items?status=active`, token);

    expect(res.json().items[0]).toMatchObject({
      title: "Export reports as PDF",
      stage_progress: { done: 2, total: 4 },
      next_stage: { name: "Regression test", status: "in_progress" },
      branch: { ref: "fix/pdf-empty-report" },
      last_entry: { kind: "progress" },
    });
  });

  it("shows a second iteration with its own branch", async () => {
    const res = await send("GET", `${base}/items?limit=100`, token);
    const rows = res.json().items as { title: string }[];

    expect(rows.find((row) => row.title.startsWith("Filters"))).toMatchObject({
      current_iteration: { position: 2, type: "ui_fixes" },
      branch: { ref: "fix/filter-overlap" },
    });
  });

  it("has one item with four rounds, and a stage that came from round 3", async () => {
    const { iterations } = (await send("GET", `${base}/items/1/record`, token)).json();

    expect(iterations.map((round: { type: string }) => round.type)).toEqual([
      "initial_integration",
      "ui_fixes",
      "improvement",
      "bug_fix",
    ]);
    expect(
      iterations.map((round: { closed_at: string | null }) => round.closed_at === null),
    ).toEqual([false, false, false, true]);
    expect(iterations[3].stages.map((stage: { name: string }) => stage.name)).toEqual([
      "Reproduce it",
      "Guard in ReportService",
      "Regression test",
      "Verify on staging",
    ]);
    expect(iterations[3].stages[3]).toMatchObject({
      name: "Verify on staging",
      status: "blocked",
      carried_from_round: 3,
    });
    const refs = iterations[3].git_refs as { kind: string; mr_state: string | null }[];
    expect(refs.filter((ref) => ref.kind === "commit")).toHaveLength(2);
    expect(refs.filter((ref) => ref.kind === "merge_request")).toMatchObject([
      { mr_state: "open" },
    ]);
  });

  it("spreads the work over four weeks, in order, and never into the future", async () => {
    const { workspace_id } = await db
      .selectFrom("work_items")
      .select("workspace_id")
      .where("workspace_id", "=", base.split("/")[2]!)
      .limit(1)
      .executeTakeFirstOrThrow();
    const events = await db
      .selectFrom("events")
      .select("created_at")
      .where("workspace_id", "=", workspace_id)
      .orderBy("id")
      .execute();
    const times = events.map((event) => event.created_at.getTime());

    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(
      new Set(events.map((event) => event.created_at.toISOString().slice(0, 10))).size,
    ).toBeGreaterThan(12);
    expect(Date.now() - times[0]!).toBeGreaterThan(25 * 86_400_000);
    expect(times.at(-1)!).toBeLessThan(Date.now());

    const rounds = await db
      .selectFrom("iterations")
      .select(["position", "started_at", "closed_at"])
      .where("workspace_id", "=", workspace_id)
      .where("closed_at", "is not", null)
      .execute();
    expect(rounds.length).toBeGreaterThan(3);
    for (const round of rounds) {
      expect(round.closed_at!.getTime() - round.started_at.getTime()).toBeGreaterThan(3_600_000);
    }
  });

  // A sandbox is deleted by the age of its user, so the seed must not move that time.
  it("keeps the real age of the account", async () => {
    const user = await db
      .selectFrom("users")
      .select("created_at")
      .where("email", "=", account.email)
      .executeTakeFirstOrThrow();
    expect(Date.now() - user.created_at.getTime()).toBeLessThan(600_000);
  });
});

describe("workday", () => {
  it("counts back over the weekend", () => {
    // 28 December 2026 is a Monday.
    const monday = new Date("2026-12-28T15:00:00Z");
    expect(workday(monday, 1, "10:30").toISOString()).toBe("2026-12-25T10:30:00.000Z");
    expect(workday(monday, 6, "10:30").toISOString()).toBe("2026-12-18T10:30:00.000Z");
  });
});
