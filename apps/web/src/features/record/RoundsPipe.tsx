import type { Round } from "../../api/record";
import { ITERATION } from "../items/iterations";
import { isOpen } from "./helpers";
import { roundSpan } from "./helpers";

type Props = {
  rounds: Round[];
  selected: Round;
  onSelect: (position: number) => void;
};

// One card per round, oldest first. The pressed card decides what the record and the stages show.
export function RoundsPipe({ rounds, selected, onSelect }: Props) {
  return (
    <div className="pipe" role="group" aria-label="Rounds">
      {rounds.map((round) => {
        const type = ITERATION[round.type];
        const open = isOpen(round);
        return (
          <button
            key={round.id}
            type="button"
            className="pipe-round"
            data-open={open}
            aria-pressed={round.position === selected.position}
            aria-label={`Round ${round.position}, ${type.label}, ${open ? "open" : "closed"}`}
            onClick={() => onSelect(round.position)}
          >
            <span className="pipe-head">
              <strong>R{round.position}</strong>
              <span className="k3">{open ? "open" : "closed"}</span>
            </span>
            <span className="pipe-type">
              <i className={`type-swatch tone-${type.tone}`} aria-hidden="true" />
              {type.label}
            </span>
            {round.summary && <span className="pipe-summary">{round.summary}</span>}
            <span className="k3 pipe-meta">{roundSpan(round)}</span>
            <span className="k3 pipe-meta tl-mono">
              {round.entry_count} {round.entry_count === 1 ? "entry" : "entries"}
            </span>
          </button>
        );
      })}
    </div>
  );
}
