import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createItem,
  fetchCounts,
  fetchItems,
  type CreateItemInput,
  type IterationType,
  type ListFilter,
} from "../../api/work-items";

// Keys form a tree: invalidating ["workspace", id] refreshes everything of one workspace.
// "workspace" (singular) cannot clash with the ["workspaces"] list.
export const itemsKey = (workspaceId: string, filter: ListFilter, type?: IterationType) =>
  ["workspace", workspaceId, "items", filter, type ?? "any"] as const;
export const countsKey = (workspaceId: string) => ["workspace", workspaceId, "counts"] as const;

export function useItems(workspaceId: string, filter: ListFilter, type?: IterationType) {
  return useInfiniteQuery({
    queryKey: itemsKey(workspaceId, filter, type),
    queryFn: ({ pageParam, signal }) =>
      fetchItems(workspaceId, filter, pageParam, signal, undefined, type),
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

export function useCreateItem(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateItemInput) => createItem(workspaceId, input),
    // Every list and every count of this workspace is out of date now. The prefix key reaches
    // them all. Not returned: the drawer should close at once, not after the lists reload.
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["workspace", workspaceId] });
    },
  });
}
