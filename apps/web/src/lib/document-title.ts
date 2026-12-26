import { useEffect } from "react";

const BASE = "TrackLane";
// The landing page: what a search result and a browser tab show for "/".
export const HOME_TITLE = "TrackLane: a work record for developers";

export const pageTitle = (title: string) => `${title} · ${BASE}`;

// Sets the tab title while the screen is shown, and puts the base title back when it goes away.
// undefined means "not known yet": the title stays as it is.
export function useDocumentTitle(title: string | undefined) {
  useFullTitle(title === undefined ? undefined : pageTitle(title));
}

export function useFullTitle(title: string | undefined) {
  useEffect(() => {
    if (title === undefined) return;
    document.title = title;
    return () => {
      document.title = BASE;
    };
  }, [title]);
}
