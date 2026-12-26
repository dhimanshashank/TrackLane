import { useEffect, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router";
import type { IterationType } from "../../api/work-items";
import { Icon } from "../../components/Icon";
import { useDelayed } from "../../lib/use-delayed";
import { Banner } from "../auth/Banner";
import { useDocumentTitle } from "../../lib/document-title";
import { useWorkspace } from "../shell/workspace-context";
import { findRows, groupRows, parseFilter, TABS } from "./helpers";
import { FirstItem } from "./FirstItem";
import { ITERATION, ITERATION_TYPES } from "./iterations";
import { ItemRow } from "./ItemRow";
import { PickUp } from "./PickUp";
import { useCounts, useItems } from "./queries";

const EMPTY_TEXT = {
  active: "No active work. Press n to add your first item.",
  blocked: "Nothing is blocked.",
  done: "Nothing is done yet.",
} as const;

// The new item drawer sends the number of the item it made, so its row can show itself.
function freshNumber(state: unknown) {
  if (typeof state !== "object" || state === null || !("fresh" in state)) return undefined;
  return typeof state.fresh === "number" ? state.fresh : undefined;
}

export function ItemListPage() {
  const workspace = useWorkspace();
  const [params, setParams] = useSearchParams();
  const fresh = freshNumber(useLocation().state);
  // The view is in the URL (the sidebar links to it): Back works, and a reload keeps it.
  const filter = parseFilter(params.get("status"));
  const rawType = params.get("type");
  const type = ITERATION_TYPES.find((id) => id === rawType);
  const items = useItems(workspace.id, filter, type);
  const counts = useCounts(workspace.id);
  const now = new Date();
  // No item in any tab: this is a new workspace, not a quiet day.
  const brandNew =
    counts.data !== undefined &&
    counts.data.in_progress + counts.data.blocked + counts.data.done === 0;

  const [find, setFind] = useState("");
  const findRef = useRef<HTMLInputElement>(null);
  // Another view is another list, so it starts without the words of the last one.
  useEffect(() => setFind(""), [filter]);

  // "/" goes to the filter, unless the person is typing somewhere.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
      ) {
        return;
      }
      if (!findRef.current) return;
      event.preventDefault();
      findRef.current.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const clearFilters = () => {
    setFind("");
    const next = new URLSearchParams(params);
    next.delete("type");
    setParams(next, { replace: true });
  };

  const loaded = items.data?.pages.flatMap((page) => page.items) ?? [];
  const rows = findRows(loaded, find);
  // An empty list is either a quiet day or a new workspace. Only the counts can tell, so wait for
  // them rather than show the wrong text first.
  const loading =
    items.isPending || (loaded.length === 0 && filter === "active" && !type && counts.isPending);
  const skeleton = useDelayed(loading);
  const groups = groupRows(rows, filter);
  const title = TABS.find((tab) => tab.id === filter)?.label;
  useDocumentTitle(title);

  return (
    <div className="page">
      <h1>{title}</h1>

      {filter === "active" && !type && !find && (
        <PickUp
          workspaceId={workspace.id}
          keyPrefix={workspace.key_prefix}
          // There is work, so a card is likely to come: keep its place.
          expected={(counts.data?.in_progress ?? 0) > 0}
        />
      )}

      {!(brandNew && !type) && (
        <div className="list-tools" role="search" aria-label="Filter this list">
          <span className="list-find">
            <Icon name="search" />
            <input
              ref={findRef}
              className="input"
              type="text"
              aria-label="Filter by title, key or stage"
              aria-keyshortcuts="/"
              autoComplete="off"
              placeholder="Filter by title, key or stage"
              value={find}
              onChange={(event) => setFind(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                setFind("");
                event.currentTarget.blur();
              }}
            />
            {!find && <kbd aria-hidden="true">/</kbd>}
          </span>
          <select
            className="input select"
            aria-label="Round type"
            value={type ?? ""}
            onChange={(event) => {
              const next = new URLSearchParams(params);
              if (event.target.value) next.set("type", event.target.value);
              else next.delete("type");
              setParams(next, { replace: true });
            }}
          >
            <option value="">Any round type</option>
            {ITERATION_TYPES.map((id: IterationType) => (
              <option key={id} value={id}>
                {ITERATION[id].label}
              </option>
            ))}
          </select>
        </div>
      )}

      {loading ? (
        // Nothing for the first 200 ms: a fast answer needs no skeleton.
        skeleton && (
          <div role="status" aria-label="Loading items">
            {["52%", "38%", "61%", "44%", "56%"].map((width) => (
              <div key={width} className="item-row item-skeleton" aria-hidden="true">
                <span className="sk" />
                <span className="sk" style={{ width: 24 }} />
                <span className="sk" style={{ width }} />
                <span className="sk" />
                <span className="sk" />
                <span className="sk" />
              </div>
            ))}
          </div>
        )
      ) : !items.data ? (
        <>
          <Banner title="Could not load the items">Check your connection and try again.</Banner>
          <p>
            <button type="button" className="btn btn-secondary" onClick={() => items.refetch()}>
              Retry
            </button>
          </p>
        </>
      ) : rows.length === 0 && (type || loaded.length > 0) ? (
        <div className="list-empty">
          {/* The words are matched in the browser, against the pages that are loaded. */}
          <p>
            {items.hasNextPage ? "Nothing loaded so far matches" : "Nothing matches these filters"}
          </p>
          <button type="button" className="btn btn-secondary" onClick={clearFilters}>
            Clear filters
          </button>
        </div>
      ) : rows.length === 0 && filter === "active" && brandNew ? (
        <FirstItem workspace={workspace} />
      ) : rows.length === 0 ? (
        <p className="k2">{EMPTY_TEXT[filter]}</p>
      ) : (
        groups.map((group) => (
          <section key={group.id} aria-labelledby={`group-${group.id}`}>
            <h2 id={`group-${group.id}`} className="group-title">
              {group.name}
              {/* A count of the loaded rows is only right when no page is left. */}
              {!items.hasNextPage && !find.trim() && (
                <span className="tl-mono k3"> {group.rows.length}</span>
              )}
            </h2>
            <ul className="item-list">
              {group.rows.map((row) => (
                <li key={row.id}>
                  <ItemRow
                    row={row}
                    workspaceId={workspace.id}
                    now={now}
                    fresh={row.number === fresh}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      {items.isFetchNextPageError && (
        <p role="alert" className="k2">
          Could not load more items.
        </p>
      )}
      {items.hasNextPage && (
        <p>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={items.isFetchingNextPage}
            data-busy={items.isFetchingNextPage || undefined}
            onClick={() => items.fetchNextPage()}
          >
            {items.isFetchingNextPage ? "Loading" : "Show more"}
          </button>
        </p>
      )}
    </div>
  );
}
