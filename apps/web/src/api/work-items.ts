import { api } from "./client";

export type ItemStatus = "in_progress" | "blocked" | "done";
// What the API accepts in ?status=. "active" means "not done"; it is not a stored status.
export type ListFilter = ItemStatus | "active";
// The three tabs of the list. No tab shows "in_progress" alone.
export type TabFilter = "active" | "blocked" | "done";

// Must match ITERATION_TYPES, STAGE_STATUSES and ENTRY_KINDS in the API.
export type IterationType =
  "initial_integration" | "ui_fixes" | "improvement" | "bug_fix" | "requirement_update";
export type StageStatus = "pending" | "in_progress" | "done" | "blocked";
export type EntryKind = "progress" | "decision" | "blocker" | "context";

// Nullable fields follow the DB: last_entry_at is NOT NULL, completed_at and description are not.
export type WorkItemRow = {
  id: string;
  number: number;
  key: string;
  title: string;
  description: string | null;
  status: ItemStatus;
  completed_at: string | null;
  last_entry_at: string;
  created_at: string;
  updated_at: string;
  current_iteration: { position: number; type: IterationType; closed_at: string | null } | null;
  stage_progress: { done: number; total: number };
  next_stage: { id: string; name: string; status: StageStatus } | null;
  branch: { repo: string; ref: string; url: string | null } | null;
  last_entry: { id: string; kind: EntryKind; excerpt: string; created_at: string } | null;
};

export type ItemsPage = { items: WorkItemRow[]; next_cursor: string | null };
export type Counts = { in_progress: number; blocked: number; done: number };

export function fetchItems(
  workspaceId: string,
  filter: ListFilter,
  cursor: string | undefined,
  signal?: AbortSignal,
  limit = 20,
  type?: IterationType,
) {
  const params = new URLSearchParams({ status: filter, limit: String(limit) });
  if (type) params.set("type", type);
  if (cursor) params.set("cursor", cursor);
  return api<ItemsPage>(`/workspaces/${workspaceId}/items?${params}`, { signal });
}

export async function fetchCounts(workspaceId: string, signal?: AbortSignal) {
  const data = await api<{ counts: Counts }>(`/workspaces/${workspaceId}/items/counts`, { signal });
  return data.counts;
}

// The body of POST /workspaces/:id/items. Optional keys are left out when empty.
export type CreateItemInput = {
  title: string;
  iteration_type: IterationType;
  branch?: { repo: string; ref: string };
  clickup_task_id?: string;
  stages: string[];
};
export type CreatedItem = { id: string; number: number; key: string; title: string };

export async function createItem(workspaceId: string, input: CreateItemInput) {
  const data = await api<{ item: CreatedItem }>(`/workspaces/${workspaceId}/items`, {
    method: "POST",
    body: input,
  });
  return data.item;
}
