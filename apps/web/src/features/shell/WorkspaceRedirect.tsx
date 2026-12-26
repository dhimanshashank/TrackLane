import { Navigate } from "react-router";
import { ConnectionLost } from "../../components/ConnectionLost";
import { BootScreen } from "../../components/BootScreen";
import { DeadEnd } from "../../components/DeadEnd";
import { CONTACT_EMAIL } from "../../lib/contact";
import { useWorkspaces } from "./queries";

// The route /w (APP_HOME): the app lives under /w/:workspaceId, so go to the first workspace.
export function WorkspaceRedirect() {
  const workspaces = useWorkspaces();

  if (workspaces.isPending) return <BootScreen />;
  if (workspaces.isError) {
    return (
      <ConnectionLost
        text="We could not load your workspaces."
        onRetry={() => workspaces.refetch()}
      />
    );
  }

  const first = workspaces.data[0];
  // Sign-up always creates one, so this should not happen.
  if (!first) {
    return (
      <DeadEnd
        title="You have no workspace yet"
        actions={
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void workspaces.refetch()}
          >
            Check again
          </button>
        }
      >
        <p className="k2">
          Every account gets one at sign-up, so this is our mistake. Write to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </DeadEnd>
    );
  }
  return <Navigate to={`/w/${first.id}`} replace />;
}
