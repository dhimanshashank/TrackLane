import { api } from "./client";
import type { EntryKind, ItemStatus, IterationType, StageStatus } from "./work-items";

// The shapes of GET /workspaces/:id/items/:number/record and its stream.
export type MrState = "open" | "merged" | "closed";
export type GitRefKind = "branch" | "commit" | "merge_request";

export type RoundStage = {
  id: string;
  position: number;
  name: string;
  status: StageStatus;
  completed_at: string | null;
  // The round this stage was carried over from. null for a stage made in its own round.
  carried_from_round: number | null;
};

export type GitRef = {
  id: string;
  kind: GitRefKind;
  repo: string;
  ref: string;
  title: string | null;
  url: string | null;
  mr_state: MrState | null;
  created_at: string;
};

// The newest decision or blocker of a round, for the briefing strip.
export type KeyEntry = {
  id: string;
  author_type: string;
  created_at: string;
  excerpt: string;
};

export type EntryCounts = Record<EntryKind, number> & { agent: number };

// A "round" in the screens is an "iteration" in the API.
export type Round = {
  id: string;
  position: number;
  type: IterationType;
  summary: string | null;
  started_at: string;
  closed_at: string | null;
  entry_count: number;
  entry_counts: EntryCounts;
  latest_decision: KeyEntry | null;
  latest_blocker: KeyEntry | null;
  stages: RoundStage[];
  git_refs: GitRef[];
};

export type RecordItem = {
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
  external_source: string | null;
  external_id: string | null;
};

export type ItemRecord = { item: RecordItem; iterations: Round[] };

export type StreamFilter = "all" | "log" | "key" | "notes" | "agent" | "git" | "events";

export type StreamEntry = {
  id: string;
  kind: EntryKind;
  body: string;
  author_type: string;
  edited_at: string | null;
};

export type StreamEvent = {
  // A bigint in the database, so a string here.
  id: string;
  action: string;
  actor_type: string;
  actor_user_id: string | null;
  payload: unknown;
  created_at: string;
  entry: StreamEntry | null;
};

export type StreamPage = { items: StreamEvent[]; next_cursor: string | null };

const itemPath = (workspaceId: string, number: number) =>
  `/workspaces/${workspaceId}/items/${number}`;

export function fetchRecord(workspaceId: string, number: number, signal?: AbortSignal) {
  return api<ItemRecord>(`${itemPath(workspaceId, number)}/record`, { signal });
}

export const STREAM_PAGE_SIZE = 30;

export function fetchStream(
  workspaceId: string,
  number: number,
  position: number,
  filter: StreamFilter,
  before: string | undefined,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({ filter, limit: String(STREAM_PAGE_SIZE) });
  if (before) params.set("before", before);
  return api<StreamPage>(
    `${itemPath(workspaceId, number)}/iterations/${position}/stream?${params}`,
    { signal },
  );
}

export type ItemPatch = {
  title?: string;
  description?: string | null;
  status?: ItemStatus;
};

export function patchItem(workspaceId: string, number: number, patch: ItemPatch) {
  return api<unknown>(itemPath(workspaceId, number), { method: "PATCH", body: patch });
}

export function patchStage(
  workspaceId: string,
  number: number,
  stageId: string,
  patch: { name?: string; status?: StageStatus },
) {
  return api<unknown>(`${itemPath(workspaceId, number)}/stages/${stageId}`, {
    method: "PATCH",
    body: patch,
  });
}

export function postStage(workspaceId: string, number: number, name: string) {
  return api<unknown>(`${itemPath(workspaceId, number)}/stages`, {
    method: "POST",
    body: { name },
  });
}

export type NewEntry = { kind: EntryKind; body: string; blocked_stage_id?: string };

export function postEntry(workspaceId: string, number: number, entry: NewEntry) {
  return api<unknown>(`${itemPath(workspaceId, number)}/entries`, { method: "POST", body: entry });
}

export type NewRound = { type: IterationType; why: string; carry_over: boolean };

export async function postRound(workspaceId: string, number: number, round: NewRound) {
  const data = await api<{ iteration: { position: number } }>(
    `${itemPath(workspaceId, number)}/iterations`,
    { method: "POST", body: round },
  );
  return data.iteration;
}

export function patchEntry(
  workspaceId: string,
  number: number,
  entryId: string,
  patch: { body?: string; kind?: EntryKind },
) {
  return api<unknown>(`${itemPath(workspaceId, number)}/entries/${entryId}`, {
    method: "PATCH",
    body: patch,
  });
}

export function patchRoundSummary(
  workspaceId: string,
  number: number,
  position: number,
  summary: string | null,
) {
  return api<unknown>(`${itemPath(workspaceId, number)}/iterations/${position}`, {
    method: "PATCH",
    body: { summary },
  });
}

// A reference only: a commit SHA or a merge request number. Never the code itself.
export type NewGitRef =
  | { kind: "commit"; repo: string; ref: string; title?: string }
  | { kind: "merge_request"; repo: string; ref: string; title?: string };

export function postGitRef(workspaceId: string, number: number, gitRef: NewGitRef) {
  return api<unknown>(`${itemPath(workspaceId, number)}/git-refs`, {
    method: "POST",
    body: gitRef,
  });
}
