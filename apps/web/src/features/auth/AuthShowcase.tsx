import { useState } from "react";

// Example content for the right side. Every word is made up.
const ROUNDS = [
  {
    n: 1,
    tone: "init",
    type: "Initial integration",
    text: "PDF export endpoint, rendered on the server",
    branch: "feat/CU-86c1-pdf-export",
    log: [
      [
        "Decision",
        "Render on the server with Puppeteer, so scheduled exports produce the same file as the button.",
        "2 Nov 18:40",
      ],
      ["3e9a1f0", "add pdf export endpoint and render queue", "3 Nov 14:10"],
    ],
  },
  {
    n: 2,
    tone: "ui",
    type: "UI fixes",
    text: "Page breaks inside tables",
    branch: "fix/CU-86c1-table-breaks",
    log: [
      ["Context", "QA screenshot shows rows cut in half at page ends.", "6 Nov 12:15"],
      ["91fe7a3", "repeat thead on each page", "7 Nov 09:50"],
    ],
  },
  {
    n: 3,
    tone: "imp",
    type: "Improvement",
    text: "Stream the PDF instead of buffering it",
    branch: "perf/CU-86c1-stream-pdf",
    log: [
      [
        "Decision",
        "Kept the queue but piped the stream to the response. Peak memory went from 38 MB to 6 MB.",
        "11 Nov 17:02",
      ],
      ["5aa20c9", "pipe puppeteer stream to response", "11 Nov 17:40"],
    ],
  },
  {
    n: 4,
    tone: "bug",
    type: "Bug fix",
    text: "Blank PDF when a report has no rows",
    branch: "fix/CU-86c1-empty-dataset",
    log: [
      [
        "Decision",
        "The guard belongs in ReportService. Scheduled exports hit the same bug.",
        "14 Nov 16:05",
      ],
      [
        "Claude Code",
        "Wrote export.empty.spec.ts as a regression test. Passing locally.",
        "Today 09:40",
      ],
    ],
  },
] as const;

function kindClass(kind: string) {
  if (kind === "Decision") return "log-kind log-decision";
  if (kind === "Claude Code") return "log-kind log-agent";
  if (kind === "Context") return "log-kind log-context";
  return "log-kind log-sha tl-mono";
}

export function AuthShowcase({ headline }: { headline: string }) {
  const [selected, setSelected] = useState(4);
  const current = ROUNDS.find((round) => round.n === selected) ?? ROUNDS[3];

  return (
    <aside className="showcase" aria-label="Example work item">
      <div className="showcase-say">
        <h2>{headline}</h2>
      </div>

      <div className="rounds" role="group" aria-label="Rounds of TL-14">
        {ROUNDS.map((round) => {
          const open = round.n === 4;
          const on = round.n === selected;
          return (
            <button
              key={round.n}
              type="button"
              className={open ? "round round-open" : "round"}
              aria-pressed={on}
              onClick={() => setSelected(round.n)}
            >
              {open ? (
                <svg className="round-draw" viewBox="0 0 48 120" aria-hidden="true">
                  <path pathLength={1} d="M0 8H20A12 12 0 0 1 32 20V104" stroke="var(--tl-bug)" />
                  <rect x="24" y="100" width="16" height="16" rx="4.2" fill="var(--tl-bug)" />
                </svg>
              ) : (
                <>
                  <span
                    className="round-rail"
                    aria-hidden="true"
                    style={{ backgroundColor: `var(--tl-${round.tone})` }}
                  />
                  <span
                    className="round-node"
                    aria-hidden="true"
                    style={{ backgroundColor: `var(--tl-${round.tone})` }}
                  />
                </>
              )}
              <span className="round-head tl-mono">
                <span className="round-n">R{round.n}</span>
                <span className="k3">{open ? "open" : "closed"}</span>
              </span>
              <span className={on ? "round-text round-text-on" : "round-text"}>{round.text}</span>
              <span className="round-type" style={{ color: `var(--tl-${round.tone}-text)` }}>
                {round.type}
              </span>
            </button>
          );
        })}
      </div>

      <div className="record">
        <div className="record-head">
          <p>
            <span className="tl-mono k3 record-key">TL-14</span>Export reports as PDF
          </p>
          <span className="tl-mono k3">{current.branch}</span>
        </div>
        {current.log.map(([kind, text, when]) => (
          <div className="log-line" key={`${current.n}-${kind}-${when}`}>
            <span className={kindClass(kind)}>{kind}</span>
            <p className="k2">{text}</p>
            <time className="tl-mono k3">{when}</time>
          </div>
        ))}
      </div>
    </aside>
  );
}
