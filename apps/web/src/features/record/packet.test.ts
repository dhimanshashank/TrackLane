import { describe, expect, it } from "vitest";
import { makeEvent, makeRecord, makeRound, makeStage } from "../../test/fixtures";
import { buildPacket } from "./packet";

const entry = (id: number, body: string, kind: "progress" | "decision" = "progress") =>
  makeEvent(id, { entry: { id: `e${id}`, kind, body, author_type: "user", edited_at: null } });

describe("buildPacket", () => {
  const round = makeRound(2, {
    type: "bug_fix",
    summary: "Fix the blank page",
    stages: [makeStage(1, { status: "done", name: "Write test" }), makeStage(2, { name: "Fix" })],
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
  });
  const { item } = makeRecord(14, [round], { title: "Export PDF", description: "As PDF" });

  it("names the item, the round, the stages and the Git references", () => {
    const text = buildPacket("DEMO-14", item, round, []);
    expect(text).toContain("# DEMO-14 Export PDF");
    expect(text).toContain("As PDF");
    expect(text).toContain("## Round 2: Bug fix");
    expect(text).toContain("Fix the blank page");
    expect(text).toContain("- [x] Write test (Done)");
    expect(text).toContain("- [ ] Fix (To do)");
    expect(text).toContain("- branch: fix/blank");
    expect(text).toContain("- merge_request: !432 open");
  });

  it("marks a blocked stage", () => {
    const stuck = { ...round, stages: [{ ...round.stages[0]!, status: "blocked" as const }] };
    expect(buildPacket("DEMO-14", item, stuck, [])).toContain("- [!] Write test (Blocked)");
  });

  it("lists the log oldest first, from a stream that is newest first", () => {
    const text = buildPacket("DEMO-14", item, round, [
      entry(3, "Third", "decision"),
      entry(2, "Second"),
      entry(1, "First"),
    ]);
    const first = text.indexOf("First");
    expect(first).toBeGreaterThan(-1);
    expect(first).toBeLessThan(text.indexOf("Second"));
    expect(text.indexOf("Second")).toBeLessThan(text.indexOf("Third"));
    expect(text).toContain("[Decision] Third");
  });

  it("skips events that are not entries", () => {
    const text = buildPacket("DEMO-14", item, round, [
      makeEvent(1, { action: "stage.updated", entry: null }),
    ]);
    expect(text).not.toContain("### Log");
  });

  it("shows a merge request that has no state without the word null", () => {
    const withMr = makeRound(1, {
      git_refs: [
        {
          id: "g",
          kind: "merge_request",
          repo: "acme/app",
          ref: "7",
          title: null,
          url: null,
          mr_state: null,
          created_at: "2026-11-06T11:00:00.000Z",
        },
      ],
    });
    const text = buildPacket("DEMO-1", makeRecord(1).item, withMr, []);
    expect(text).toContain("- merge_request: !7");
    expect(text).not.toMatch(/null|undefined/);
  });

  it("works for a round with nothing in it", () => {
    const bare = makeRound(1);
    const text = buildPacket("DEMO-1", makeRecord(1).item, bare, []);
    expect(text).not.toContain("### Stages");
    expect(text).not.toContain("### Git");
    expect(text).not.toMatch(/undefined|null/);
    expect(text.endsWith("No source code is included.")).toBe(true);
  });
});
