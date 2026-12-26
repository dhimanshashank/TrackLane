import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useSearchParams } from "react-router";
import type { Workspace } from "../../api/auth";
import { Icon } from "../../components/Icon";
import { RefreshBar } from "../../components/RefreshBar";
import { useSidebarSlim } from "../../lib/sidebar";
import { NewItemDrawer } from "../items/NewItemDrawer";
import { Palette } from "../palette/Palette";
import { DemoStrip } from "./DemoStrip";
import { Breadcrumb } from "./Breadcrumb";
import { NewWorkspaceDialog } from "./NewWorkspaceDialog";
import { Sidebar } from "./Sidebar";
import { Main } from "../../components/Main";

export function AppShell({ workspace, children }: { workspace: Workspace; children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [palOpen, setPalOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [slim] = useSidebarSlim();
  const location = useLocation();
  const [params] = useSearchParams();

  // <NavLink> compares the path only, not ?status=, so "current" is decided here.
  const onList = location.pathname.replace(/\/+$/, "") === `/w/${workspace.id}`;
  const status = params.get("status");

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
    <div className="shell" data-slim={slim}>
      <RefreshBar />
      <Sidebar
        workspace={workspace}
        open={navOpen}
        onClose={() => setNavOpen(false)}
        onSearch={() => setPalOpen(true)}
        onNewWorkspace={() => setWorkspaceOpen(true)}
        onList={onList}
        status={status}
      />

      <div
        className="scrim"
        data-open={navOpen}
        aria-hidden="true"
        onClick={() => setNavOpen(false)}
      />

      <div className="shell-main">
        <DemoStrip />
        <header className="topbar">
          <button
            type="button"
            className="icon-btn menu-button"
            aria-label="Menu"
            aria-expanded={navOpen}
            aria-controls="sidebar"
            onClick={() => setNavOpen((open) => !open)}
          >
            <Icon name="panel" />
          </button>
          <Breadcrumb workspace={workspace} status={status} />
          <button
            type="button"
            className="btn btn-primary new-button"
            aria-keyshortcuts="n"
            onClick={() => setNewOpen(true)}
          >
            New work item
          </button>
        </header>
        <Main className="content">{children}</Main>
      </div>

      <Palette
        workspace={workspace}
        open={palOpen}
        onClose={() => setPalOpen(false)}
        onNew={() => setNewOpen(true)}
      />
      <NewItemDrawer workspace={workspace} open={newOpen} onClose={() => setNewOpen(false)} />
      <NewWorkspaceDialog open={workspaceOpen} onClose={() => setWorkspaceOpen(false)} />
    </div>
  );
}
