import type { ItemRecord, RecordItem, Round, RoundStage, StreamEvent } from "../api/record";
import type { Counts, ItemsPage, WorkItemRow } from "../api/work-items";
import { json, type Handler } from "./mock-fetch";

export const EMPTY_PAGE: ItemsPage = { items: [], next_cursor: null };
export const NO_COUNTS: Counts = { in_progress: 0, blocked: 0, done: 0 };

// A row with every field set. A test changes only what it checks.
export function makeRow(number: number, overrides: Partial<WorkItemRow> = {}): WorkItemRow {
  return {
    id: `item-${number}`,
    number,
    key: `DEMO-${number}`,
    title: `Item ${number}`,
    description: null,
    status: "in_progress",
    completed_at: null,
    last_entry_at: "2026-11-16T10:00:00.000Z",
    created_at: "2026-11-01T10:00:00.000Z",
    updated_at: "2026-11-16T10:00:00.000Z",
    current_iteration: { position: 1, type: "initial_integration", closed_at: null },
    stage_progress: { done: 1, total: 3 },
    next_stage: { id: `stage-${number}`, name: "Write tests", status: "pending" },
    branch: null,
    last_entry: null,
    ...overrides,
  };
}

// The path that fetchItems asks for. A mock uses it as its key.
export function itemsPath(workspaceId: string, status: string, cursor?: string) {
  const cursorPart = cursor ? `&cursor=${cursor}` : "";
  return `GET /workspaces/${workspaceId}/items?status=${status}&limit=20${cursorPart}`;
}

// The two calls that the shell makes for any workspace, with an empty answer.
export function shellMocks(workspaceId = "w1"): Record<string, Handler> {
  return {
    [itemsPath(workspaceId, "active")]: () => json(200, EMPTY_PAGE),
    [`GET /workspaces/${workspaceId}/items/counts`]: () => json(200, { counts: NO_COUNTS }),
  };
}

// ---- the item screen ----

export function makeStage(n: number, overrides: Partial<RoundStage> = {}): RoundStage {
  return {
    id: `stage-${n}`,
    position: n,
    name: `Stage ${n}`,
    status: "pending",
    completed_at: null,
    carried_from_round: null,
    ...overrides,
  };
}

export function makeRound(position: number, overrides: Partial<Round> = {}): Round {
  return {
    id: `round-${position}`,
    position,
    type: "initial_integration",
    summary: null,
    started_at: "2026-11-02T10:00:00.000Z",
    closed_at: null,
    entry_count: 0,
    entry_counts: { progress: 0, decision: 0, blocker: 0, context: 0, agent: 0 },
    latest_decision: null,
    latest_blocker: null,
    stages: [],
    git_refs: [],
    ...overrides,
  };
}

export function makeRecord(
  number: number,
  rounds: Round[] = [makeRound(1)],
  item: Partial<RecordItem> = {},
): ItemRecord {
  return {
    item: {
      id: `item-${number}`,
      number,
      key: `DEMO-${number}`,
      title: `Item ${number}`,
      description: null,
      status: "in_progress",
      completed_at: null,
      last_entry_at: "2026-11-16T10:00:00.000Z",
      created_at: "2026-11-02T10:00:00.000Z",
      updated_at: "2026-11-16T10:00:00.000Z",
      external_source: null,
      external_id: null,
      ...item,
    },
    iterations: rounds,
  };
}

export function makeEvent(id: number, overrides: Partial<StreamEvent> = {}): StreamEvent {
  return {
    id: String(id),
    action: "entry.added",
    actor_type: "user",
    actor_user_id: "user-1",
    payload: {},
    created_at: "2026-11-16T09:00:00.000Z",
    entry: {
      id: `entry-${id}`,
      kind: "progress",
      body: `Entry ${id}`,
      author_type: "user",
      edited_at: null,
    },
    ...overrides,
  };
}

export const recordPath = (ws: string, number: number) =>
  `GET /workspaces/${ws}/items/${number}/record`;

export function streamPath(
  ws: string,
  number: number,
  position: number,
  filter = "all",
  before?: string,
) {
  const beforePart = before ? `&before=${before}` : "";
  return `GET /workspaces/${ws}/items/${number}/iterations/${position}/stream?filter=${filter}&limit=30${beforePart}`;
}
