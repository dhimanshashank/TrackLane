import { Link } from "react-router";

export function NotFound() {
  return (
    <main className="boot">
      <h1>Page not found</h1>
      <p>
        <Link to="/">Back to the start</Link>
      </p>
    </main>
  );
}
