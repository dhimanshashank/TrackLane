import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate, Outlet, useLocation, useSearchParams } from "react-router";
import { safeNext } from "./safe-next";
import { SESSION_KEY, useSession } from "./session";

function Message({ children }: { children: React.ReactNode }) {
  return (
    <main className="boot">
      <p role="status">{children}</p>
    </main>
  );
}

// Layout route: everything inside needs a signed-in person.
export function RequireAuth() {
  const session = useSession();
  const location = useLocation();

  if (session.isPending) return <Message>Loading</Message>;

  // A failed check (for example the API is down) is not the same as "signed out".
  // Sending the person to the sign-in page would be wrong and confusing.
  if (session.isError) {
    return (
      <main className="boot">
        <h1>Connection lost</h1>
        <p>We could not check your session.</p>
        <p>
          <button type="button" className="btn btn-secondary" onClick={() => session.refetch()}>
            Retry
          </button>
        </p>
      </main>
    );
  }

  if (!session.data) {
    const here = location.pathname + location.search;
    const search = here === "/" ? "" : `?next=${encodeURIComponent(here)}`;
    return <Navigate to={{ pathname: "/signin", search }} replace />;
  }

  return <Outlet />;
}

// Layout route: the sign-in and sign-up pages. A signed-in person has no use for them.
// This is also where the redirect after a successful sign-in happens: one place only.
export function GuestOnly() {
  const session = useSession();
  const client = useQueryClient();
  const [params] = useSearchParams();

  const signedOut = session.data === null;
  useEffect(() => {
    // Nobody is signed in, so the next person must not see the data of the last one.
    // This runs after the app screens have unmounted. If it ran earlier, a screen that is
    // still mounted would fetch its removed query again.
    if (signedOut) {
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION_KEY[0] });
    }
  }, [signedOut, client]);

  if (session.isPending) return <Message>Loading</Message>;
  if (session.data) return <Navigate to={safeNext(params.get("next"))} replace />;

  return <Outlet />;
}
