import { useState } from "react";
import type { EntryKind } from "../../api/work-items";
import { SkeletonLines } from "../../components/Skeleton";
import { useDelayed } from "../../lib/use-delayed";
import type { Round, StreamEvent } from "../../api/record";
import { Banner } from "../auth/Banner";
import { useSession } from "../auth/session";
import { formatWhen } from "../items/helpers";
import { EntryEditor } from "./EntryEditor";
import { writeErrorText } from "./errors";
import {
  describeEvent,
  ENTRY_KIND,
  filterCount,
  STREAM_FILTER_LABEL,
  STREAM_FILTERS,
  type ShownFilter,
} from "./helpers";
import { useEditEntry, useStream } from "./queries";

const ASKS: [EntryKind, string][] = [
  ["progress", "What moved forward?"],
  ["decision", "What did you choose, and why?"],
  ["blocker", "What is stopping you?"],
  ["context", "What will you have forgotten in three weeks?"],
];

const EMPTY_TEXT: Record<ShownFilter, string> = {
  all: "Nothing recorded in this round yet.",
  log: "No log entries in this round yet.",
  key: "No decisions or blockers in this round.",
  git: "No Git events in this round.",
  events: "No other events in this round.",
};

// Only for the two names that a person can mix up.
const FILTER_TIP: Partial<Record<ShownFilter, string>> = {
  log: "What you wrote: progress, decisions, blockers and context",
  events: "What TrackLane noted by itself: stages, status and rounds",
};

type Props = {
  workspaceId: string;
  number: number;
  round: Round;
  filter: ShownFilter;
  onFilter: (filter: ShownFilter) => void;
  stageNames: ReadonlyMap<string, string>;
  // An open round with nothing in it asks the four questions. Picking one fills the composer.
  onAsk: (kind: EntryKind) => void;
  canWrite: boolean;
};

type EditProps = {
  canEdit: boolean;
  editing: boolean;
  pending: boolean;
  error: string | undefined;
  onStart: () => void;
  onCancel: () => void;
  onSave: (body: string) => void;
  onChange: () => void;
};

function FeedItem({
  event,
  stageNames,
  now,
  edit,
}: {
  event: StreamEvent;
  stageNames: ReadonlyMap<string, string>;
  now: Date;
  edit: EditProps;
}) {
  const when = (
    <time
      className="tl-mono k3"
      dateTime={event.created_at}
      data-tip={new Date(event.created_at).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      })}
    >
      {formatWhen(event.created_at, now)}
    </time>
  );

  if (event.action === "entry.added" && event.entry) {
    const kind = ENTRY_KIND[event.entry.kind];
    return (
      <li className="feed-entry">
        <span className={`feed-kind tone-${kind.tone}`}>{kind.label}</span>
        <div className="feed-body">
          {edit.editing ? (
            <EntryEditor
              initial={event.entry.body}
              pending={edit.pending}
              error={edit.error}
              onSave={edit.onSave}
              onCancel={edit.onCancel}
              onChange={edit.onChange}
            />
          ) : (
            <>
              <p>{event.entry.body}</p>
              <p className="feed-meta k3">
                {event.entry.author_type !== "user" && <span>{event.entry.author_type}</span>}
                {event.entry.edited_at && <span>edited</span>}
                {when}
                {edit.canEdit && (
                  <button
                    type="button"
                    className="link-button"
                    aria-label={`Edit this ${ENTRY_KIND[event.entry.kind].label.toLowerCase()} entry`}
                    onClick={edit.onStart}
                  >
                    Edit
                  </button>
                )}
              </p>
            </>
          )}
        </div>
      </li>
    );
  }

  return (
    <li className="feed-event k2">
      <span>{describeEvent(event, stageNames)}</span>
      {when}
    </li>
  );
}

// The record of one round, oldest first like a conversation. The API sends the newest first, and
// "Show earlier" asks for the page before the oldest one that is loaded.
export function Feed({
  workspaceId,
  number,
  round,
  filter,
  onFilter,
  stageNames,
  onAsk,
  canWrite,
}: Props) {
  const stream = useStream(workspaceId, number, round.position, filter);
  const session = useSession();
  const editEntry = useEditEntry(workspaceId, number);
  const [editingId, setEditingId] = useState<string | null>(null);
  const now = new Date();
  const skeleton = useDelayed(stream.isPending);
  const asking = round.entry_count === 0 && filter === "all" && canWrite;

  const events = (stream.data?.pages.flatMap((page) => page.items) ?? []).reverse();

  return (
    <section aria-label="Record" className="feed-section">
      <div className="feed-filters" role="group" aria-label="Filter the record">
        {STREAM_FILTERS.map((id) => {
          const count = filterCount(round, id);
          return (
            <button
              key={id}
              type="button"
              className="feed-filter"
              aria-pressed={id === filter}
              data-tip={FILTER_TIP[id]}
              onClick={() => onFilter(id)}
            >
              {STREAM_FILTER_LABEL[id]}
              {count !== null && <span className="tl-mono k3 feed-count">{count}</span>}
            </button>
          );
        })}
      </div>

      {stream.isPending ? (
        // Nothing for the first 200 ms: a fast answer needs no skeleton.
        skeleton && (
          <div role="status" aria-label="Loading the record">
            <SkeletonLines widths={["84%", "67%", "76%", "58%"]} />
          </div>
        )
      ) : !stream.data ? (
        <>
          <Banner title="Could not load the record">Check your connection and try again.</Banner>
          <p>
            <button type="button" className="btn btn-secondary" onClick={() => stream.refetch()}>
              Retry
            </button>
          </p>
        </>
      ) : (
        <>
          {stream.hasNextPage && (
            <p>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={stream.isFetchingNextPage}
                data-busy={stream.isFetchingNextPage || undefined}
                onClick={() => stream.fetchNextPage()}
              >
                {stream.isFetchingNextPage ? "Loading" : "Show earlier"}
              </button>
            </p>
          )}
          {stream.isFetchNextPageError && (
            <p role="alert" className="k2">
              Could not load earlier events.
            </p>
          )}
          {events.length === 0 ? (
            !asking && <p className="k2">{EMPTY_TEXT[filter]}</p>
          ) : (
            <ol className="feed" aria-label="Round record">
              {events.map((event) => {
                const entryId = event.entry?.id;
                const editing = entryId !== undefined && entryId === editingId;
                return (
                  <FeedItem
                    key={event.id}
                    event={event}
                    stageNames={stageNames}
                    now={now}
                    edit={{
                      // The author of an entry is the actor of its entry.added event. The API
                      // checks this too (403 NOT_ENTRY_AUTHOR); the button only hides what fails.
                      canEdit:
                        event.actor_type === "user" &&
                        event.actor_user_id !== null &&
                        event.actor_user_id === session.data?.id,
                      editing,
                      pending: editEntry.isPending,
                      error:
                        editing && editEntry.isError ? writeErrorText(editEntry.error) : undefined,
                      onStart: () => {
                        editEntry.reset();
                        setEditingId(entryId ?? null);
                      },
                      onCancel: () => setEditingId(null),
                      onChange: () => editEntry.isError && editEntry.reset(),
                      onSave: (body) =>
                        entryId &&
                        editEntry.mutate(
                          { entryId, body },
                          { onSuccess: () => setEditingId(null) },
                        ),
                    }}
                  />
                );
              })}
            </ol>
          )}
          {/* Written nothing yet: an event such as "Work item created" is not an entry. */}
          {asking && (
            <div className="asks">
              <p className="k2">Nothing is written in this round yet. Answer any of these.</p>
              <ul>
                {ASKS.map(([kind, question], index) => (
                  <li key={kind}>
                    <button type="button" className="ask" onClick={() => onAsk(kind)}>
                      <span className="tl-mono k3">{index + 1}</span>
                      <span className={`feed-kind tone-${ENTRY_KIND[kind].tone}`}>
                        {ENTRY_KIND[kind].label}
                      </span>
                      <span className="k2">{question}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
