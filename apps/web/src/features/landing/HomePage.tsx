import { lazy, Suspense } from "react";
import { BootScreen } from "../../components/BootScreen";
import { HOME_TITLE, useFullTitle } from "../../lib/document-title";
import { useDelayed } from "../../lib/use-delayed";
import { useForgetLastPerson } from "../auth/guards";
import { useSession } from "../auth/session";

// Its own file in the build: a person who goes straight to the app never downloads it.
const LandingPage = lazy(async () => ({ default: (await import("./LandingPage")).LandingPage }));

// "/" is the landing page for everybody. The session only decides which buttons it has.
// The way into the app is /w (APP_HOME).
export function HomePage() {
  const session = useSession();
  // Give the check a moment, so that the buttons do not change under the pointer of a signed-in
  // person. After that the page shows without an answer: it must not wait for a slow or dead API.
  const slow = useDelayed(session.isPending, 400);
  useForgetLastPerson(session.data === null);
  useFullTitle(HOME_TITLE);

  if (session.isPending && !slow) return <BootScreen />;
  return (
    <Suspense fallback={<BootScreen />}>
      <LandingPage user={session.data ?? null} />
    </Suspense>
  );
}
