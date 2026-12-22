import { describe, expect, it } from "vitest";
import { makeEvent, makeRound, makeStage } from "../../test/fixtures";
import {
  describeEvent,
  nextStage,
  nextStageStatus,
  openRound,
  parseItemNumber,
  selectRound,
} from "./helpers";

describe("parseItemNumber", () => {
  it("accepts a whole number", () => {
    expect(parseItemNumber("14")).toBe(14);
  });

  it.each(["", "0", "-1", "1.5", "abc", "014", "1e3", " 4", "2147483648", "99999999999"])(
    "rejects %j",
    (raw) => {
      expect(parseItemNumber(raw)).toBeNull();
    },
  );

  it("rejects a missing value", () => {
    expect(parseItemNumber(undefined)).toBeNull();
  });
});

describe("selectRound", () => {
  const rounds = [makeRound(1, { closed_at: "2026-11-05T10:00:00.000Z" }), makeRound(2)];

  it("shows the newest round without ?round", () => {
    expect(selectRound(rounds, null)?.position).toBe(2);
  });

  it("shows the round that the address names", () => {
    expect(selectRound(rounds, "1")?.position).toBe(1);
  });

  it.each(["9", "0", "x", "1.0", "-2", ""])("falls back to the newest round for %j", (raw) => {
    expect(selectRound(rounds, raw)?.position).toBe(2);
  });
});

describe("openRound", () => {
  it("is the round without a closing time", () => {
    const rounds = [makeRound(1, { closed_at: "2026-11-05T10:00:00.000Z" }), makeRound(2)];
    expect(openRound(rounds)?.position).toBe(2);
  });

  it("is undefined when every round is closed", () => {
    expect(openRound([makeRound(1, { closed_at: "2026-11-05T10:00:00.000Z" })])).toBeUndefined();
  });
});

describe("stages", () => {
  it("goes to do, in progress, done, to do", () => {
    expect(nextStageStatus("pending")).toBe("in_progress");
    expect(nextStageStatus("in_progress")).toBe("done");
    expect(nextStageStatus("done")).toBe("pending");
  });

  it("restarts a blocked stage as in progress", () => {
    expect(nextStageStatus("blocked")).toBe("in_progress");
  });

  it("takes the first stage that is not done as the next one", () => {
    const round = makeRound(1, {
      stages: [makeStage(1, { status: "done" }), makeStage(2, { status: "blocked" }), makeStage(3)],
    });
    expect(nextStage(round)?.id).toBe("stage-2");
  });

  it("has no next stage when all are done", () => {
    const round = makeRound(1, { stages: [makeStage(1, { status: "done" })] });
    expect(nextStage(round)).toBeUndefined();
  });
});

describe("describeEvent", () => {
  const names = new Map([["stage-1", "Write tests"]]);
  const event = (action: string, payload: unknown) =>
    describeEvent(makeEvent(1, { action, payload, entry: null }), names);

  it("names a stage change with the stage name", () => {
    expect(
      event("stage.updated", {
        stage_id: "stage-1",
        before: { status: "pending" },
        after: { status: "done" },
      }),
    ).toBe("Write tests: To do to Done");
  });

  it("names an item status change", () => {
    expect(
      event("work_item.updated", { before: { status: "in_progress" }, after: { status: "done" } }),
    ).toBe("Status: In progress to Done");
  });

  it("shows a merge request with !", () => {
    expect(event("git_ref.added", { after: { kind: "merge_request", ref: "432" } })).toBe(
      "Merge request added: !432",
    );
  });

  it("shows the number of a new round", () => {
    expect(event("iteration.started", { after: { position: 3 } })).toBe("Round 3 started");
  });

  it.each([null, undefined, "text", 5, [], {}])("does not crash on the payload %j", (payload) => {
    expect(() => event("stage.updated", payload)).not.toThrow();
    expect(() => event("work_item.updated", payload)).not.toThrow();
    expect(() => event("git_ref.added", payload)).not.toThrow();
    expect(() => event("iteration.started", payload)).not.toThrow();
  });

  it("falls back to the action name for an unknown action", () => {
    expect(event("something.new", {})).toBe("something.new");
  });
});
