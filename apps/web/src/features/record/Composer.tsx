import { useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ApiError } from "../../api/client";
import type { useDraft } from "../../lib/drafts";
import type { Round } from "../../api/record";
import type { EntryKind } from "../../api/work-items";
import { ENTRY_KIND, ENTRY_KINDS, isOpen, nextStage } from "./helpers";
import { writeErrorText } from "./errors";
import { GitRefForm } from "./GitRefForm";
import { useAddEntry } from "./queries";

type Props = {
  workspaceId: string;
  number: number;
  selected: Round;
  open: Round | undefined;
  nextPosition: number;
  onGoToRound: (position: number) => void;
  onStartRound: () => void;
  // The text and the kind live in the page, so the empty-round prompts can fill them too.
  draft: ReturnType<typeof useDraft>;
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
  draft,
}: Props) {
  const add = useAddEntry(workspaceId, number);
  const { kind, body, setKind, setBody, clear } = draft;
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [adding, setAdding] = useState(false);
  // One row until the person starts. It then stays open: closing when the focus leaves would move
  // the page under the pointer.
  const [started, setStarted] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  // At the end of the page the open box can be under the edge of the window. Once now, and once
  // when it has its full height.
  const reveal = () => boxRef.current?.scrollIntoView?.({ block: "nearest" });
  useLayoutEffect(() => {
    if (started) reveal();
  }, [started, adding]);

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

  // A draft that came back shows in full.
  const compact = !started && body === "";
  const next = kind === "blocker" ? nextStage(selected) : undefined;
  const blockable = next?.status === "blocked" ? undefined : next;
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
          clear();
          setAlsoBlock(false);
        },
      },
    );
  }

  function pickKind(id: EntryKind) {
    setKind(id);
    textRef.current?.focus();
  }

  function retry() {
    add.reset();
    textRef.current?.form?.requestSubmit();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // 1 to 4 pick the kind while the box is empty. With text in the box, a digit is just a digit.
    const digit = /^[1-4]$/.test(event.key) ? Number(event.key) : 0;
    if (digit && body === "" && !event.altKey && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      const id = ENTRY_KINDS[digit - 1];
      if (id) setKind(id);
      return;
    }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <div
      ref={boxRef}
      className="composer"
      data-compact={compact || undefined}
      onAnimationEnd={reveal}
    >
      <div className="composer-kinds" role="group" aria-label="Kind of entry">
        {ENTRY_KINDS.map((id, index) => (
          <button
            key={id}
            type="button"
            className="feed-filter"
            aria-pressed={id === kind}
            aria-keyshortcuts={String(index + 1)}
            onClick={() => pickKind(id)}
          >
            <span className="tl-mono k3 kind-key" aria-hidden="true">
              {index + 1}
            </span>
            {ENTRY_KIND[id].label}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="feed-filter composer-plus"
        aria-expanded={adding}
        onClick={() => {
          setStarted(true);
          setAdding((value) => !value);
        }}
      >
        + Commit or MR
      </button>
      {adding && (
        <GitRefForm
          workspaceId={workspaceId}
          number={number}
          repoHint={selected.git_refs.find((ref) => ref.kind === "branch")?.repo}
          onClose={() => setAdding(false)}
        />
      )}
      {/* Next to the reference form, not around it: HTML does not allow a form inside a form, and
          the inner one would reload the page. */}
      <form className="composer-entry" onSubmit={submit}>
        <textarea
          ref={textRef}
          className="input textarea composer-text"
          id="composer-text"
          aria-label="Write an entry"
          rows={compact ? 1 : 3}
          maxLength={20000}
          value={body}
          placeholder={ENTRY_KIND[kind].hint}
          // Not on the whole box: a button must not move between press and release.
          onFocus={() => setStarted(true)}
          onKeyDown={onKeyDown}
          onChange={(event) => {
            setBody(event.target.value);
            if (add.isError) add.reset();
          }}
        />
        {add.isError &&
          (add.error instanceof ApiError && add.error.code === "NETWORK" ? (
            <div className="kept" role="alert">
              <p>
                <strong>Connection lost while writing</strong>
              </p>
              <p className="k2">
                What you wrote is kept in this tab. It is not saved on the server yet.
              </p>
              <button type="button" className="btn btn-secondary" onClick={retry}>
                Try again
              </button>
            </div>
          ) : (
            <p role="alert">{writeErrorText(add.error)}</p>
          ))}
        <div className="composer-foot">
          {compact ? null : blockable ? (
            <label className="k2 composer-check">
              <input
                type="checkbox"
                checked={alsoBlock}
                onChange={(event) => setAlsoBlock(event.target.checked)}
              />
              Also mark “{blockable.name}” as blocked
            </label>
          ) : (
            <span className="k3">Cmd or Ctrl and Enter to log. 1 to 4 pick the kind.</span>
          )}
          <button
            type="submit"
            className="btn btn-secondary"
            disabled={!trimmed || add.isPending}
            data-busy={add.isPending || undefined}
          >
            {add.isPending ? "Logging" : "Log entry"}
          </button>
        </div>
      </form>
    </div>
  );
}
