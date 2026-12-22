import { useSyncExternalStore } from "react";

// "Collapsed" keeps the icons and the item keys. It belongs to the device, like the theme.
const KEY = "tl-sidebar";

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "slim";
  } catch {
    return false;
  }
}

let slim = read();
const listeners = new Set<() => void>();

export function setSlim(value: boolean) {
  slim = value;
  try {
    localStorage.setItem(KEY, value ? "slim" : "full");
  } catch {
    // The choice still applies until the page closes.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSidebarSlim() {
  const value = useSyncExternalStore(subscribe, () => slim);
  return [value, () => setSlim(!value)] as const;
}

// For tests: read the stored value again.
export function resetSidebarFromStorage() {
  slim = read();
  listeners.forEach((listener) => listener());
}
