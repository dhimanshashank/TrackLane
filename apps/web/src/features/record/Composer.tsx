import { useState, type FormEvent, type KeyboardEvent } from "react";
import type { Round } from "../../api/record";
import type { EntryKind } from "../../api/work-items";
import { ENTRY_KIND, ENTRY_KINDS, isOpen, nextStage } from "./helpers";
import { writeErrorText } from "./errors";
import { useAddEntry } from "./queries";

type Props = {
  workspaceId: string;
  number: number;
  selected: Round;
  open: Round | undefined;
  nextPosition: number;
  onGoToRound: (position: number) => void;
  onStartRound: () => void;
};

// A new entry always goes to the open round. A closed round is a record: it cannot take more.
export function Composer({
  workspaceId,
  number,
  selected,
  open,
  nextPosition,
  onGoToRound,
  onStartRound,
}: Props) {
  const add = useAddEntry(workspaceId, number);
  const [kind, setKind] = useState<EntryKind>("progress");
  const [body, setBody] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(false);

  if (!isOpen(selected)) {
    return (
      <div className="composer-locked">
        {open ? (
          <>
            <p className="k2">
              Round {selected.position} is closed. New entries go to round {open.position}.
            </p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onGoToRound(open.position)}
            >
              Go to round {open.position}
            </button>
          </>
        ) : (
          <>
            <p className="k2">This item has no open round.</p>
            <button type="button" className="btn btn-secondary" onClick={onStartRound}>
              Start round {nextPosition}
            </button>
          </>
        )}
      </div>
    );
  }

  const blockable = kind === "blocker" ? nextStage(selected) : undefined;
  const trimmed = body.trim();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A second submit while the first one runs must not log the same text twice.
    if (!trimmed || add.isPending) return;
    add.mutate(
      {
        kind,
        body: trimmed,
        ...(blockable && alsoBlock ? { blocked_stage_id: blockable.id } : {}),
      },
      {
        onSuccess: () => {
          setBody("");
          setAlsoBlock(false);
        },
      },
    );
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <form className="composer" onSubmit={submit}>
      <div className="composer-kinds" role="group" aria-label="Kind of entry">
        {ENTRY_KINDS.map((id) => (
          <button
            key={id}
            type="button"
            className="feed-filter"
            aria-pressed={id === kind}
            onClick={() => setKind(id)}
          >
            {ENTRY_KIND[id].label}
          </button>
        ))}
      </div>
      <textarea
        className="input textarea composer-text"
        aria-label="Write an entry"
        rows={3}
        maxLength={20000}
        value={body}
        placeholder={ENTRY_KIND[kind].hint}
        onKeyDown={onKeyDown}
        onChange={(event) => {
          setBody(event.target.value);
          if (add.isError) add.reset();
        }}
      />
      {add.isError && <p role="alert">{writeErrorText(add.error)}</p>}
      <div className="composer-foot">
        {blockable ? (
          <label className="k2 composer-check">
            <input
              type="checkbox"
              checked={alsoBlock}
              onChange={(event) => setAlsoBlock(event.target.checked)}
            />
            Also mark “{blockable.name}” as blocked
          </label>
        ) : (
          <span className="k3">Cmd or Ctrl and Enter to log</span>
        )}
        <button type="submit" className="btn btn-secondary" disabled={!trimmed || add.isPending}>
          {add.isPending ? "Logging" : "Log entry"}
        </button>
      </div>
    </form>
  );
}
