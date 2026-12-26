import { lazy, Suspense } from "react";
import { BootScreen } from "../../components/BootScreen";
import { HOME_TITLE, useFullTitle } from "../../lib/document-title";
import { useForgetLastPerson } from "../auth/guards";
import { useSession } from "../auth/session";

// Its own file in the build: a person who goes straight to the app never downloads it.
const LandingPage = lazy(async () => ({ default: (await import("./LandingPage")).LandingPage }));

// "/" is the landing page for everybody. The session only decides which buttons it has, so the page
// does not wait for it: the API can be slow, asleep or down.
// The way into the app is /w (APP_HOME).
export function HomePage() {
  const session = useSession();
  useForgetLastPerson(session.data === null);
  useFullTitle(HOME_TITLE);

  return (
    <Suspense fallback={<BootScreen />}>
      <LandingPage user={session.data ?? null} />
    </Suspense>
  );
}
