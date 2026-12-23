import type { IterationType } from "../../api/work-items";

// The sample record on the landing page. Every word is made up. It lives in the browser only:
// the page must work when the API is down.

export type StageState = "done" | "in progress" | "blocked" | "not started";
export type SampleStage = { name: string; state: StageState; from?: string };
export type EntryKind = "Progress" | "Decision" | "Blocker" | "Context" | "Claude Code";
// A commit shows its short SHA where an entry shows its kind.
export type SampleRow = { kind: EntryKind | { sha: string }; text: string; when: string };
export type SampleRound = {
  n: number;
  type: IterationType;
  text: string;
  mr: string;
  open: boolean;
  branch: string;
  stages: SampleStage[];
  log: SampleRow[];
};

const VERIFY = "Verify on staging";
const GUARD = "The guard belongs in ReportService, not the controller.";
const EMPTY_REPORT = "QA reports a 0-byte file when a report has no rows.";

const done = (name: string): SampleStage => ({ name, state: "done" });

export const ROUNDS: [SampleRound, SampleRound, SampleRound, SampleRound] = [
  {
    n: 1,
    type: "initial_integration",
    text: "PDF export endpoint, rendered on the server and queued",
    mr: "!412",
    open: false,
    branch: "feat/CU-86c1-pdf-export",
    stages: [
      done("Puppeteer render worker"),
      done("POST /reports/:id/export"),
      done("Download button"),
    ],
    log: [
      {
        kind: "Decision",
        text: "Render on the server with Puppeteer, so scheduled exports produce the same file as the button.",
        when: "2 Nov",
      },
      { kind: { sha: "3e9a1f0" }, text: "add pdf export endpoint and render queue", when: "3 Nov" },
      { kind: { sha: "b71c2d4" }, text: "download button on report header", when: "5 Nov" },
    ],
  },
  {
    n: 2,
    type: "ui_fixes",
    text: "Page breaks inside tables, header row on every page",
    mr: "!418",
    open: false,
    branch: "fix/CU-86c1-table-breaks",
    stages: [done("Reproduce split rows"), done("Repeat the table header")],
    log: [
      {
        kind: "Context",
        text: "QA screenshot shows rows cut in half at page ends.",
        when: "6 Nov",
      },
      { kind: { sha: "91fe7a3" }, text: "repeat thead on each page", when: "7 Nov" },
    ],
  },
  {
    n: 3,
    type: "improvement",
    text: "Stream the PDF instead of buffering it",
    mr: "!425",
    open: false,
    branch: "perf/CU-86c1-stream-pdf",
    stages: [
      done("Measure memory"),
      done("Pipe the stream"),
      { name: VERIFY, state: "not started" },
    ],
    log: [
      {
        kind: "Decision",
        text: "Kept the queue but piped the stream straight to the response. Peak memory went from 38 MB to 6 MB.",
        when: "11 Nov",
      },
      { kind: { sha: "5aa20c9" }, text: "pipe puppeteer stream to response", when: "11 Nov" },
    ],
  },
  {
    n: 4,
    type: "bug_fix",
    text: "Blank 0-byte PDF when a report has no rows",
    mr: "!431",
    open: true,
    branch: "fix/CU-86c1-empty-dataset",
    stages: [
      done("Reproduce it"),
      done("Guard in ReportService"),
      { name: "Regression test", state: "in progress" },
      { name: VERIFY, state: "blocked", from: "R3" },
    ],
    log: [
      { kind: "Context", text: EMPTY_REPORT, when: "14 Nov" },
      {
        kind: "Decision",
        text: `${GUARD} Scheduled exports hit the same bug.`,
        when: "14 Nov",
      },
      { kind: { sha: "a41c9e2" }, text: "guard empty dataset in ReportService", when: "14 Nov" },
      {
        kind: "Progress",
        text: "Reviewed the template change. Asked QA for a seeded empty report.",
        when: "Today",
      },
    ],
  },
];

// ---- The walkthrough -------------------------------------------------------------------------

export const LENGTH = 16;
export const CHAPTER = 4;

export type Scene = {
  // drawn: 0 to 1, how much of the open round has been drawn.
  rounds: (SampleRound & { drawn?: number })[];
  rows: SampleRow[];
  stages: SampleStage[];
  // The line at the bottom: what is being written, and by whom.
  line: { kind?: EntryKind; text: string; tone: "placeholder" | "typed" | "code" };
  ended: boolean;
};

const ROWS: { at: number; row: SampleRow }[] = [
  { at: 2.8, row: { kind: "Context", text: EMPTY_REPORT, when: "14 Nov" } },
  { at: 7, row: { kind: "Decision", text: GUARD, when: "14 Nov" } },
  {
    at: 10,
    row: {
      kind: "Claude Code",
      text: "Wrote export.empty.spec.ts. Passing locally.",
      when: "17 Nov",
    },
  },
  {
    at: 11.2,
    row: { kind: "Claude Code", text: "Blocked: staging has no empty report.", when: "17 Nov" },
  },
  {
    at: 13.2,
    row: {
      kind: "Progress",
      text: "Seeded one. The PDF is a single page, as it should be.",
      when: "17 Nov",
    },
  },
];

// shown: when the stage appears. blocked is optional: only one stage gets blocked.
const STAGES: {
  name: string;
  from?: string;
  shown: number;
  started: number;
  blocked?: number;
  finished: number;
}[] = [
  { name: "Reproduce it", shown: 1.8, started: 2.8, finished: 4.2 },
  { name: "Guard in ReportService", shown: 2, started: 4.2, finished: 7.8 },
  { name: "Regression test", shown: 2.2, started: 8.3, finished: 10 },
  { name: VERIFY, from: "R3", shown: 2.4, started: 12.2, blocked: 11.2, finished: 13.8 },
];

function stageAt(stage: (typeof STAGES)[number], t: number): StageState {
  if (t >= stage.finished) return "done";
  if (stage.blocked !== undefined && t >= stage.blocked) return "blocked";
  if (t >= stage.started) return "in progress";
  return "not started";
}

function lineAt(t: number): Scene["line"] {
  const waiting = { kind: "Progress", text: "What moved forward?", tone: "placeholder" } as const;
  const call = (text: string) => ({ kind: "Claude Code", text, tone: "code" }) as const;
  if (t < 4.3) return waiting;
  if (t < 7) {
    const typed = Math.max(1, Math.round(((t - 4.3) / 2.3) * GUARD.length));
    return { kind: "Decision", text: GUARD.slice(0, typed), tone: "typed" };
  }
  if (t < 8.3) return waiting;
  if (t < 9.4) return call("get_work_item_context TL-14");
  if (t < 10.6) return call("log_entry progress");
  if (t < 12) return call("log_entry blocker");
  if (t < 14.8) return waiting;
  return { text: "Round 4 is closed. It stays readable as it is.", tone: "placeholder" };
}

// The whole walkthrough is a function of one number, the time in seconds. So dragging the line
// works in both directions, and no step can be left over from a later moment.
export function sceneAt(t: number): Scene {
  const ended = t >= 14.8;
  const [r1, r2, r3, r4] = ROUNDS;
  const rounds: Scene["rounds"] = [r1, r2, r3];
  if (t > 0.5) {
    rounds.push({
      ...r4,
      open: !ended,
      drawn: ended ? undefined : Math.min(1, (t - 0.5) / 1.1),
    });
  }
  return {
    rounds,
    rows: ROWS.filter((entry) => t >= entry.at).map((entry) => entry.row),
    stages: STAGES.filter((stage) => t >= stage.shown).map((stage) => ({
      name: stage.name,
      from: stage.from,
      state: stageAt(stage, t),
    })),
    line: lineAt(t),
    ended,
  };
}

export const chapterAt = (t: number) => Math.min(LENGTH / CHAPTER - 1, Math.floor(t / CHAPTER));

export const clock = (t: number) => `0:${String(Math.floor(t)).padStart(2, "0")}`;
