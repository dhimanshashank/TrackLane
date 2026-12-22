import { useOutletContext } from "react-router";
import type { Workspace } from "../../api/auth";

// WorkspaceLayout gives the workspace to every page inside it.
export function useWorkspace() {
  return useOutletContext<Workspace>();
}
