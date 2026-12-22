import { useQuery } from "@tanstack/react-query";
import { fetchWorkspaces } from "../../api/auth";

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
