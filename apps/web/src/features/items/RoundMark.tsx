import type { WorkItemRow } from "../../api/work-items";
import { ITERATION } from "./iterations";

export function RoundMark({ row }: { row: WorkItemRow }) {
  const current = row.current_iteration;
  if (!current) return null;
  const { tone, label } = ITERATION[current.type];
  return (
    <span
      className="round-mark"
      aria-hidden="true"
      data-tip={
        current.position > 1
          ? `Round ${current.position}, ${label}. A dot for each earlier round`
          : `Round 1, ${label}`
      }
    >
      {Array.from({ length: current.position - 1 }, (_, i) => (
        <i key={i} className="round-dot" />
      ))}
      <i className={`round-dot round-now tone-${tone}`} data-open={current.closed_at === null} />
    </span>
  );
}
