import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router";
import type { Workspace } from "../../api/auth";
import { fetchItems } from "../../api/work-items";
import { useTheme } from "../../lib/theme";
import { useDelayed } from "../../lib/use-delayed";
import { tabPath } from "../items/helpers";
import { filterRows, type PaletteRow } from "./filter-rows";

type Props = { workspace: Workspace; open: boolean; onClose: () => void; onNew: () => void };

// A native <dialog>, like the new item drawer: the browser traps the focus, closes it on Escape
// and puts the focus back. The API has no search yet, so this searches the active items (the
// first 100) and the commands. The items load only while the palette is open.
export function Palette({ workspace, open, onClose, onNew }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const [theme, toggleTheme] = useTheme();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  // Under ["workspace", id], so every write refreshes it like the list.
  const items = useQuery({
    queryKey: ["workspace", workspace.id, "palette"],
    queryFn: ({ signal }) => fetchItems(workspace.id, "active", undefined, signal, 100),
    enabled: open,
  });
  const loadingItems = useDelayed(items.isLoading);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setQuery("");
      setActive(0);
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const rows = useMemo(() => {
    // Close first, then act: the dialog must not stay open over the next screen.
    const go = (path: string) => () => {
      onClose();
      navigate(path);
    };
    const commands: PaletteRow[] = [
      {
        id: "new",
        label: "New work item",
        hint: "Action",
        keywords: "create add",
        run: () => {
          onClose();
          onNew();
        },
      },
      {
        id: "active",
        label: "Active work",
        hint: "Go to",
        keywords: "list",
        run: go(tabPath(workspace.id, "active")),
      },
      {
        id: "blocked",
        label: "Blocked",
        hint: "Go to",
        keywords: "stuck",
        run: go(tabPath(workspace.id, "blocked")),
      },
      {
        id: "done",
        label: "Done recently",
        hint: "Go to",
        keywords: "finished",
        run: go(tabPath(workspace.id, "done")),
      },
      {
        id: "profile",
        label: "Your profile",
        hint: "Go to",
        keywords: "account me",
        run: go(`/w/${workspace.id}/profile`),
      },
      {
        id: "settings",
        label: "Open settings",
        hint: "Go to",
        keywords: "account password preferences",
        run: go(`/w/${workspace.id}/settings`),
      },
      {
        id: "theme",
        label: theme === "dark" ? "Switch to light theme" : "Switch to dark theme",
        hint: "Action",
        keywords: "dark light",
        run: () => {
          onClose();
          toggleTheme();
        },
      },
    ];
    const found: PaletteRow[] = (items.data?.items ?? []).map((row) => ({
      id: row.id,
      label: `${row.key}  ${row.title}`,
      hint: "Item",
      keywords: "",
      run: go(`/w/${workspace.id}/items/${row.number}`),
    }));
    return filterRows([...commands, ...found], query);
  }, [items.data, query, theme, workspace.id, navigate, onClose, onNew, toggleTheme]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, rows.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      rows[active]?.run();
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="palette"
      aria-label="Search and commands"
      onClose={onClose} // Escape fires "close"
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <input
        className="palette-input"
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={rows[active] ? `pal-${rows[active].id}` : undefined}
        aria-label="Search"
        placeholder="Go to an item or run a command"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      <ul id="palette-list" role="listbox" aria-label="Results" className="palette-list">
        {rows.map((row, index) => (
          <li
            key={row.id}
            id={`pal-${row.id}`}
            role="option"
            aria-selected={index === active}
            className="palette-row"
            onMouseEnter={() => setActive(index)}
            onClick={row.run}
          >
            <span>{row.label}</span>
            <span className="k3">{row.hint}</span>
          </li>
        ))}
        {loadingItems && (
          <li className="palette-empty k3" role="presentation">
            <span role="status">Loading your items</span>
          </li>
        )}
        {rows.length === 0 && !items.isLoading && (
          <li className="palette-empty k3">Nothing matches “{query}”.</li>
        )}
      </ul>
    </dialog>
  );
}
