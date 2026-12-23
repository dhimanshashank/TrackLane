import type { KeyEntry, Round, StreamFilter } from "../../api/record";

function Cell({
  label,
  count,
  entry,
  empty,
  tone,
  onShow,
}: {
  label: string;
  count: number;
  entry: KeyEntry | null;
  empty: string;
  tone: "decision" | "blocker";
  onShow: () => void;
}) {
  return (
    <button
      type="button"
      className="brief-cell"
      data-tone={tone}
      data-empty={count === 0}
      aria-label={`${label}: ${count}. Show them in the record`}
      onClick={onShow}
    >
      <span className="brief-label">
        {label}
        <span className="tl-mono k3">{count}</span>
      </span>
      <span className="brief-text">{entry ? entry.excerpt : empty}</span>
    </button>
  );
}

// Under the round summary: the newest decision and the newest blocker. A click shows them all.
export function Briefing({ round, onShow }: { round: Round; onShow: (f: StreamFilter) => void }) {
  return (
    <div className="briefing" role="group" aria-label={`Round ${round.position} briefing`}>
      <Cell
        label="Key decisions"
        count={round.entry_counts.decision}
        entry={round.latest_decision}
        empty="No decision logged in this round."
        tone="decision"
        onShow={() => onShow("key")}
      />
      <Cell
        label="Active blockers"
        count={round.entry_counts.blocker}
        entry={round.latest_blocker}
        empty="Nothing is in the way."
        tone="blocker"
        onShow={() => onShow("key")}
      />
    </div>
  );
}
