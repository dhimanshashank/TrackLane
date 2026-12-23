import { useState } from "react";

const READ_CALL = `get_work_item_context({
  key: "TL-14"
})`;
const READ_ANSWER = `round: 4 bug fix, open
branch: fix/CU-86c1-empty-dataset

decisions:
- R3 Pipe the stream to the response
- R4 Guard in ReportService, not
  the controller

unfinished:
- Regression test
- Verify on staging (from R3)`;
const WRITE_CALL = `log_entry({
  key: "TL-14",
  kind: "blocker",
  body: "Staging has no empty
    report to verify against."
})`;

// What will cross between the agent and TrackLane, and what never does.
export function AgentBoundary() {
  const [reading, setReading] = useState(true);

  return (
    <>
      <div className="lp-kinds lp-direction" role="group" aria-label="Direction">
        <button
          type="button"
          className="lp-kind"
          aria-pressed={reading}
          onClick={() => setReading(true)}
        >
          Read context
        </button>
        <button
          type="button"
          className="lp-kind"
          aria-pressed={!reading}
          onClick={() => setReading(false)}
        >
          Log an entry
        </button>
      </div>
      <div className="lp-agent">
        <div className="lp-agent-side">
          <p className="lp-strong">Your machine</p>
          <p className="k3">Claude Code</p>
          <pre>{reading ? READ_CALL : WRITE_CALL}</pre>
        </div>
        <div className="lp-agent-wall">
          {/* The key draws the wires again when the direction changes. */}
          <div key={reading ? "read" : "write"}>
            <Wire text={reading ? "get_work_item_context" : "log_entry"} code to="right" />
            <Wire text={reading ? "round, decisions, stages" : "saved"} to="left" />
          </div>
          <div className="lp-agent-stop">
            <Stopped text="Source files" />
            <Stopped text="Diffs" />
          </div>
        </div>
        <div className="lp-agent-side">
          <p className="lp-strong">TrackLane</p>
          <p className="k3">{reading ? "Sends back the round" : "Adds it to round 4"}</p>
          {reading ? (
            <pre>{READ_ANSWER}</pre>
          ) : (
            <div className="lp-agent-entry lp-new">
              <p>
                <span className="lp-strong">Claude Code</span>{" "}
                <span className="tl-mono lp-token">macbook-claude-mcp</span>
              </p>
              <p>
                <span className="lp-kind-blocker">Blocker</span>{" "}
                <span className="k2">Staging has no empty report to verify against.</span>
              </p>
              <p className="k3">Verify on staging is now blocked.</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function Wire({ text, code = false, to }: { text: string; code?: boolean; to: "left" | "right" }) {
  const right = to === "right";
  return (
    <div className="lp-wire">
      <span className={code ? "lp-wire-text tl-mono" : "lp-wire-text"}>{text}</span>
      <svg viewBox="0 0 296 12" preserveAspectRatio="none" aria-hidden="true">
        <path className="lp-wire-go" pathLength={1} d={right ? "M0 6H290" : "M296 6H6"} />
        <path d={right ? "M284 1l6 5-6 5" : "M12 1L6 6l6 5"} />
      </svg>
    </div>
  );
}

function Stopped({ text }: { text: string }) {
  return (
    <div className="lp-wire lp-wire-stop">
      <span>
        {text}
        <span className="sr-only"> never leave your machine</span>
      </span>
      <svg viewBox="0 0 296 12" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 6H146M146 0V12" />
      </svg>
    </div>
  );
}
