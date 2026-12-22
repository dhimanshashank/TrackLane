import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type MenuEntry =
  | {
      kind: "item";
      id: string;
      label: ReactNode;
      hint?: ReactNode;
      // Set (true or false): a radio item that shows a tick. Left out: a plain item.
      checked?: boolean;
      onSelect: () => void;
    }
  | { kind: "heading"; id: string; text: string }
  | { kind: "separator"; id: string };

type Props = {
  // Names the menu for a screen reader.
  label: string;
  entries: MenuEntry[];
  // The trigger button: its class, its accessible name and what it shows.
  triggerClassName: string;
  triggerLabel: string;
  triggerTip?: string;
  children: ReactNode;
  placement?: "down" | "up";
  className?: string;
};

// A menu button for the shell. Arrow keys move, Enter or Space picks, Escape closes and puts the
// focus back on the button, Tab closes. A click outside closes it. It opens on the item that is
// ticked, or the first one, so Enter at once changes nothing.
export function Menu({
  label,
  entries,
  triggerClassName,
  triggerLabel,
  triggerTip,
  children,
  placement = "down",
  className,
}: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();

  const items = entries.filter((entry) => entry.kind === "item");

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const ticked = items.findIndex((item) => item.checked === true);
    itemRefs.current[Math.max(0, ticked)]?.focus();
    // Only when it opens: a re-render with new entries must not move the focus.
  }, [open]);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }

  function move(step: number) {
    const at = itemRefs.current.findIndex((el) => el === document.activeElement);
    const next = (at + step + items.length) % items.length;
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
        return itemRefs.current[items.length - 1]?.focus();
      case "Escape":
        event.preventDefault();
        return close(true);
      case "Tab":
        return close(false);
    }
  }

  let itemIndex = -1;

  return (
    <div className={className ? `menu-root ${className}` : "menu-root"} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={triggerLabel}
        data-tip={triggerTip}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {children}
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className="menu-list"
          data-placement={placement}
          onKeyDown={onMenuKeyDown}
        >
          {entries.map((entry) => {
            if (entry.kind === "separator") {
              return <div key={entry.id} role="separator" className="menu-separator" />;
            }
            if (entry.kind === "heading") {
              return (
                <p key={entry.id} className="menu-heading k3">
                  {entry.text}
                </p>
              );
            }
            const index = ++itemIndex;
            const radio = entry.checked !== undefined;
            return (
              <button
                key={entry.id}
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                type="button"
                role={radio ? "menuitemradio" : "menuitem"}
                aria-checked={radio ? entry.checked : undefined}
                className="menu-item"
                onClick={() => {
                  close(true);
                  entry.onSelect();
                }}
              >
                <span className="menu-item-text">
                  <span>{entry.label}</span>
                  {entry.hint && <span className="k3 tl-mono">{entry.hint}</span>}
                </span>
                {entry.checked && (
                  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                    <path
                      d="M3.5 8.5l3 3 6-6.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                    />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
