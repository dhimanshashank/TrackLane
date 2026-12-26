import { useState, type FormEvent } from "react";
import type { Round } from "../../api/record";
import { isOpen, nextStageStatus, STAGE_LABEL } from "./helpers";
import { writeErrorText } from "./errors";
import { useAddStage, useUpdateStage } from "./queries";

type Props = { workspaceId: string; number: number; round: Round };

export function StagesPanel({ workspaceId, number, round }: Props) {
  const update = useUpdateStage(workspaceId, number);
  const add = useAddStage(workspaceId, number);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string>();

  const open = isOpen(round);
  const done = round.stages.filter((stage) => stage.status === "done").length;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (add.isPending) return;
    const value = name.trim();
    if (!value) return setNameError("Give the stage a name.");
    if (value.length > 200) return setNameError("Use at most 200 characters.");
    setNameError(undefined);
    add.mutate(value, {
      onSuccess: () => {
        setName("");
        setAdding(false);
      },
    });
  }

  return (
    <section className="inspector-section" aria-label={`Round ${round.position} stages`}>
      <header className="inspector-head">
        <h2>Round {round.position} stages</h2>
        <span className="tl-mono k3">
          {done}/{round.stages.length}
        </span>
      </header>

      {round.stages.length > 0 && (
        <div className="stage-bar" aria-hidden="true">
          {round.stages.map((stage) => (
            <i key={stage.id} data-state={stage.status} />
          ))}
        </div>
      )}

      {round.stages.length === 0 ? (
        <p className="k3 inspector-pad">No stages yet.</p>
      ) : (
        <ul className="stage-list">
          {round.stages.map((stage) => {
            const next = nextStageStatus(stage.status);
            return (
              <li key={stage.id}>
                <button
                  type="button"
                  className="stage"
                  data-state={stage.status}
                  data-busy={
                    (update.isPending && update.variables?.stageId === stage.id) || undefined
                  }
                  disabled={!open || update.isPending}
                  aria-label={[
                    `${stage.name}, ${STAGE_LABEL[stage.status]}`,
                    stage.carried_from_round !== null
                      ? `carried from round ${stage.carried_from_round}`
                      : null,
                    open ? `Change to ${STAGE_LABEL[next]}` : null,
                  ]
                    .filter(Boolean)
                    .join(". ")}
                  onClick={() => update.mutate({ stageId: stage.id, status: next })}
                >
                  <span className="stage-box" aria-hidden="true" />
                  <span className="stage-name">{stage.name}</span>
                  {stage.carried_from_round !== null && (
                    <span className="lineage tl-mono k3" aria-hidden="true">
                      ↩R{stage.carried_from_round}
                    </span>
                  )}
                  <span className="stage-state k3">{STAGE_LABEL[stage.status]}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {update.isError && (
        <p role="alert" className="inspector-pad">
          {writeErrorText(update.error)}
        </p>
      )}

      {open &&
        (adding ? (
          <form className="stage-add" onSubmit={submit} noValidate>
            <input
              className="input"
              aria-label="Stage name"
              aria-invalid={nameError ? true : undefined}
              value={name}
              maxLength={200}
              autoFocus
              placeholder="Stage name"
              onKeyDown={(event) => {
                if (event.key === "Escape") setAdding(false);
              }}
              onChange={(event) => {
                setName(event.target.value);
                setNameError(undefined);
                if (add.isError) add.reset();
              }}
            />
            <button
              type="submit"
              className="btn btn-secondary"
              disabled={add.isPending}
              data-busy={add.isPending || undefined}
            >
              {add.isPending ? "Adding" : "Add"}
            </button>
            {(nameError || add.isError) && (
              <p role="alert" className="stage-add-error">
                {nameError ?? writeErrorText(add.error)}
              </p>
            )}
          </form>
        ) : (
          <button type="button" className="stage stage-new k3" onClick={() => setAdding(true)}>
            + Add stage
          </button>
        ))}
    </section>
  );
}
