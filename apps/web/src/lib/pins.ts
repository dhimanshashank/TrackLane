import { useSyncExternalStore } from "react";
import type { IterationType } from "../api/work-items";

// Items the person keeps one click away in the sidebar. Kept in this browser, per workspace:
// the API has no pins yet, and a pin is a convenience, not part of the record.
export type Pin = { number: number; key: string; title: string; type: IterationType | null };

export const MAX_PINS = 5;

const storageKey = (workspaceId: string) => `tl-pins:${workspaceId}`;

function isPin(value: unknown): value is Pin {
  if (typeof value !== "object" || value === null) return false;
  const pin = value as Record<string, unknown>;
  return (
    typeof pin.number === "number" &&
    typeof pin.key === "string" &&
    typeof pin.title === "string" &&
    (pin.type === null || typeof pin.type === "string")
  );
}

function read(workspaceId: string): Pin[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(workspaceId)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isPin).slice(0, MAX_PINS) : [];
  } catch {
    // Blocked storage or a broken value: no pins.
    return [];
  }
}

const cache = new Map<string, Pin[]>();
const listeners = new Set<() => void>();

function get(workspaceId: string): Pin[] {
  let pins = cache.get(workspaceId);
  if (!pins) {
    pins = read(workspaceId);
    cache.set(workspaceId, pins);
  }
  return pins;
}

function save(workspaceId: string, pins: Pin[]) {
  cache.set(workspaceId, pins);
  try {
    localStorage.setItem(storageKey(workspaceId), JSON.stringify(pins));
  } catch {
    // The pins still show until the page closes.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePins(workspaceId: string) {
  // The same array until a change, so React does not render again for nothing.
  const pins = useSyncExternalStore(subscribe, () => get(workspaceId));

  return {
    pins,
    full: pins.length >= MAX_PINS,
    isPinned: (number: number) => pins.some((pin) => pin.number === number),
    pin(entry: Pin) {
      const current = get(workspaceId);
      if (current.some((pin) => pin.number === entry.number) || current.length >= MAX_PINS) return;
      save(workspaceId, [...current, entry]);
    },
    unpin(number: number) {
      save(
        workspaceId,
        get(workspaceId).filter((pin) => pin.number !== number),
      );
    },
    // The title and the round type change after a pin was made. A visit to the item renews them.
    refresh(entry: Pin) {
      const current = get(workspaceId);
      const old = current.find((pin) => pin.number === entry.number);
      if (!old || (old.key === entry.key && old.title === entry.title && old.type === entry.type)) {
        return;
      }
      save(
        workspaceId,
        current.map((pin) => (pin.number === entry.number ? entry : pin)),
      );
    },
  };
}

// For tests: forget what was read, so the next read comes from storage.
export function resetPinsCache() {
  cache.clear();
  listeners.forEach((listener) => listener());
}
