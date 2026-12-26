import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type MutateOptions,
} from "@tanstack/react-query";
import { useRef } from "react";
import {
  fetchRecord,
  fetchStream,
  patchEntry,
  patchItem,
  patchRoundSummary,
  postGitRef,
  patchStage,
  postEntry,
  postRound,
  postStage,
  type ItemPatch,
  type NewEntry,
  type NewGitRef,
  type NewRound,
  type StreamFilter,
} from "../../api/record";
import type { StageStatus } from "../../api/work-items";

// Under ["workspace", id], like the list and the counts. One invalidation of that prefix
// refreshes the list, the counts, the record and the streams after any change.
export const recordKey = (workspaceId: string, number: number) =>
  ["workspace", workspaceId, "item", number, "record"] as const;
export const streamKey = (
  workspaceId: string,
  number: number,
  position: number,
  filter: StreamFilter,
) => ["workspace", workspaceId, "item", number, "stream", position, filter] as const;

export function useRecord(workspaceId: string, number: number) {
  return useQuery({
    queryKey: recordKey(workspaceId, number),
    queryFn: ({ signal }) => fetchRecord(workspaceId, number, signal),
  });
}

export function useStream(
  workspaceId: string,
  number: number,
  position: number,
  filter: StreamFilter,
) {
  return useInfiniteQuery({
    queryKey: streamKey(workspaceId, number, position, filter),
    queryFn: ({ pageParam, signal }) =>
      fetchStream(workspaceId, number, position, filter, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    // The cursor is the id of the oldest event on the page. undefined means: no older page.
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
  });
}

// Every write refreshes the whole workspace prefix. With wait = true the mutation stays pending
// until the screen shows the new data, so a button cannot be pressed twice on old data.
// A ref, not isPending, guards against a second call: isPending is state, and a double click or
// a double Enter can arrive before React has drawn it.
function useWrite<V, R>(workspaceId: string, mutationFn: (vars: V) => Promise<R>, wait: boolean) {
  const client = useQueryClient();
  const busy = useRef(false);
  const mutation = useMutation({
    mutationFn,
    onSuccess: () => {
      const refreshed = client.invalidateQueries({ queryKey: ["workspace", workspaceId] });
      return wait ? refreshed : undefined;
    },
    onSettled: () => {
      busy.current = false;
    },
  });

  const mutate = (vars: V, options?: MutateOptions<R, Error, V>) => {
    if (busy.current) return;
    busy.current = true;
    mutation.mutate(vars, options);
  };
  return { ...mutation, mutate };
}

export function useUpdateItem(workspaceId: string, number: number) {
  return useWrite(workspaceId, (patch: ItemPatch) => patchItem(workspaceId, number, patch), true);
}

export function useUpdateStage(workspaceId: string, number: number) {
  return useWrite(
    workspaceId,
    (vars: { stageId: string; status: StageStatus }) =>
      patchStage(workspaceId, number, vars.stageId, { status: vars.status }),
    true,
  );
}

export function useAddStage(workspaceId: string, number: number) {
  return useWrite(workspaceId, (name: string) => postStage(workspaceId, number, name), true);
}

export function useAddEntry(workspaceId: string, number: number) {
  return useWrite(workspaceId, (entry: NewEntry) => postEntry(workspaceId, number, entry), false);
}

export function useStartRound(workspaceId: string, number: number) {
  return useWrite(workspaceId, (round: NewRound) => postRound(workspaceId, number, round), true);
}

export function useEditEntry(workspaceId: string, number: number) {
  return useWrite(
    workspaceId,
    (vars: { entryId: string; body: string }) =>
      patchEntry(workspaceId, number, vars.entryId, { body: vars.body }),
    true,
  );
}

export function useEditSummary(workspaceId: string, number: number, position: number) {
  return useWrite(
    workspaceId,
    (summary: string | null) => patchRoundSummary(workspaceId, number, position, summary),
    true,
  );
}

export function useAddGitRef(workspaceId: string, number: number) {
  return useWrite(workspaceId, (ref: NewGitRef) => postGitRef(workspaceId, number, ref), true);
}

// The log of one round, for the packet that the "MCP context" tab shows. Under the workspace
// prefix, so every write refreshes it.
export function usePacketLog(
  workspaceId: string,
  number: number,
  position: number,
  enabled = true,
) {
  return useQuery({
    queryKey: ["workspace", workspaceId, "item", number, "packet", position] as const,
    queryFn: ({ signal }) => fetchStream(workspaceId, number, position, "log", undefined, signal),
    enabled,
  });
}
