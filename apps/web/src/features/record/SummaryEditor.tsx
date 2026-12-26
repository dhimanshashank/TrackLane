import { useState, type FormEvent } from "react";
import type { Round } from "../../api/record";
import { writeErrorText } from "./errors";
import { isOpen } from "./helpers";
import { useEditSummary } from "./queries";

const MAX = 300;

// "Why this round", in one or two sentences. Only the open round can change: a closed round
// is a record.
export function SummaryEditor({
  workspaceId,
  number,
  round,
  editing,
  onEditing,
}: {
  workspaceId: string;
  number: number;
  round: Round;
  editing: boolean;
  onEditing: (editing: boolean) => void;
}) {
  const edit = useEditSummary(workspaceId, number, round.position);
  const [text, setText] = useState(round.summary ?? "");
  const setEditing = onEditing;

  function open() {
    setText(round.summary ?? "");
    edit.reset();
    setEditing(true);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (edit.isPending) return;
    const value = text.trim();
    // No change, no request.
    if (value === (round.summary ?? "")) return setEditing(false);
    edit.mutate(value === "" ? null : value, { onSuccess: () => setEditing(false) });
  }

  return (
    <section className="brief" aria-label={`Round ${round.position} summary`}>
      <div className="brief-head">
        <h2 className="k3">{isOpen(round) ? "Now" : `Round ${round.position}`}</h2>
        {isOpen(round) && !editing && (
          <button type="button" className="link-button" onClick={open}>
            Edit summary
          </button>
        )}
      </div>
      {editing ? (
        <form className="entry-edit" onSubmit={submit} noValidate>
          <textarea
            className="input textarea"
            aria-label="Round summary"
            rows={2}
            maxLength={MAX}
            autoFocus
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              if (edit.isError) edit.reset();
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") setEditing(false);
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          {edit.isError && <p role="alert">{writeErrorText(edit.error)}</p>}
          <div className="panel-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={edit.isPending}
              data-busy={edit.isPending || undefined}
            >
              {edit.isPending ? "Saving" : "Save"}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(false)}>
              Cancel
            </button>
            <span className="k3 tl-mono">
              {text.length}/{MAX}
            </span>
          </div>
        </form>
      ) : (
        <p>{round.summary}</p>
      )}
    </section>
  );
}
