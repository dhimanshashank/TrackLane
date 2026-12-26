import { Link, useMatch } from "react-router";
import type { Workspace } from "../../api/auth";
import { Icon, type IconName } from "../../components/Icon";
import { useSidebarSlim } from "../../lib/sidebar";
import { useTheme } from "../../lib/theme";
import { usePins } from "../../lib/pins";
import { useSession } from "../auth/session";
import { parseFilter, TABS, tabCount, tabPath } from "../items/helpers";
import { ITERATION } from "../items/iterations";
import { useCounts } from "../items/queries";
import { AccountMenu } from "./AccountMenu";
import { useWorkspaces } from "./queries";
import { WorkspaceSwitcher } from "./WorkspaceSwitcher";

const TAB_ICON: Record<string, IconName> = { active: "active", blocked: "blocked", done: "done" };

type Props = {
  workspace: Workspace;
  open: boolean;
  onClose: () => void;
  onSearch: () => void;
  onNewWorkspace: () => void;
  // Where the list is now. "Current" in the sidebar follows ?status= on the list only.
  onList: boolean;
  status: string | null;
};

// "Ctrl K" on Windows and Linux, "⌘K" on a Mac.
export function searchShortcut() {
  return /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K";
}

function NavRow({
  to,
  icon,
  label,
  count,
  current,
  slim,
  onNavigate,
  tone,
  mono,
  tip,
}: {
  to: string;
  icon?: IconName;
  label: string;
  count?: number | string | null;
  current: boolean;
  slim: boolean;
  onNavigate: () => void;
  tone?: string;
  mono?: string;
  tip?: string; // slim shows the label instead: there is no text next to the icon
}) {
  return (
    <Link
      to={to}
      className="nav-link"
      aria-current={current ? "page" : undefined}
      data-tip={slim ? label : tip}
      onClick={onNavigate}
    >
      {icon && <Icon name={icon} />}
      {tone && <i className="nav-sq" data-tone={tone} aria-hidden="true" />}
      {mono && <span className="nav-key tl-mono">{mono}</span>}
      <span className="nav-label">{label}</span>
      {count !== null && count !== undefined && <span className="nav-count tl-mono">{count}</span>}
    </Link>
  );
}

// A feature that is planned. It is not a link: there is nothing behind it yet.
function PlannedRow({ icon, label, version }: { icon: IconName; label: string; version: string }) {
  return (
    <span
      className="nav-link nav-planned"
      aria-disabled="true"
      data-tip={`${label} is planned for ${version}`}
    >
      <Icon name={icon} />
      <span className="nav-label">{label}</span>
      <span className="nav-count tl-mono">{version}</span>
    </span>
  );
}

export function Sidebar({
  workspace,
  open,
  onClose,
  onSearch,
  onNewWorkspace,
  onList,
  status,
}: Props) {
  const [slim, toggleSlim] = useSidebarSlim();
  const [theme, toggleTheme] = useTheme();
  const session = useSession();
  const workspaces = useWorkspaces();
  const counts = useCounts(workspace.id);
  const { pins } = usePins(workspace.id);
  const item = useMatch("/w/:workspaceId/items/:number");
  const mcp = useMatch("/w/:workspaceId/mcp");
  const filter = parseFilter(status);

  return (
    <aside
      id="sidebar"
      className="sidebar"
      aria-label="Workspace"
      data-open={open}
      data-slim={slim}
    >
      <div className="sidebar-head">
        <WorkspaceSwitcher
          workspace={workspace}
          workspaces={workspaces.data ?? [workspace]}
          onNew={onNewWorkspace}
          onNavigate={onClose}
        />
        <button
          type="button"
          className="icon-btn collapse-button"
          aria-label={slim ? "Expand sidebar" : "Collapse sidebar"}
          data-tip={slim ? "Expand sidebar" : "Collapse sidebar"}
          aria-pressed={slim}
          onClick={toggleSlim}
        >
          <Icon name="panel" />
        </button>
      </div>

      <div className="sidebar-search">
        <button
          type="button"
          className="search-trigger"
          aria-label="Search"
          aria-keyshortcuts="Control+K Meta+K"
          data-tip={slim ? "Search" : undefined}
          onClick={() => {
            onClose();
            onSearch();
          }}
        >
          <Icon name="search" />
          <span className="nav-label">Search</span>
          <span className="nav-count tl-mono">{searchShortcut()}</span>
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="Main">
        <div className="nav-group">
          <p className="sidebar-group k3">Ledger</p>
          {TABS.map((tab) => (
            <NavRow
              key={tab.id}
              to={tabPath(workspace.id, tab.id)}
              icon={TAB_ICON[tab.id]}
              label={tab.label}
              count={tabCount(counts.data, tab.id)}
              current={onList && tab.id === filter}
              slim={slim}
              onNavigate={onClose}
            />
          ))}
          <PlannedRow icon="audit" label="Audit timeline" version="v0.2" />
        </div>

        <div className="nav-group">
          <p className="sidebar-group k3">Ecosystem</p>
          <NavRow
            to={`/w/${workspace.id}/mcp`}
            icon="mcp"
            label="MCP & agents"
            count="v0.5"
            tip="Copy a round for your agent now. The MCP server is planned for v0.5"
            current={mcp !== null}
            slim={slim}
            onNavigate={onClose}
          />
          <PlannedRow icon="link" label="ClickUp & GitLab" version="v0.3" />
        </div>

        {pins.length > 0 && (
          <div className="nav-group">
            <p className="sidebar-group k3">Pinned</p>
            {pins.map((pin) => (
              <NavRow
                key={pin.number}
                to={`/w/${workspace.id}/items/${pin.number}`}
                label={pin.title}
                mono={pin.key}
                tone={pin.type ? ITERATION[pin.type].tone : undefined}
                current={item?.params.number === String(pin.number)}
                slim={slim}
                onNavigate={onClose}
              />
            ))}
          </div>
        )}
      </nav>

      <div className="sidebar-foot">
        {session.data && (
          <AccountMenu user={session.data} workspaceId={workspace.id} onNavigate={onClose} />
        )}
        <button
          type="button"
          className="icon-btn"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          data-tip={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
        >
          <Icon name={theme === "dark" ? "sun" : "moon"} />
        </button>
      </div>
    </aside>
  );
}
