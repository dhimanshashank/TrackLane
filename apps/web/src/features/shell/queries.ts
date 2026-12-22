import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createWorkspace, fetchWorkspaces } from "../../api/auth";

export const WORKSPACES_KEY = ["workspaces"] as const;

// One hook for the redirect and the layout, so the key and the options live in one place.
export function useWorkspaces() {
  return useQuery({
    queryKey: WORKSPACES_KEY,
    queryFn: ({ signal }) => fetchWorkspaces(signal),
    // The redirect and the layout read it one after the other: no second request.
    staleTime: 60_000,
  });
}

export function useCreateWorkspace() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createWorkspace,
    // The new workspace must be in the list before the page goes to it: the layout looks it up there.
    onSuccess: () => client.invalidateQueries({ queryKey: WORKSPACES_KEY }),
  });
}
