import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate, Outlet, useLocation, useSearchParams } from "react-router";
import { ConnectionLost } from "../../components/ConnectionLost";
import { Message } from "../../components/Message";
import { APP_HOME, safeNext } from "./safe-next";
import { SESSION_ENDED_KEY, SESSION_KEY, WELCOME_KEY, useSession } from "./session";

// Layout route: everything inside needs a signed-in person.
export function RequireAuth() {
  const session = useSession();
  const client = useQueryClient();
  const location = useLocation();

  if (session.isPending) return <Message>Loading</Message>;

  // A failed check (for example the API is down) is not the same as "signed out".
  // Sending the person to the sign-in page would be wrong and confusing.
  if (session.isError) {
    return (
      <ConnectionLost text="We could not check your session." onRetry={() => session.refetch()} />
    );
  }

  if (!session.data) {
    // After an expired session the person comes back to the same page. After a sign-out they
    // do not: the next person who signs in may not own this page.
    const ended = client.getQueryData(SESSION_ENDED_KEY);
    // A demo visitor chose "Create your own account": the sign-out goes straight to sign-up.
    if (ended === "signup") return <Navigate to="/signup" replace />;
    const endedByUser = ended === true;
    const here = location.pathname + location.search;
    // APP_HOME is where a sign-in goes anyway.
    const search = here === APP_HOME || endedByUser ? "" : `?next=${encodeURIComponent(here)}`;
    return <Navigate to={{ pathname: "/signin", search }} replace />;
  }

  return <Outlet />;
}

// Nobody is signed in, so the next person must not see the data of the last one.
// It runs on the pages for signed-out people, after the app screens have unmounted. If it ran
// earlier, a screen that is still mounted would fetch its removed query again.
export function useForgetLastPerson(signedOut: boolean) {
  const client = useQueryClient();
  useEffect(() => {
    if (signedOut) {
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION_KEY[0] });
    }
  }, [signedOut, client]);
}

// Layout route: the sign-in and sign-up pages. A signed-in person has no use for them.
// This is also where the redirect after a successful sign-in happens: one place only.
export function GuestOnly() {
  const session = useSession();
  const client = useQueryClient();
  const [params] = useSearchParams();

  useForgetLastPerson(session.data === null);

  if (session.isPending) return <Message>Loading</Message>;
  if (session.data) {
    // A new account sees the workspace step once, and carries ?next on to it.
    if (client.getQueryData(WELCOME_KEY) === true) {
      const next = params.get("next");
      const search = next ? `?next=${encodeURIComponent(next)}` : "";
      return <Navigate to={{ pathname: "/welcome", search }} replace />;
    }
    return <Navigate to={safeNext(params.get("next"))} replace />;
  }

  return <Outlet />;
}
