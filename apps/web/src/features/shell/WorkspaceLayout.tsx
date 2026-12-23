import { Outlet, useParams } from "react-router";
import { ConnectionLost } from "../../components/ConnectionLost";
import { Message } from "../../components/Message";
import { APP_HOME } from "../auth/safe-next";
import { NotFound } from "../../pages/NotFound";
import { AppShell } from "./AppShell";
import { useWorkspaces } from "./queries";

// Layout route for /w/:workspaceId. The id comes from the URL, so it is checked against the
// workspaces of this person. The API answers 404 for a stranger's workspace; the page does the same.
export function WorkspaceLayout() {
  const { workspaceId } = useParams();
  const workspaces = useWorkspaces();

  if (workspaces.isPending) return <Message>Loading</Message>;
  if (workspaces.isError) {
    return (
      <ConnectionLost
        text="We could not load your workspaces."
        onRetry={() => workspaces.refetch()}
      />
    );
  }

  const workspace = workspaces.data.find((item) => item.id === workspaceId);
  if (!workspace) return <NotFound home={APP_HOME} />;

  return (
    <AppShell workspace={workspace}>
      <Outlet context={workspace} />
    </AppShell>
  );
}
