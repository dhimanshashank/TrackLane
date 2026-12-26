import { useEffect, useRef } from "react";

type Props = {
  itemKey: string;
  openRound: number | undefined;
  unfinished: number;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

// Done closes the open round, and leaving "done" does not open it again. So it asks first.
export function DonePanel({ itemKey, openRound, unfinished, pending, onConfirm, onCancel }: Props) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Not the confirm button: Enter by habit must not finish the work.
  useEffect(() => cancelRef.current?.focus(), []);

  return (
    <section
      className="confirm-panel"
      role="group"
      aria-label={`Mark ${itemKey} done`}
      onKeyDown={(event) => event.key === "Escape" && onCancel()}
    >
      <h2>Mark {itemKey} done?</h2>
      <p className="k2">
        {openRound === undefined
          ? "The work is finished."
          : `Round ${openRound} closes with it and stays readable.`}
        {unfinished > 0 &&
          ` ${unfinished} ${unfinished === 1 ? "stage is" : "stages are"} not done yet.`}
      </p>
      <div className="panel-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={pending}
          data-busy={pending || undefined}
          onClick={onConfirm}
        >
          {pending
            ? "Saving"
            : openRound === undefined
              ? "Mark done"
              : "Close the round and finish"}
        </button>
        <button ref={cancelRef} type="button" className="btn btn-secondary" onClick={onCancel}>
          Not yet
        </button>
      </div>
    </section>
  );
}
