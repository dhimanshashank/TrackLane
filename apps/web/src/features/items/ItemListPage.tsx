import { Link, useLocation, useSearchParams } from "react-router";
import { Banner } from "../auth/Banner";
import { useDocumentTitle } from "../../lib/document-title";
import { useWorkspace } from "../shell/workspace-context";
import { groupRows, parseFilter, TABS, tabCount, tabPath } from "./helpers";
import { ItemRow } from "./ItemRow";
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
  const [params] = useSearchParams();
  const fresh = freshNumber(useLocation().state);
  // The tab is in the URL: Back works, a link can be shared, a reload keeps the tab.
  const filter = parseFilter(params.get("status"));
  const items = useItems(workspace.id, filter);
  const counts = useCounts(workspace.id);
  const now = new Date();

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
            to={tabPath(workspace.id, tab.id)}
            aria-current={tab.id === filter ? "page" : undefined}
          >
            {tab.label} <span className="tl-mono k3">{tabCount(counts.data, tab.id)}</span>
          </Link>
        ))}
      </nav>

      {items.isPending ? (
        <div role="status" aria-label="Loading items">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="item-row item-skeleton" />
          ))}
        </div>
      ) : !items.data ? (
        <>
          <Banner title="Could not load the items">Check your connection and try again.</Banner>
          <p>
            <button type="button" className="btn btn-secondary" onClick={() => items.refetch()}>
              Retry
            </button>
          </p>
        </>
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
