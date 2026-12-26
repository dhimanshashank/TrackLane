import { Navigate } from "react-router";
import { ConnectionLost } from "../../components/ConnectionLost";
import { BootScreen } from "../../components/BootScreen";
import { Message } from "../../components/Message";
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
  if (!first) return <Message>You have no workspace yet.</Message>;
  return <Navigate to={`/w/${first.id}`} replace />;
}
