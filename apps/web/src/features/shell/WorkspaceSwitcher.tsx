import { useNavigate } from "react-router";
import { useSidebarSlim } from "../../lib/sidebar";
import type { Workspace } from "../../api/auth";
import { Icon } from "../../components/Icon";
import { Menu, type MenuEntry } from "../../components/Menu";
import { PassRelayMark } from "../../components/PassRelayMark";

type Props = {
  workspace: Workspace;
  workspaces: Workspace[];
  onNew: () => void;
  onNavigate: () => void;
};

// The head of the sidebar: the workspace now, and a menu to go to another or make a new one.
export function WorkspaceSwitcher({ workspace, workspaces, onNew, onNavigate }: Props) {
  const navigate = useNavigate();

  const [slim] = useSidebarSlim();
  const entries: MenuEntry[] = [
    { kind: "heading", id: "heading", text: "Workspaces" },
    ...workspaces.map((item): MenuEntry => ({
      kind: "item",
      id: item.id,
      label: item.name,
      hint: item.key_prefix,
      checked: item.id === workspace.id,
      onSelect: () => {
        if (item.id === workspace.id) return;
        onNavigate();
        void navigate(`/w/${item.id}`);
      },
    })),
    { kind: "separator", id: "separator" },
    {
      kind: "item",
      id: "new",
      label: "New workspace",
      onSelect: () => {
        onNavigate();
        onNew();
      },
    },
  ];

  return (
    <Menu
      label="Workspaces"
      entries={entries}
      className="switcher"
      triggerClassName="switcher-trigger"
      triggerLabel={`Workspace: ${workspace.name}. Switch workspace`}
      triggerTip={slim ? workspace.name : undefined}
    >
      <PassRelayMark />
      <span className="switcher-text">
        <span className="switcher-name">{workspace.name}</span>
        <span className="tl-mono k3">{workspace.key_prefix}</span>
      </span>
      <Icon name="chevron" size={14} />
    </Menu>
  );
}
