import "../../styles/landing.css";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { User } from "../../api/auth";
import { PassRelayMark } from "../../components/PassRelayMark";
import { CONTACT_EMAIL } from "../../lib/contact";
import { isDemoUser } from "../../lib/demo";
import { useTheme } from "../../lib/theme";
import { Banner } from "../auth/Banner";
import { demoProblem } from "../auth/demo-problem";
import { APP_HOME } from "../auth/safe-next";
import { useStartDemo } from "../auth/session";
import { AgentBoundary } from "./AgentBoundary";
import { MAKER_URL, PROOF, REPO_URL, ROADMAP, SECTIONS } from "./content";
import { HeroRecord } from "./HeroRecord";
import { Lineage } from "./Lineage";
import { Walkthrough } from "./Walkthrough";

// The public page at "/" (see HomePage). It asks the API for nothing until the visitor opens the
// demo. user: null for a signed-out visitor, and also when we could not find out.
export function LandingPage({ user }: { user: User | null }) {
  const navigate = useNavigate();
  // One mutation for the three demo buttons, so two clicks cannot open two demos. Only the button
  // that was clicked says that it is busy.
  const demo = useStartDemo();
  const [clicked, setClicked] = useState<string | null>(null);
  const problem = demo.isError ? demoProblem(demo.error) : null;
  const [theme, toggleTheme] = useTheme();
  const themeLabel = theme === "light" ? "Use dark theme" : "Use light theme";

  useEffect(() => {
    // The page draws after the browser has looked for the #section of a shared link.
    if (location.hash.length > 1) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }
    // The next screen starts at its top, not at the scroll position of this long page.
    return () => {
      document.documentElement.scrollTop = 0;
    };
  }, []);

  // A signed-in person gets the way back into the app instead. Starting a demo would replace
  // their session with the one of a sandbox.
  const mainButton = (place: string, className = "") =>
    user ? (
      <Link className={`btn btn-primary ${className}`} to={APP_HOME}>
        {isDemoUser(user) ? "Return to the demo" : "Open your workspace"}
      </Link>
    ) : (
      <button
        type="button"
        className={`btn btn-primary ${className}`}
        disabled={demo.isPending}
        data-busy={(demo.isPending && clicked === place) || undefined}
        aria-label={place === "top" && !demo.isPending ? "Open the live demo" : undefined}
        onClick={() => {
          setClicked(place);
          demo.mutate(undefined, { onSuccess: () => void navigate(APP_HOME) });
        }}
      >
        {demo.isPending && clicked === place ? (
          "Opening the demo"
        ) : place === "top" ? (
          <>
            <span className="lp-long">Open the live demo</span>
            <span className="lp-short">Live demo</span>
          </>
        ) : (
          "Open the live demo"
        )}
      </button>
    );

  return (
    <div className="lp" id="top">
      <header className="lp-top">
        <div className="lp-w lp-bar">
          <a href="#top" className="brand">
            <PassRelayMark />
            tracklane
          </a>
          <nav aria-label="Page" className="lp-wide">
            {SECTIONS.map(({ id, name }) => (
              <a key={id} href={`#${id}`}>
                {name}
              </a>
            ))}
          </nav>
          <div className="lp-bar-end">
            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              aria-label={themeLabel}
              data-tip={themeLabel}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="icon">
                <circle cx="8" cy="8" r="5.5" />
                <path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor" />
              </svg>
            </button>
            {!user && (
              <Link className="btn lp-ghost" to="/signin">
                Sign in
              </Link>
            )}
            {mainButton("top")}
          </div>
        </div>
        {/* In the header, because it stays on screen: every demo button reports here. */}
        {problem && (
          <div className="lp-w lp-problem">
            <Banner title={problem.title}>{problem.text}</Banner>
          </div>
        )}
      </header>

      <main>
        <div className="lp-w lp-hero">
          <h1>Know what you shipped, why it changed, and what comes next.</h1>
          <div>
            <p className="lp-lede">
              Finished work has a habit of coming back. TrackLane keeps every return as its own
              round, with the decisions, stages and branch that belong to it.
            </p>
            <div className="lp-actions">
              {mainButton("hero", "lp-big")}
              {!user && (
                <Link className="btn btn-secondary lp-big" to="/signup">
                  Create an account
                </Link>
              )}
            </div>
          </div>
        </div>

        <HeroRecord />

        <section id="rounds" className="lp-w lp-section">
          <div className="lp-head">
            <h2>A ticket that comes back opens its next round</h2>
            <p className="lp-lede">
              Whatever was left unfinished moves along. In this example the staging check slipped
              out of round 3, so round 4 starts with it on the list, marked with where it came from.
            </p>
          </div>
          <Lineage />
        </section>

        <section id="walk" className="lp-w lp-section">
          <div className="lp-head">
            <h2>One bug, from the report to the last stage</h2>
            <p className="lp-lede">
              The replay takes sixteen seconds, and you can pause it or drag the line to the part
              you want.
            </p>
          </div>
          <Walkthrough />
        </section>

        <section id="agents" className="lp-w lp-section">
          <div className="lp-head">
            <h2>What your coding agent will be able to read</h2>
            <p className="lp-lede">
              From v0.5, Claude Code, Cursor and Antigravity read a round over MCP and write back
              what they did. The useful half is here today: “Copy for agent” puts the same round on
              your clipboard.
            </p>
          </div>
          <AgentBoundary />
        </section>

        <section id="data" className="lp-w lp-section">
          <div className="lp-head">
            <h2>A record you can rely on later</h2>
            <p className="lp-lede">
              The rules that matter most are constraints in Postgres, so a mistake in the app cannot
              get past them.
            </p>
          </div>
          <div className="lp-proof">
            {PROOF.map(({ name, text, code }) => (
              <div key={name}>
                <pre>{code}</pre>
                <h3>{name}</h3>
                <p className="k2">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="lp-w lp-section">
          <h2>What is coming</h2>
          <ol className="lp-road">
            {ROADMAP.map(({ version, what, when }) => (
              <li key={version}>
                <i aria-hidden="true" />
                <p className="tl-mono">{version}</p>
                <p>{what}</p>
                {when && <p className="k3">{when}</p>}
              </li>
            ))}
          </ol>
        </section>

        <section className="lp-w lp-final">
          <h2>{user ? "Pick up where you left off" : "Open the demo and look around"}</h2>
          <div className="lp-actions">
            {mainButton("end", "lp-big")}
            {!user && (
              <Link className="btn btn-secondary lp-big" to="/signup">
                Create an account
              </Link>
            )}
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-w">
          <a className="link" href={REPO_URL} target="_blank" rel="noreferrer">
            GitHub
          </a>
          <Link className="link" to="/privacy">
            Privacy
          </Link>
          <a className="link" href={`mailto:${CONTACT_EMAIL}`}>
            Contact
          </a>
          <span>
            Made by{" "}
            <a className="link" href={MAKER_URL} target="_blank" rel="noreferrer">
              Shashank Dhiman
            </a>
          </span>
          <span>Notes and Git references only. Never your source code.</span>
        </div>
      </footer>
    </div>
  );
}
