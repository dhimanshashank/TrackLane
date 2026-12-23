import { useCallback, useState } from "react";
import type { EntryKind } from "../api/work-items";

// What a person is writing in the composer. It lives in this tab (sessionStorage), so a lost
// connection or an ended session never throws it away. It is not a saved entry: it is only a copy
// on this device, until the server accepts it.
export type Draft = { kind: EntryKind; body: string };

const key = (workspaceId: string, number: number) => `tl-draft:${workspaceId}:${number}`;
const KINDS: readonly string[] = ["progress", "decision", "blocker", "context"];

export function readDraft(workspaceId: string, number: number): Draft {
  try {
    const raw = sessionStorage.getItem(key(workspaceId, number));
    if (raw) {
      const value: unknown = JSON.parse(raw);
      if (typeof value === "object" && value !== null) {
        const { kind, body } = value as Record<string, unknown>;
        if (typeof kind === "string" && KINDS.includes(kind) && typeof body === "string") {
          return { kind: kind as EntryKind, body };
        }
      }
    }
  } catch {
    // Storage blocked, or a broken value: start with an empty draft.
  }
  return { kind: "progress", body: "" };
}

function writeDraft(workspaceId: string, number: number, draft: Draft) {
  try {
    // An empty box with the first kind is the same as no draft.
    if (draft.body === "" && draft.kind === "progress") {
      sessionStorage.removeItem(key(workspaceId, number));
    } else {
      sessionStorage.setItem(key(workspaceId, number), JSON.stringify(draft));
    }
  } catch {
    // The text still lives on the screen. It only does not survive a reload.
  }
}

export function useDraft(workspaceId: string, number: number) {
  const [draft, setDraft] = useState(() => readDraft(workspaceId, number));

  const update = useCallback(
    (patch: Partial<Draft>) =>
      setDraft((current) => {
        const next = { ...current, ...patch };
        writeDraft(workspaceId, number, next);
        return next;
      }),
    [workspaceId, number],
  );

  // After the server accepted the entry. The kind stays: the next entry is often the same kind.
  const clear = useCallback(() => update({ body: "" }), [update]);

  return {
    ...draft,
    setKind: (kind: EntryKind) => update({ kind }),
    setBody: (body: string) => update({ body }),
    clear,
  };
}
