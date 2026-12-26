import type { Round, StreamEvent, StreamFilter } from "../../api/record";
import type { EntryKind, ItemStatus, StageStatus } from "../../api/work-items";

// The route gives a string. Only a whole number that the API can read is an item number.
export function parseItemNumber(raw: string | undefined) {
  if (!raw || !/^[1-9]\d{0,9}$/.test(raw)) return null;
  const number = Number(raw);
  return number <= 2_147_483_647 ? number : null;
}

export const isOpen = (round: Round) => round.closed_at === null;

// The API sends the rounds in order, so the last one is the newest.
export function latestRound(rounds: Round[]) {
  return rounds[rounds.length - 1];
}

export function openRound(rounds: Round[]) {
  return rounds.find(isOpen);
}

// The round in the URL (?round=2). An unknown or broken value shows the newest round.
export function selectRound(rounds: Round[], raw: string | null) {
  const wanted = raw !== null && /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : undefined;
  return rounds.find((round) => round.position === wanted) ?? latestRound(rounds);
}

// To do -> in progress -> done -> to do. A blocked stage restarts as in progress.
const NEXT_STAGE_STATUS = {
  pending: "in_progress",
  in_progress: "done",
  done: "pending",
  blocked: "in_progress",
} as const satisfies Record<StageStatus, StageStatus>;

export const nextStageStatus = (status: StageStatus) => NEXT_STAGE_STATUS[status];

export const STAGE_LABEL = {
  pending: "To do",
  in_progress: "In progress",
  done: "Done",
  blocked: "Blocked",
} as const satisfies Record<StageStatus, string>;

export const STATUS_LABEL = {
  in_progress: "In progress",
  blocked: "Blocked",
  done: "Done",
} as const satisfies Record<ItemStatus, string>;

export const ENTRY_KIND = {
  progress: { label: "Progress", tone: "ui", hint: "What moved forward?" },
  decision: { label: "Decision", tone: "imp", hint: "What did you choose, and why?" },
  blocker: { label: "Blocker", tone: "bug", hint: "What is stopping you?" },
  context: { label: "Context", tone: "init", hint: "What will you have forgotten in three weeks?" },
} as const satisfies Record<EntryKind, { label: string; tone: string; hint: string }>;

export const ENTRY_KINDS = Object.keys(ENTRY_KIND) as EntryKind[];

export function unfinishedStages(round: Round) {
  return round.stages.filter((stage) => stage.status !== "done");
}

// "Next" is what the person can work on: a started stage, then a new one, and a blocked one only
// when nothing else is left. The list says the same (nextStage in list-rows.ts of the API).
export function nextStage(round: Round) {
  const find = (status: StageStatus) => round.stages.find((stage) => stage.status === status);
  return find("in_progress") ?? find("pending") ?? find("blocked");
}

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function roundSpan(round: Round) {
  return `${formatDay(round.started_at)} to ${round.closed_at ? formatDay(round.closed_at) : "now"}`;
}

export function formatOpened(iso: string) {
  return formatDay(iso);
}

// An event payload is JSON that the API wrote. Read it defensively: an unknown shape gives a
// plain sentence, never a crash.
function fields(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

const text = (value: unknown) => (typeof value === "string" ? value : undefined);

const GIT_KIND = { branch: "Branch", commit: "Commit", merge_request: "Merge request" } as const;

function statusWord(value: unknown, labels: Record<string, string>) {
  const key = text(value);
  return key ? (labels[key] ?? key) : "?";
}

// One plain sentence for an event that is not a log entry. stageNames: stage id -> name.
// The stages of a new round are often added one after the other. One line says it all, so the
// entries of a person stay in sight. Events come oldest first.
export function joinStageEvents(events: StreamEvent[]) {
  const lines: StreamEvent[][] = [];
  for (const event of events) {
    const line = lines.at(-1);
    const last = line?.at(-1);
    if (
      last?.action === "stage.added" &&
      event.action === "stage.added" &&
      last.actor_user_id === event.actor_user_id &&
      formatDay(last.created_at) === formatDay(event.created_at)
    ) {
      line!.push(event);
    } else {
      lines.push([event]);
    }
  }
  return lines;
}

export function describeEvents(events: StreamEvent[], stageNames: ReadonlyMap<string, string>) {
  if (events.length === 1) return describeEvent(events[0]!, stageNames);
  const names = events.map((event) => text(fields(fields(event.payload).after).name) ?? "?");
  return `Stages added: ${names.join(", ")}`;
}

export function describeEvent(event: StreamEvent, stageNames: ReadonlyMap<string, string>) {
  const payload = fields(event.payload);
  const before = fields(payload.before);
  const after = fields(payload.after);

  switch (event.action) {
    case "work_item.created":
      return "Work item created";
    case "work_item.updated": {
      if (after.status !== undefined) {
        return `Status: ${statusWord(before.status, STATUS_LABEL)} to ${statusWord(after.status, STATUS_LABEL)}`;
      }
      if (after.title !== undefined) return "Title changed";
      if (after.description !== undefined) return "Description changed";
      return "Work item changed";
    }
    case "iteration.started":
      return typeof after.position === "number"
        ? `Round ${after.position} started`
        : "Round started";
    case "iteration.updated":
      return "Round summary changed";
    case "entry.added":
      return "Entry added";
    case "entry.updated":
      return "Entry edited";
    case "stage.added":
      return `Stage added: ${text(after.name) ?? "?"}`;
    case "stage.updated": {
      const name = stageNames.get(text(payload.stage_id) ?? "") ?? "A stage";
      if (after.status !== undefined) {
        return `${name}: ${statusWord(before.status, STAGE_LABEL)} to ${statusWord(after.status, STAGE_LABEL)}`;
      }
      return text(after.name) ? `Stage renamed to ${text(after.name)}` : `${name} changed`;
    }
    case "git_ref.added": {
      const kind = GIT_KIND[text(after.kind) as keyof typeof GIT_KIND] ?? "Reference";
      const ref = text(after.ref) ?? "?";
      return `${kind} added: ${text(after.kind) === "merge_request" ? `!${ref}` : ref}`;
    }
    case "git_ref.updated":
      return `Merge request: ${statusWord(before.mr_state, {})} to ${statusWord(after.mr_state, {})}`;
    default:
      return event.action;
  }
}

// The filters that the record offers, in this order. The API knows two more ("notes" and "agent").
export const STREAM_FILTER_LABEL = {
  all: "All",
  key: "Decisions & blockers",
  log: "Log",
  git: "Git",
  events: "Events",
} as const satisfies Partial<Record<StreamFilter, string>>;

export type ShownFilter = keyof typeof STREAM_FILTER_LABEL;
export const STREAM_FILTERS = Object.keys(STREAM_FILTER_LABEL) as ShownFilter[];

export function parseStreamFilter(raw: string | null): ShownFilter {
  return STREAM_FILTERS.find((id) => id === raw) ?? "all";
}

// The number next to a filter. null: no number (the filter mixes entries and events).
export function filterCount(round: Round, filter: ShownFilter) {
  const counts = round.entry_counts;
  switch (filter) {
    case "log":
      return round.entry_count;
    case "key":
      return counts.decision + counts.blocker;
    default:
      return null;
  }
}

// About four characters to a token. A guess, and the screen says "about".
export const estimateTokens = (text: string) => Math.max(1, Math.round(text.length / 40) * 10);
