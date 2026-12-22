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
