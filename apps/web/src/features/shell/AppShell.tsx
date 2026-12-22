import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import type { Workspace } from "../../api/auth";
import { PassRelayMark } from "../../components/PassRelayMark";
import { useLogout, useSession } from "../auth/session";
import { parseFilter, TABS, tabCount, tabPath } from "../items/helpers";
import { NewItemDrawer } from "../items/NewItemDrawer";
import { useCounts } from "../items/queries";
import { Palette } from "../palette/Palette";
import { useTheme } from "../../lib/theme";

export function AppShell({ workspace, children }: { workspace: Workspace; children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [palOpen, setPalOpen] = useState(false);
  const session = useSession();
  const logout = useLogout();
  const counts = useCounts(workspace.id);
  const [theme, toggleTheme] = useTheme();
  const location = useLocation();
  const [params] = useSearchParams();

  // <NavLink> compares the path only, not ?status=, so "current" is decided here.
  const onList = location.pathname.replace(/\/+$/, "") === `/w/${workspace.id}`;
  const filter = parseFilter(params.get("status"));

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNavOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [navOpen]);

  // "n" opens the new item drawer, unless the person is typing or a drawer is already open.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "n" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
      ) {
        return;
      }
      event.preventDefault();
      setNewOpen(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Ctrl or Cmd and K opens the palette, also from inside a field. The same keys close it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPalOpen((open) => !open);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="shell">
      <aside id="sidebar" className="sidebar" aria-label="Workspace" data-open={navOpen}>
        <div className="sidebar-head">
          <PassRelayMark />
          <div className="sidebar-title">
            <span className="sidebar-name">{workspace.name}</span>
            <span className="tl-mono k3">{workspace.key_prefix}</span>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Main">
          <p className="sidebar-group k3">Ledger</p>
          {TABS.map((tab) => (
            <Link
              key={tab.id}
              to={tabPath(workspace.id, tab.id)}
              className="nav-link"
              aria-current={onList && tab.id === filter ? "page" : undefined}
              onClick={() => setNavOpen(false)}
            >
              <span>{tab.label}</span>
              <span className="tl-mono k3">{tabCount(counts.data, tab.id)}</span>
            </Link>
          ))}
        </nav>

        <div className="sidebar-foot">
          <span className="sidebar-user">{session.data?.first_name}</span>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          >
            {theme === "dark" ? "Light" : "Dark"}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
          >
            {logout.isPending ? "Signing out" : "Sign out"}
          </button>
          {logout.isError && <p role="alert">Could not sign out. Try again.</p>}
        </div>
      </aside>

      <div
        className="scrim"
        data-open={navOpen}
        aria-hidden="true"
        onClick={() => setNavOpen(false)}
      />

      <div className="shell-main">
        <header className="topbar">
          <button
            type="button"
            className="btn btn-secondary menu-button"
            aria-expanded={navOpen}
            aria-controls="sidebar"
            onClick={() => setNavOpen((open) => !open)}
          >
            Menu
          </button>
          <span className="tl-mono k3">{workspace.key_prefix}</span>
          <button
            type="button"
            className="btn btn-secondary search-button"
            aria-keyshortcuts="Control+K Meta+K"
            onClick={() => setPalOpen(true)}
          >
            Search
          </button>
          <button
            type="button"
            className="btn btn-primary new-button"
            aria-keyshortcuts="n"
            onClick={() => setNewOpen(true)}
          >
            New work item
          </button>
        </header>
        <main className="content">{children}</main>
      </div>

      <Palette
        workspace={workspace}
        open={palOpen}
        onClose={() => setPalOpen(false)}
        onNew={() => setNewOpen(true)}
      />
      <NewItemDrawer workspace={workspace} open={newOpen} onClose={() => setNewOpen(false)} />
    </div>
  );
}
