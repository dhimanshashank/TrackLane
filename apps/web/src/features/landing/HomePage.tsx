import { lazy, Suspense } from "react";
import { useDelayed } from "../../lib/use-delayed";
import { useForgetLastPerson } from "../auth/guards";
import { useSession } from "../auth/session";
import { WorkspaceRedirect } from "../shell/WorkspaceRedirect";

// Its own file in the build: a signed-in person never downloads the landing page.
const LandingPage = lazy(async () => ({ default: (await import("./LandingPage")).LandingPage }));

// "/" is two things: the landing page for a visitor, and the way into the app for a person with
// a session. It is outside RequireAuth, because here "signed out" is not a problem.
export function HomePage() {
  const session = useSession();
  // Give the check a moment, so that a signed-in person does not see the landing page flash by.
  // After that the page shows without an answer: it must not wait for a slow or dead API.
  const slow = useDelayed(session.isPending, 400);
  useForgetLastPerson(session.data === null);

  if (session.data) return <WorkspaceRedirect />;
  if (session.isPending && !slow) return null;
  return (
    <Suspense fallback={null}>
      <LandingPage />
    </Suspense>
  );
}
