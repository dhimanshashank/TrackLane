import { Link, useLocation } from "react-router";
import type { Workspace } from "../api/auth";
import { DeadEnd } from "../components/DeadEnd";
import { useDocumentTitle } from "../lib/document-title";
import { isDemoUser } from "../lib/demo";
import { APP_HOME } from "../features/auth/safe-next";
import { useLogout, useSession } from "../features/auth/session";
import { useWorkspace } from "../features/shell/workspace-context";

const TITLE = "Page not found";

function Address() {
  const { pathname } = useLocation();
  return <code className="dead-end-path">{pathname}</code>;
}

// An address outside the app. It works for everybody, so it does not ask who the person is.
export function NotFound() {
  useDocumentTitle(TITLE);
  return (
    <DeadEnd
      title="This page does not exist"
      actions={
        <>
          <Link className="btn btn-primary" to="/">
            Go to the home page
          </Link>
          <Link className="btn btn-secondary" to={APP_HOME}>
            Open your workspace
          </Link>
        </>
      }
    >
      <p className="k2">
        There is nothing at <Address />. The address may have a typing mistake.
      </p>
    </DeadEnd>
  );
}

const toActiveWork = (workspace: Workspace) => (
  <Link className="btn btn-primary" to={`/w/${workspace.id}`}>
    Go to active work
  </Link>
);

// An address inside a workspace that is no screen. The sidebar stays.
export function ScreenNotFound() {
  const workspace = useWorkspace();
  useDocumentTitle(TITLE);
  return (
    <DeadEnd title="This page does not exist" actions={toActiveWork(workspace)}>
      <p className="k2">
        {workspace.name} has no page at <Address />.
      </p>
    </DeadEnd>
  );
}

// number: null when the address has no number at all (/items/abc).
export function ItemNotFound({ number }: { number: number | null }) {
  const workspace = useWorkspace();
  useDocumentTitle(TITLE);
  return (
    <DeadEnd
      title={
        number === null
          ? "This work item does not exist"
          : `${workspace.key_prefix}-${number} does not exist`
      }
      actions={toActiveWork(workspace)}
    >
      <p className="k2">
        No work item in {workspace.name} has this number. Press <kbd>Ctrl</kbd> <kbd>K</kbd> to look
        for it by its title.
      </p>
    </DeadEnd>
  );
}

// The API does not say if the workspace exists, so this page does not say it either.
export function WorkspaceNotFound() {
  const session = useSession();
  const logout = useLogout();
  useDocumentTitle(TITLE);
  return (
    <DeadEnd
      title="You cannot open this workspace"
      actions={
        <>
          <Link className="btn btn-primary" to={APP_HOME}>
            Open your workspace
          </Link>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={logout.isPending}
            data-busy={logout.isPending || undefined}
            onClick={() => logout.mutate({})}
          >
            {logout.isPending ? "Signing out" : "Use another account"}
          </button>
        </>
      }
    >
      <p className="k2">
        It does not exist, or it belongs to another account.{" "}
        {session.data &&
          (isDemoUser(session.data)
            ? "You are in the live demo."
            : `You are signed in as ${session.data.email}.`)}
      </p>
      {logout.isError && <p role="alert">Could not sign out. Try again.</p>}
    </DeadEnd>
  );
}
