import { useRef, useState } from "react";
import { FeedRow, StageRow } from "./parts";
import { RoundStrip } from "./RoundStrip";
import { ROUNDS, type SampleRow } from "./sample";

const KINDS = [
  { name: "Progress", hint: "What moved forward?" },
  { name: "Decision", hint: "What did you choose, and why?" },
  { name: "Blocker", hint: "What is stopping you?" },
] as const;

const OPEN_ROUND = ROUNDS[3];
// The record keeps its height: only the newest rows show.
const ROWS_SHOWN = 4;

// A record the visitor can use. Nothing is sent or stored: a reload brings the sample back.
export function HeroRecord() {
  const [selected, setSelected] = useState<number>(OPEN_ROUND.n);
  const [kind, setKind] = useState<(typeof KINDS)[number]>(KINDS[0]);
  const [draft, setDraft] = useState("");
  const [written, setWritten] = useState<SampleRow[]>([]);
  const input = useRef<HTMLInputElement>(null);

  const round = ROUNDS.find((one) => one.n === selected) ?? OPEN_ROUND;
  const added = round.open ? written : [];
  const rows = [
    ...round.log.map((row) => ({ row, fresh: false })),
    ...added.map((row) => ({ row, fresh: true })),
  ];
  const finished = round.stages.filter((stage) => stage.state === "done").length;

  function log(event: React.FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setWritten([...written, { kind: kind.name, text, when: "Just now" }]);
    setDraft("");
  }

  return (
    <section className="lp-band" aria-label="Sample record">
      <div className="lp-w lp-record">
        <div className="lp-record-main">
          <div className="lp-record-head">
            <span className="tl-mono k3">TL-14</span>
            <h2>Export reports as PDF</h2>
            <span className="tl-mono k3 lp-wide">{round.branch}</span>
          </div>
          <div className="lp-first-rail">
            <RoundStrip rounds={ROUNDS} selected={selected} onPick={setSelected} />
          </div>
          <div className="lp-rows" role="log" aria-label={`Log of round ${round.n}`}>
            {rows
              .map(({ row, fresh }, index) => (
                <FeedRow key={`${round.n}-${index}`} row={row} fresh={fresh} />
              ))
              .slice(-ROWS_SHOWN)}
          </div>
          {round.open ? (
            <form className="lp-box lp-write" onSubmit={log}>
              <span className="lp-kinds" role="group" aria-label="Kind of entry">
                {KINDS.map((one) => (
                  <button
                    key={one.name}
                    type="button"
                    className="lp-kind"
                    aria-pressed={one === kind}
                    onClick={() => {
                      setKind(one);
                      input.current?.focus({ preventScroll: true });
                    }}
                  >
                    {one.name}
                  </button>
                ))}
              </span>
              <input
                ref={input}
                type="text"
                aria-label="Write an entry"
                autoComplete="off"
                maxLength={200}
                value={draft}
                placeholder={kind.hint}
                onChange={(event) => setDraft(event.target.value)}
              />
              <button type="submit" className="btn btn-secondary">
                Log it
              </button>
            </form>
          ) : (
            <div className="lp-closed">
              <p className="k2">
                Round {round.n} is closed. New entries go to round {OPEN_ROUND.n}.
              </p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSelected(OPEN_ROUND.n)}
              >
                Back to round {OPEN_ROUND.n}
              </button>
            </div>
          )}
        </div>
        <div className="lp-record-side" role="group" aria-label="Stages">
          <div className="lp-side-head">
            <span>Round {round.n} stages</span>
            <span className="tl-mono k3">
              {finished}/{round.stages.length} done
            </span>
          </div>
          <ul>
            {round.stages.map((stage) => (
              <StageRow key={stage.name} stage={stage} showState />
            ))}
          </ul>
          <div className="lp-stage lp-mr">
            <span className="k3">Merge request</span>
            <span className="tl-mono">
              {round.mr}{" "}
              <span className={round.open ? "lp-mr-open" : "k3"}>
                {round.open ? "open" : "merged"}
              </span>
            </span>
          </div>
          <p className="k3 lp-note">Sample data. Pick a round, or write an entry.</p>
        </div>
      </div>
    </section>
  );
}
