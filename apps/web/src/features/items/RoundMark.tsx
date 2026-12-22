import type { WorkItemRow } from "../../api/work-items";
import { ITERATION } from "./iterations";

export function RoundMark({ row }: { row: WorkItemRow }) {
  const current = row.current_iteration;
  if (!current) return null;
  const tone = ITERATION[current.type].tone;
  return (
    <span className="round-mark" aria-hidden="true">
      {Array.from({ length: current.position - 1 }, (_, i) => (
        <i key={i} className="round-dot" />
      ))}
      <i className={`round-dot round-now tone-${tone}`} data-open={current.closed_at === null} />
    </span>
  );
}
