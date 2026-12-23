import { useLayoutEffect, useRef } from "react";
import { ITERATION } from "../items/iterations";
import type { SampleRound } from "./sample";

type StripRound = SampleRound & { drawn?: number };

// The rounds of the sample record. Closed rounds are circles on the rail; the open one drops off
// it into a square. With onPick the rounds are buttons, without it they are only a drawing.
export function RoundStrip({
  rounds,
  selected,
  onPick,
}: {
  rounds: StripRound[];
  selected: number;
  onPick?: (n: number) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  // On a phone the strip scrolls, so it starts on the newest round.
  useLayoutEffect(() => {
    if (strip.current) strip.current.scrollLeft = strip.current.scrollWidth;
  }, [rounds.length]);

  return (
    <div className="lp-pipe" ref={strip} role="group" aria-label="Rounds of TL-14">
      {rounds.map((round) =>
        onPick ? (
          <button
            key={round.n}
            type="button"
            className="lp-round"
            aria-pressed={round.n === selected}
            onClick={() => onPick(round.n)}
          >
            <RoundFace round={round} on={round.n === selected} />
          </button>
        ) : (
          <div key={round.n} className="lp-round" data-on={round.n === selected}>
            <RoundFace round={round} on={round.n === selected} />
          </div>
        ),
      )}
    </div>
  );
}

function RoundFace({ round, on }: { round: StripRound; on: boolean }) {
  const { label, tone } = ITERATION[round.type];
  const color = `var(--tl-${tone})`;
  const drawn = round.drawn ?? 1;

  return (
    <>
      {round.open ? (
        <svg className="lp-drop" viewBox="0 0 32 44" aria-hidden="true">
          <path
            pathLength={1}
            d="M0 6H12A5 5 0 0 1 17 11V33"
            stroke={color}
            strokeDasharray={1}
            strokeDashoffset={1 - Math.min(1, drawn * 1.5)}
          />
          <rect
            x="12"
            y="31"
            width="10"
            height="10"
            rx="2.6"
            fill={color}
            opacity={drawn > 0.66 ? 1 : 0}
          />
        </svg>
      ) : (
        <>
          <span className="lp-rail" aria-hidden="true" style={{ backgroundColor: color }} />
          <span className="lp-node" aria-hidden="true" style={{ backgroundColor: color }} />
        </>
      )}
      <span className="lp-round-box" style={{ opacity: Math.max(0, Math.min(1, drawn * 2 - 1)) }}>
        <span className="lp-round-head tl-mono">
          <span className={round.open ? "lp-round-n lp-round-n-open" : "lp-round-n"}>
            R{round.n}
          </span>
          <span className="k3">{round.open ? "open" : "closed"}</span>
        </span>
        <span className={on ? "lp-round-text lp-round-text-on" : "lp-round-text"}>
          {round.text}
        </span>
        <span className="lp-round-foot">
          <span style={{ color: `var(--tl-${tone}-text)` }}>{label}</span>
          <span className="tl-mono k3">{round.mr}</span>
        </span>
      </span>
    </>
  );
}
