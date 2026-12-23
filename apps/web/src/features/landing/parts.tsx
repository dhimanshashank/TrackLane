import type { EntryKind, SampleRow, SampleStage, StageState } from "./sample";

const KIND_CLASS: Record<EntryKind, string> = {
  Progress: "k2",
  Context: "k2",
  Decision: "lp-kind-decision",
  Blocker: "lp-kind-blocker",
  "Claude Code": "lp-kind-agent",
};

export function Kind({ kind }: { kind: SampleRow["kind"] }) {
  if (typeof kind === "object") return <span className="tl-mono k3 lp-sha">{kind.sha}</span>;
  return <span className={KIND_CLASS[kind]}>{kind}</span>;
}

export function FeedRow({ row, fresh = false }: { row: SampleRow; fresh?: boolean }) {
  return (
    <div className={fresh ? "lp-row lp-new" : "lp-row"}>
      <Kind kind={row.kind} />
      <p className={typeof row.kind === "object" ? "k2" : undefined}>{row.text}</p>
      <time className="tl-mono k3">{row.when}</time>
    </div>
  );
}

const MARK: Record<StageState, { d?: string; edge: string; ink?: string }> = {
  done: { d: "M4 7.2l2.1 2.1L10 5", edge: "var(--tl-ui)", ink: "var(--tl-bg)" },
  blocked: { d: "M4.4 7h5.2", edge: "var(--tl-bug)", ink: "var(--tl-bug)" },
  "in progress": { d: "M7 4.4V7l1.8 1.2", edge: "var(--tl-ink)", ink: "var(--tl-ink)" },
  "not started": { edge: "var(--tl-ink-3)" },
};

export function StageMark({ state }: { state: StageState }) {
  const { d, edge, ink } = MARK[state];
  return (
    <svg
      className="lp-mark"
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      role="img"
      aria-label={state}
    >
      <rect
        x=".75"
        y=".75"
        width="12.5"
        height="12.5"
        rx="3"
        stroke={edge}
        strokeWidth="1.5"
        fill={state === "done" ? edge : "none"}
      />
      {d && (
        <path d={d} stroke={ink} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

// showState adds the word next to the mark, for the stages that are not simply done.
export function StageRow({
  stage,
  showState = false,
  fresh = false,
}: {
  stage: SampleStage;
  showState?: boolean;
  fresh?: boolean;
}) {
  const word = showState && (stage.state === "blocked" || stage.state === "in progress");
  return (
    <li className={fresh ? "lp-stage lp-new" : "lp-stage"}>
      <StageMark state={stage.state} />
      <span className={stage.state === "done" ? "k2" : undefined}>{stage.name}</span>
      {stage.from && <CopiedFrom from={stage.from} />}
      {word && (
        <span
          className={stage.state === "blocked" ? "lp-stage-word lp-stage-stop" : "lp-stage-word k3"}
          aria-hidden="true"
        >
          {stage.state}
        </span>
      )}
    </li>
  );
}

export function CopiedFrom({ from }: { from: string }) {
  return (
    <span className="tl-mono k3 lp-from">
      <span aria-hidden="true">↩</span>
      <span className="sr-only">copied from </span>
      {from}
    </span>
  );
}
