import { useEffect } from "react";

const BASE = "Tracklane";

// Sets the tab title while the screen is shown, and puts the base title back when it goes away.
// undefined means "not known yet": the title stays as it is.
export function useDocumentTitle(title: string | undefined) {
  useEffect(() => {
    if (title === undefined) return;
    document.title = `${title} · ${BASE}`;
    return () => {
      document.title = BASE;
    };
  }, [title]);
}
