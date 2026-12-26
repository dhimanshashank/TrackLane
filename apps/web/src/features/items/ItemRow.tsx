import { Link } from "react-router";
import type { WorkItemRow } from "../../api/work-items";
import { ITERATION } from "./iterations";
import { RoundMark } from "./RoundMark";
import { formatWhen } from "./helpers";

export function ItemRow({
  row,
  workspaceId,
  now,
  fresh = false,
}: {
  row: WorkItemRow;
  workspaceId: string;
  now: Date;
  fresh?: boolean;
}) {
  const current = row.current_iteration;
  const round = current ? ITERATION[current.type] : null;
  const { done, total } = row.stage_progress;
  // A finished item has no next stage. That is not the same as an item without stages.
  const next =
    row.next_stage?.name ??
    (total === 0 ? "No stages" : total === 1 ? "Stage done" : `All ${total} stages done`);
  const label = [
    `${row.key} ${row.title}`,
    current && round ? `round ${current.position} ${round.label}` : null,
    row.next_stage ? `next ${row.next_stage.name}` : null,
    `${done} of ${total} stages`,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <Link
      to={`/w/${workspaceId}/items/${row.number}`}
      className="item-row"
      data-fresh={fresh}
      aria-label={label}
    >
      <span className="tl-mono k2">{row.key}</span>
      <RoundMark row={row} />
      <span className="item-text">
        <span className="item-title">{row.title}</span>
        <span className="k3 item-note">
          {current && round && `R${current.position} ${round.label}`}
          {row.last_entry && ` · ${row.last_entry.excerpt}`}
        </span>
      </span>
      <span className="k2 item-next">{next}</span>
      <span className="item-progress">
        {Array.from({ length: total }, (_, i) => (
          <i
            key={i}
            data-state={
              i < done ? "done" : row.status === "blocked" && i === done ? "blocked" : "todo"
            }
          />
        ))}
        {total > 0 && (
          <span className="tl-mono k3">
            {done}/{total}
          </span>
        )}
      </span>
      <time className="k3 tl-mono" dateTime={row.last_entry_at}>
        {formatWhen(row.last_entry_at, now)}
      </time>
    </Link>
  );
}
