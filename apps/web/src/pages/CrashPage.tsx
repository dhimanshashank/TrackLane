import { useEffect } from "react";
import { Link, useRouteError } from "react-router";
import { DeadEnd } from "../components/DeadEnd";

// Shown when a screen throws while it draws. Without it, React Router shows its own plain
// error page. A failed request is not this: the screens handle those themselves.
export function CrashPage() {
  const error = useRouteError();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <DeadEnd
      title="Something broke"
      actions={
        <>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            Reload the page
          </button>
          <Link className="btn btn-secondary" to="/">
            Go to the home page
          </Link>
        </>
      }
    >
      <p className="k2">This screen could not be drawn. Your data is safe.</p>
    </DeadEnd>
  );
}
