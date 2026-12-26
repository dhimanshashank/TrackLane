import { useSyncExternalStore } from "react";

export type Theme = "dark" | "light";

const KEY = "tl-theme";

export function readTheme(): Theme {
  try {
    const stored = localStorage.getItem(KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // Storage can be blocked. Dark is the default.
  }
  return "dark";
}

// Dark is the default, so the attribute exists for light only (see tokens.css).
export function applyTheme(theme: Theme) {
  if (theme === "light") document.documentElement.dataset.theme = "light";
  else delete document.documentElement.dataset.theme;
}

let current: Theme = readTheme();
const listeners = new Set<() => void>();

export function setTheme(theme: Theme) {
  current = theme;
  applyTheme(theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // The choice still applies until the page closes.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTheme() {
  const theme = useSyncExternalStore(
    subscribe,
    () => current,
    () => "dark" as Theme, // the build has no browser: see src/prerender.tsx
  );
  return [theme, () => setTheme(theme === "dark" ? "light" : "dark")] as const;
}
