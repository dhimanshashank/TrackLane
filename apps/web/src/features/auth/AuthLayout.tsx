import { Link } from "react-router";
import { PassRelayMark } from "../../components/PassRelayMark";
import { useTheme } from "../../lib/theme";
import { AuthShowcase } from "./AuthShowcase";

export function AuthLayout({
  headline,
  children,
}: {
  headline: string;
  children: React.ReactNode;
}) {
  const [theme, toggleTheme] = useTheme();
  const label = theme === "light" ? "Use dark theme" : "Use light theme";

  return (
    <div className="auth">
      <div className="auth-left">
        <header className="auth-top">
          <Link to="/" className="brand">
            <PassRelayMark />
            tracklane
          </Link>
          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={label}
            data-tip={label}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="icon">
              <circle cx="8" cy="8" r="5.5" />
              <path d="M8 2.5a5.5 5.5 0 0 1 0 11z" fill="currentColor" />
            </svg>
          </button>
        </header>
        <main className="auth-main">{children}</main>
        <footer className="auth-foot">
          TrackLane stores notes and Git references. It never stores your source code.
        </footer>
      </div>
      <AuthShowcase headline={headline} />
    </div>
  );
}
