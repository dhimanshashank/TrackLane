import { useState } from "react";
import type { StreamEvent, StreamFilter } from "../../api/record";
import { Banner } from "../auth/Banner";
import { useSession } from "../auth/session";
import { formatWhen } from "../items/helpers";
import { EntryEditor } from "./EntryEditor";
import { writeErrorText } from "./errors";
import { describeEvent, ENTRY_KIND } from "./helpers";
import { useEditEntry, useStream } from "./queries";

const FILTERS: { id: StreamFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "log", label: "Log" },
  { id: "git", label: "Git" },
  { id: "events", label: "Events" },
];

const EMPTY_TEXT: Record<StreamFilter, string> = {
  all: "Nothing recorded in this round yet.",
  log: "No log entries in this round yet.",
  git: "No Git events in this round.",
  events: "No other events in this round.",
};

type Props = {
  workspaceId: string;
  number: number;
  position: number;
  stageNames: ReadonlyMap<string, string>;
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
    <time className="tl-mono k3" dateTime={event.created_at}>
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
export function Feed({ workspaceId, number, position, stageNames }: Props) {
  const [filter, setFilter] = useState<StreamFilter>("all");
  const stream = useStream(workspaceId, number, position, filter);
  const session = useSession();
  const editEntry = useEditEntry(workspaceId, number);
  const [editingId, setEditingId] = useState<string | null>(null);
  const now = new Date();

  const events = (stream.data?.pages.flatMap((page) => page.items) ?? []).reverse();

  return (
    <section aria-label="Record" className="feed-section">
      <div className="feed-filters" role="group" aria-label="Filter the record">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="feed-filter"
            aria-pressed={item.id === filter}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {stream.isPending ? (
        <div role="status" aria-label="Loading the record">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="feed-skeleton" />
          ))}
        </div>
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
            <p className="k2">{EMPTY_TEXT[filter]}</p>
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
        </>
      )}
    </section>
  );
}
