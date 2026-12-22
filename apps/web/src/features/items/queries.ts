import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { fetchCounts, fetchItems, type ListFilter } from "../../api/work-items";

// Keys form a tree: invalidating ["workspace", id] refreshes everything of one workspace.
// "workspace" (singular) cannot clash with the ["workspaces"] list.
export const itemsKey = (workspaceId: string, filter: ListFilter) =>
  ["workspace", workspaceId, "items", filter] as const;
export const countsKey = (workspaceId: string) => ["workspace", workspaceId, "counts"] as const;

export function useItems(workspaceId: string, filter: ListFilter) {
  return useInfiniteQuery({
    queryKey: itemsKey(workspaceId, filter),
    queryFn: ({ pageParam, signal }) => fetchItems(workspaceId, filter, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    // undefined (not null) tells TanStack Query that there is no next page.
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
  });
}

export function useCounts(workspaceId: string) {
  return useQuery({
    queryKey: countsKey(workspaceId),
    queryFn: ({ signal }) => fetchCounts(workspaceId, signal),
  });
}
