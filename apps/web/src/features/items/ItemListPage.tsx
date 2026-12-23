import { Link, useLocation, useSearchParams } from "react-router";
import type { IterationType } from "../../api/work-items";
import { useDelayed } from "../../lib/use-delayed";
import { Banner } from "../auth/Banner";
import { useDocumentTitle } from "../../lib/document-title";
import { useWorkspace } from "../shell/workspace-context";
import { groupRows, parseFilter, TABS, tabCount, tabPath } from "./helpers";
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

// The round type stays when the tab changes: it is a filter of the list, not of one tab.
function withType(path: string, type: string | undefined) {
  return type ? `${path}${path.includes("?") ? "&" : "?"}type=${type}` : path;
}

// The new item drawer sends the number of the item it made, so its row can show itself.
function freshNumber(state: unknown) {
  if (typeof state !== "object" || state === null || !("fresh" in state)) return undefined;
  return typeof state.fresh === "number" ? state.fresh : undefined;
}

export function ItemListPage() {
  const workspace = useWorkspace();
  const [params, setParams] = useSearchParams();
  const fresh = freshNumber(useLocation().state);
  // The tab is in the URL: Back works, a link can be shared, a reload keeps the tab.
  const filter = parseFilter(params.get("status"));
  const rawType = params.get("type");
  const type = ITERATION_TYPES.find((id) => id === rawType);
  const items = useItems(workspace.id, filter, type);
  const counts = useCounts(workspace.id);
  const now = new Date();
  const skeleton = useDelayed(items.isPending);
  // No item in any tab: this is a new workspace, not a quiet day.
  const brandNew =
    counts.data !== undefined &&
    counts.data.in_progress + counts.data.blocked + counts.data.done === 0;

  const clearType = () => {
    const next = new URLSearchParams(params);
    next.delete("type");
    setParams(next, { replace: true });
  };

  const rows = items.data?.pages.flatMap((page) => page.items) ?? [];
  const groups = groupRows(rows, filter);
  const title = TABS.find((tab) => tab.id === filter)?.label;
  useDocumentTitle(title);

  return (
    <div className="page">
      <h1>{title}</h1>

      <nav className="tabs" aria-label="Filter">
        {TABS.map((tab) => (
          <Link
            key={tab.id}
            to={withType(tabPath(workspace.id, tab.id), type)}
            aria-current={tab.id === filter ? "page" : undefined}
          >
            {tab.label} <span className="tl-mono k3">{tabCount(counts.data, tab.id)}</span>
          </Link>
        ))}
      </nav>

      {filter === "active" && !type && (
        <PickUp workspaceId={workspace.id} keyPrefix={workspace.key_prefix} />
      )}

      {!(brandNew && !type) && (
        <div className="list-filters">
          <label className="k2" htmlFor="round-type">
            Round type
          </label>
          <select
            id="round-type"
            className="input select"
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

      {items.isPending ? (
        // Nothing for the first 200 ms: a fast answer needs no skeleton.
        skeleton && (
          <div role="status" aria-label="Loading items">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="item-row item-skeleton" />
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
      ) : rows.length === 0 && type ? (
        <div className="list-empty">
          <p>Nothing matches these filters</p>
          <button type="button" className="btn btn-secondary" onClick={clearType}>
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
              {!items.hasNextPage && <span className="tl-mono k3"> {group.rows.length}</span>}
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
            onClick={() => items.fetchNextPage()}
          >
            {items.isFetchingNextPage ? "Loading" : "Show more"}
          </button>
        </p>
      )}
    </div>
  );
}
