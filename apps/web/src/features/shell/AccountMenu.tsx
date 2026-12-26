import { useNavigate } from "react-router";
import { useSidebarSlim } from "../../lib/sidebar";
import type { User } from "../../api/auth";
import { Menu, type MenuEntry } from "../../components/Menu";
import { accountLine } from "../../lib/demo";
import { useLogout } from "../auth/session";

export function initials(user: Pick<User, "first_name" | "last_name">) {
  const letters = [user.first_name, user.last_name].map((part) => part?.trim()[0] ?? "");
  return letters.join("").toUpperCase() || "?";
}

export function fullName(user: Pick<User, "first_name" | "last_name">) {
  return [user.first_name, user.last_name].filter(Boolean).join(" ");
}

type Props = { user: User; workspaceId: string; onNavigate: () => void };

// The foot of the sidebar: who is signed in, with Profile, Settings and Sign out.
export function AccountMenu({ user, workspaceId, onNavigate }: Props) {
  const navigate = useNavigate();
  const [slim] = useSidebarSlim();
  const logout = useLogout();
  const go = (path: string) => () => {
    onNavigate();
    void navigate(`/w/${workspaceId}/${path}`);
  };

  const entries: MenuEntry[] = [
    { kind: "heading", id: "email", text: accountLine(user) },
    { kind: "item", id: "profile", label: "Profile", onSelect: go("profile") },
    { kind: "item", id: "settings", label: "Settings", onSelect: go("settings") },
    { kind: "separator", id: "separator" },
    { kind: "item", id: "signout", label: "Sign out", onSelect: () => logout.mutate() },
  ];

  return (
    <>
      <Menu
        label="Account"
        entries={entries}
        placement="up"
        className="account"
        triggerClassName="account-trigger"
        triggerLabel={`Account: ${fullName(user)}`}
        triggerTip={slim ? fullName(user) : undefined}
      >
        <span className="avatar" aria-hidden="true" data-busy={logout.isPending || undefined}>
          {!logout.isPending && initials(user)}
        </span>
        <span className="account-name">{logout.isPending ? "Signing out" : fullName(user)}</span>
      </Menu>
      {logout.isError && <p role="alert">Could not sign out. Try again.</p>}
    </>
  );
}
