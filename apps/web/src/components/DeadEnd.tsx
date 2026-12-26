import { useContext, type ReactNode } from "react";
import { Link } from "react-router";
import { InsideMain, Main } from "./Main";
import { PassRelayMark } from "./PassRelayMark";

// A screen where the way stops: a wrong address, no connection, a crash. It says what happened and
// always gives a way on. As a whole page it has the logo; inside the app shell it does not.
export function DeadEnd({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions: ReactNode;
}) {
  const inside = useContext(InsideMain);

  return (
    <div className={inside ? "dead-end" : "dead-end dead-end-page"}>
      {!inside && (
        <header>
          <Link to="/" className="brand">
            <PassRelayMark />
            tracklane
          </Link>
        </header>
      )}
      <Main className="dead-end-body">
        {/* A line of rounds that stops before the next one. */}
        <svg className="dead-end-line" viewBox="0 0 200 20" aria-hidden="true">
          <path d="M0 10H37M51 10H96" />
          <circle cx="44" cy="10" r="6" />
          <circle cx="103" cy="10" r="6" />
          <path d="M110 10H124" />
          <rect x="172" y="2" width="16" height="16" rx="3" strokeDasharray="3 3" />
        </svg>
        <h1>{title}</h1>
        {children}
        <div className="dead-end-actions">{actions}</div>
      </Main>
    </div>
  );
}
