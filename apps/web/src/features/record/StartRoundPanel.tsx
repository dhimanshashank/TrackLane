import { useState, type FormEvent } from "react";
import type { Round } from "../../api/record";
import type { IterationType } from "../../api/work-items";
import { ITERATION, ITERATION_TYPES } from "../items/iterations";
import { writeErrorText } from "./errors";
import { unfinishedStages } from "./helpers";
import { useStartRound } from "./queries";

type Props = {
  workspaceId: string;
  number: number;
  last: Round;
  onStarted: (position: number) => void;
  onCancel: () => void;
};

export function StartRoundPanel({ workspaceId, number, last, onStarted, onCancel }: Props) {
  const start = useStartRound(workspaceId, number);
  const [type, setType] = useState<IterationType>("improvement");
  const [why, setWhy] = useState("");
  const [carry, setCarry] = useState(true);
  const [whyError, setWhyError] = useState<string>();

  const unfinished = unfinishedStages(last).length;
  const next = last.position + 1;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (start.isPending) return;
    const text = why.trim();
    if (!text) return setWhyError("Say why this round starts.");
    if (text.length > 20000) return setWhyError("Use at most 20000 characters.");
    setWhyError(undefined);
    start.mutate(
      { type, why: text, carry_over: carry && unfinished > 0 },
      { onSuccess: (round) => onStarted(round.position) },
    );
  }

  return (
    <form className="panel" aria-label={`Start round ${next}`} onSubmit={submit} noValidate>
      <h2>Start round {next}</h2>
      <p className="k2">
        {isClosed(last)
          ? `Round ${last.position} is already closed.`
          : `This closes round ${last.position}.`}
      </p>
      <div role="radiogroup" aria-label="What kind of work is it?" className="panel-types">
        {ITERATION_TYPES.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            className="feed-filter"
            aria-checked={id === type}
            onClick={() => setType(id)}
          >
            <i className={`type-swatch tone-${ITERATION[id].tone}`} aria-hidden="true" />
            {ITERATION[id].label}
          </button>
        ))}
      </div>
      <label className="panel-label" htmlFor="why">
        Why another round?
      </label>
      <textarea
        id="why"
        className="input textarea"
        rows={2}
        maxLength={20000}
        aria-invalid={whyError ? true : undefined}
        value={why}
        placeholder="This becomes the first entry of the round"
        onChange={(event) => {
          setWhy(event.target.value);
          setWhyError(undefined);
          if (start.isError) start.reset();
        }}
      />
      {whyError && <p role="alert">{whyError}</p>}
      {start.isError && <p role="alert">{writeErrorText(start.error)}</p>}
      <div className="panel-foot">
        <label className="k2 composer-check">
          <input
            type="checkbox"
            checked={carry && unfinished > 0}
            disabled={unfinished === 0}
            onChange={(event) => setCarry(event.target.checked)}
          />
          {unfinished === 0
            ? "No unfinished stages to carry over"
            : `Carry over ${unfinished} unfinished ${unfinished === 1 ? "stage" : "stages"}`}
        </label>
        <span className="panel-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            Not yet
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={start.isPending}
            data-busy={start.isPending || undefined}
          >
            {start.isPending ? "Starting" : `Start round ${next}`}
          </button>
        </span>
      </div>
    </form>
  );
}

function isClosed(round: Round) {
  return round.closed_at !== null;
}
