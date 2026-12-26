import { Link } from "react-router";
import { Main } from "../components/Main";

// home: where "Back to the start" goes. Inside the app that is the app, not the landing page.
export function NotFound({ home = "/" }: { home?: string }) {
  return (
    <Main className="boot">
      <h1>Page not found</h1>
      <p>
        <Link to={home}>Back to the start</Link>
      </p>
    </Main>
  );
}
