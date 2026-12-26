import { useEffect } from "react";
import { Link, useRouteError } from "react-router";
import { Main } from "../components/Main";

// Shown when a screen throws while it draws. Without it, React Router shows its own plain
// error page. A failed request is not this: the screens handle those themselves.
export function CrashPage() {
  const error = useRouteError();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Main className="boot">
      <h1>Something broke</h1>
      <p className="k2">This screen could not be drawn. Your data is safe.</p>
      <p>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => window.location.reload()}
        >
          Reload the page
        </button>{" "}
        <Link to="/">Back to the start</Link>
      </p>
    </Main>
  );
}
