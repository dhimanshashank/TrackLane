import { useState } from "react";
import type { KeyEntry, Round } from "../../api/record";
import { isOpen } from "./helpers";
import { SummaryEditor } from "./SummaryEditor";

const many = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

function Cell({
  label,
  count,
  entry,
  tone,
  onShow,
}: {
  label: string;
  count: number;
  entry: KeyEntry | null;
  tone: "decision" | "blocker";
  onShow: () => void;
}) {
  return (
    <button
      type="button"
      className="brief-cell"
      data-tone={tone}
      aria-label={`${label}: ${count}. Show them in the record`}
      onClick={onShow}
    >
      <span className="brief-label">
        {label}
        <span className="tl-mono k3">{count}</span>
      </span>
      {entry && <span className="brief-text">{entry.excerpt}</span>}
    </button>
  );
}

// What to know before reading the log: why this round exists, the newest decision and the newest
// blocker. Only what exists gets a card. The rest shares one line, so an empty round starts with
// its log and the composer, not with three empty boxes.
export function Briefing({
  workspaceId,
  number,
  round,
  onShow,
}: {
  workspaceId: string;
  number: number;
  round: Round;
  onShow: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const { decision, blocker } = round.entry_counts;
  const open = isOpen(round);
  const summary = editing || round.summary !== null;
  const rest = [
    !summary && !open && "No summary",
    decision === 0 && many(0, "decision"),
    blocker === 0 && many(0, "blocker"),
  ].filter((text) => text !== false);

  return (
    <div className="briefing" role="group" aria-label={`Round ${round.position} briefing`}>
      {summary && (
        <SummaryEditor
          workspaceId={workspaceId}
          number={number}
          round={round}
          editing={editing}
          onEditing={setEditing}
        />
      )}
      {decision + blocker > 0 && (
        <div className="brief-cells">
          {decision > 0 && (
            <Cell
              label="Decisions"
              count={decision}
              entry={round.latest_decision}
              tone="decision"
              onShow={onShow}
            />
          )}
          {blocker > 0 && (
            <Cell
              label="Blockers"
              count={blocker}
              entry={round.latest_blocker}
              tone="blocker"
              onShow={onShow}
            />
          )}
        </div>
      )}
      {(rest.length > 0 || !summary) && (
        <div className="brief-bar k3">
          {!summary && open && (
            <button type="button" className="brief-add" onClick={() => setEditing(true)}>
              + Add round summary
            </button>
          )}
          {rest.map((text) => (
            <span key={text}>{text}</span>
          ))}
        </div>
      )}
    </div>
  );
}
