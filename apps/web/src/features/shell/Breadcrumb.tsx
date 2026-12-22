import { Link, useMatch } from "react-router";
import type { Workspace } from "../../api/auth";
import { parseFilter, TABS } from "../items/helpers";

// Where the person is: "Active work / TL-14". The list tab comes from ?status=.
export function Breadcrumb({ workspace, status }: { workspace: Workspace; status: string | null }) {
  const item = useMatch("/w/:workspaceId/items/:number");
  const profile = useMatch("/w/:workspaceId/profile");
  const settings = useMatch("/w/:workspaceId/settings");
  const mcp = useMatch("/w/:workspaceId/mcp");

  const tab = TABS.find((entry) => entry.id === parseFilter(status))!;
  const root = `/w/${workspace.id}`;

  let crumbs: { label: string; to?: string }[];
  if (item) {
    crumbs = [
      { label: "Active work", to: root },
      { label: `${workspace.key_prefix}-${item.params.number}` },
    ];
  } else if (profile) crumbs = [{ label: "Profile" }];
  else if (settings) crumbs = [{ label: "Settings" }];
  else if (mcp) crumbs = [{ label: "MCP & agents" }];
  else crumbs = [{ label: tab.label }];

  return (
    <nav aria-label="Breadcrumb" className="crumbs">
      <ol>
        {crumbs.map((crumb, index) => (
          <li key={crumb.label}>
            {crumb.to ? (
              <Link to={crumb.to}>{crumb.label}</Link>
            ) : (
              <span aria-current="page" className={index > 0 ? "tl-mono" : undefined}>
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
