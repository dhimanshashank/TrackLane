import { useLayoutEffect, useRef } from "react";
import type { Round } from "../../api/record";
import { ITERATION } from "../items/iterations";
import { isOpen, roundSpan } from "./helpers";

type Props = {
  rounds: Round[];
  selected: Round;
  onSelect: (position: number) => void;
};

// One card per round, oldest first, under the pass rail: the line of the logo and of the landing
// page. A closed round is a dot on the rail. The open round leaves it, down into its own card.
// The pressed card decides what the record and the stages show.
export function RoundsPipe({ rounds, selected, onSelect }: Props) {
  const strip = useRef<HTMLDivElement>(null);

  // On a narrow screen the strip scrolls. It starts on the round that is shown.
  useLayoutEffect(() => {
    const box = strip.current;
    const card = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (box && card) box.scrollLeft = card.offsetLeft - box.offsetLeft;
  }, [selected.id, rounds.length]);

  return (
    <div className="pipe" role="group" aria-label="Rounds" ref={strip}>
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
            {open ? (
              <svg className={`pass-drop pass-${type.tone}`} viewBox="0 0 40 46" aria-hidden="true">
                {/* With no round before it, there is no line to turn away from. */}
                <path d={rounds.length === 1 ? "M19 2V34" : "M0 6H11A8 8 0 0 1 19 14V34"} />
                <rect x="14" y="32" width="10" height="10" rx="2.6" />
              </svg>
            ) : (
              <span className={`pass-rail pass-${type.tone}`} aria-hidden="true" />
            )}
            <span className="pipe-card">
              <span className="pipe-head">
                <strong className="tl-mono">R{round.position}</strong>
                <span className="k3">{open ? "open" : "closed"}</span>
              </span>
              <span className={`pipe-type tone-text-${type.tone}`}>{type.label}</span>
              {round.summary && <span className="pipe-summary">{round.summary}</span>}
              <span className="k3 pipe-meta">
                <span>{roundSpan(round)}</span>
                <span className="tl-mono">
                  {round.entry_count} {round.entry_count === 1 ? "entry" : "entries"}
                </span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
