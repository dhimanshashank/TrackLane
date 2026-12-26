import type { IterationType } from "../../api/work-items";

export const REPO_URL = "https://github.com/dhimanshashank/TrackLane";
// The name in the footer links here.
export const MAKER_URL = "https://shashankdhiman.in";

export const SECTIONS = [
  { id: "rounds", name: "Rounds" },
  { id: "walk", name: "Walkthrough" },
  { id: "agents", name: "Agents" },
  { id: "data", name: "Your data" },
] as const;

export const WHY_IT_CAME_BACK: { type: IterationType; text: string }[] = [
  { type: "initial_integration", text: "The first time it ships." },
  { type: "ui_fixes", text: "A row is cut in half on page two." },
  { type: "improvement", text: "It works, but it uses 38 MB." },
  { type: "bug_fix", text: "QA gets a 0-byte file." },
  { type: "requirement_update", text: "Product now wants landscape." },
];

export const CHAPTERS = [
  {
    name: "The bug comes in",
    text: "Rounds 1 to 3 stay closed. Round 4 opens with its own branch, and the unfinished stage comes with it.",
  },
  {
    name: "You write down why",
    text: "One line, marked as a decision. It is the first thing you see next time.",
  },
  {
    name: "The agent picks it up",
    text: "It reads the round before it starts, then logs what it did and what stopped it. Planned for v0.5.",
  },
  {
    name: "It ships, and the round closes",
    text: "If it comes back again, that is round 5.",
  },
];

// Each of these is a public claim about the code. The names are the real ones: see
// packages/db/migrations/0002_work_records.ts. Change both together.
export const PROOF = [
  {
    name: "One open round, always",
    text: "If two requests race to open a round, Postgres lets one of them through.",
    code: "create unique index\n  iterations_one_open_per_item\non iterations (work_item_id)\nwhere closed_at is null",
  },
  {
    name: "Workspaces stay apart",
    text: "The workspace is part of every key, so a round cannot point at someone else’s item.",
    code: "foreign key\n  (work_item_id, workspace_id)\nreferences work_items\n  (id, workspace_id)",
  },
  {
    name: "Every change leaves a line",
    text: "Edits write the old and new values in the same transaction. The app only ever adds to this table.",
    code: "insert into events\n  (action, payload)\nvalues ('work_item.updated',\n  '{\"before\": …, \"after\": …}')",
  },
  {
    name: "References, not code",
    text: "TrackLane stores branch names, commit ids and merge request numbers. It never asks for source code or diffs.",
    code: "insert into git_refs\n  (kind, repo, ref)\nvalues ('commit',\n  'reports-api', 'a41c9e2')",
  },
];

// The first entry is the current release. Update it at each release.
export const ROADMAP: { version: string; what: string; when?: string }[] = [
  {
    version: "v0.1",
    what: "Items, rounds, stages and the log",
    when: "First release, January 2027",
  },
  { version: "v0.2", what: "Audit timeline and search" },
  { version: "v0.3", what: "ClickUp and GitLab" },
  { version: "v0.4", what: "Live updates" },
  { version: "v0.5", what: "Agents over MCP" },
  { version: "v1.0", what: "AI summaries" },
];
