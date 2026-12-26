import { ITERATION } from "../items/iterations";
import { WHY_IT_CAME_BACK } from "./content";
import { CopiedFrom, StageMark } from "./parts";
import { ROUNDS } from "./sample";

// Stages by round. The unfinished stage of round 3 is joined to its copy in round 4.
export function Lineage() {
  return (
    <>
      <div className="lp-lineage">
        {ROUNDS.map((round, index) => {
          const { label, tone } = ITERATION[round.type];
          const next = ROUNDS[index + 1];
          return (
            <div key={round.n} className={round.open ? "lp-lineage-open" : undefined}>
              {/* The rail of the product, across the four columns and down into the open one. */}
              {round.open ? (
                <svg className="lp-drop" viewBox="0 0 32 44" aria-hidden="true">
                  <path d="M0 6H12A5 5 0 0 1 17 11V33" stroke={`var(--tl-${tone})`} />
                  <rect x="12" y="31" width="10" height="10" rx="2.6" fill={`var(--tl-${tone})`} />
                </svg>
              ) : (
                <span
                  className="lp-lineage-rail"
                  aria-hidden="true"
                  style={{ "--rail": `var(--tl-${tone})` } as React.CSSProperties}
                />
              )}
              <p className="lp-round-head tl-mono">
                <span className="lp-round-n">R{round.n}</span>
                <span className="k3">{round.open ? "open" : "closed"}</span>
              </p>
              <p className="lp-lineage-type" style={{ color: `var(--tl-${tone}-text)` }}>
                {label}
              </p>
              <ul>
                {round.stages.map((stage) => {
                  const moves = next?.stages.some(
                    (one) => one.name === stage.name && one.from === `R${round.n}`,
                  );
                  return (
                    <li className="lp-stage" key={stage.name}>
                      {stage.from && (
                        <svg className="lp-elbow" viewBox="0 0 18 42" aria-hidden="true">
                          <path d="M0 1H2A6 6 0 0 1 8 7V35A6 6 0 0 0 14 41H18" />
                        </svg>
                      )}
                      <StageMark state={stage.state} />
                      <span
                        className={stage.state === "done" ? "k2 lp-stage-name" : "lp-stage-name"}
                      >
                        {stage.name}
                      </span>
                      {moves && <span className="lp-lead" aria-hidden="true" />}
                      {stage.from && <CopiedFrom from={stage.from} />}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      <ul className="lp-types">
        {WHY_IT_CAME_BACK.map(({ type, text }) => (
          <li key={type}>
            <p className="lp-type-name">
              <span
                className="lp-square"
                aria-hidden="true"
                style={{ background: `var(--tl-${ITERATION[type].tone})` }}
              />
              {ITERATION[type].label}
            </p>
            <p className="k2">{text}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
