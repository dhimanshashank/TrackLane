import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { ItemStatus } from "../../api/work-items";
import { STATUS_LABEL } from "./helpers";

type Props = {
  status: ItemStatus;
  // The position of the open round, if there is one. "Done" closes it, and the menu says so.
  openRound: number | undefined;
  pending: boolean;
  onChange: (status: ItemStatus) => void;
};

const ORDER = ["in_progress", "blocked", "done"] as const satisfies readonly ItemStatus[];

// One plain sentence per choice: what it does. "Done" and "Reopen" have effects on the rounds,
// and the API does not undo them (leaving "done" does not reopen the round).
function hint(option: ItemStatus, current: ItemStatus, openRound: number | undefined) {
  if (option === "done") {
    return openRound === undefined
      ? "The work is finished."
      : `Finishes the work. Closes round ${openRound}.`;
  }
  if (option === "blocked") return "Waiting on something. Log a blocker to say what.";
  return current === "done"
    ? "Opens the item again. Start a new round to add work."
    : "The work is going on.";
}

// A menu button: the button shows the status now, the menu lists all three. Arrow keys move,
// Enter or Space picks, Escape closes and gives the focus back to the button.
export function StatusMenu({ status, openRound, pending, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  // The menu opens on the status that is set now, so Enter right away changes nothing.
  useEffect(() => {
    if (open) itemRefs.current[ORDER.indexOf(status)]?.focus();
  }, [open, status]);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }

  function pick(next: ItemStatus) {
    close(true);
    if (next !== status) onChange(next);
  }

  function move(step: number) {
    const at = itemRefs.current.findIndex((el) => el === document.activeElement);
    const next = (at + step + ORDER.length) % ORDER.length;
    itemRefs.current[next]?.focus();
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        return move(1);
      case "ArrowUp":
        event.preventDefault();
        return move(-1);
      case "Home":
        event.preventDefault();
        return itemRefs.current[0]?.focus();
      case "End":
        event.preventDefault();
        return itemRefs.current[ORDER.length - 1]?.focus();
      case "Escape":
        event.preventDefault();
        return close(true);
      case "Tab":
        return close(false);
    }
  }

  return (
    <div className="status-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="status-trigger"
        data-status={status}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Status: ${STATUS_LABEL[status]}. Change status`}
        // aria-disabled, not disabled: a disabled button drops the focus, and a keyboard user
        // would land on the page body after every change.
        aria-disabled={pending || undefined}
        data-busy={pending || undefined}
        onClick={() => !pending && setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open && !pending) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <i className="status-dot" data-status={status} aria-hidden="true" />
        {pending ? "Saving" : STATUS_LABEL[status]}
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M2 4l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Change status"
          className="status-list"
          onKeyDown={onMenuKeyDown}
        >
          {ORDER.map((option, index) => (
            <button
              key={option}
              ref={(el) => {
                itemRefs.current[index] = el;
              }}
              type="button"
              role="menuitemradio"
              aria-checked={option === status}
              className="status-option"
              onClick={() => pick(option)}
            >
              <i className="status-dot" data-status={option} aria-hidden="true" />
              <span className="status-option-text">
                <span>{STATUS_LABEL[option]}</span>
                <span className="k3">{hint(option, status, openRound)}</span>
              </span>
              {option === status && (
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path
                    d="M3 7.5l2.6 2.6L11 4.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                  />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
