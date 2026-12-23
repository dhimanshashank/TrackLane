import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  changePassword,
  fetchActivity,
  fetchMembers,
  fetchSessions,
  signOutOtherDevices,
  updateMe,
  updateWorkspace,
} from "../../api/account";
import { SESSION_KEY } from "../auth/session";
import { WORKSPACES_KEY } from "../shell/queries";

export const SESSIONS_KEY = ["devices"] as const;
export const ACTIVITY_KEY = ["activity"] as const;

export function useUpdateMe() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: updateMe,
    onSuccess: (user) => {
      // The sidebar and every "signed in as" text read the session.
      client.setQueryData(SESSION_KEY, user);
      void client.invalidateQueries({ queryKey: ACTIVITY_KEY });
    },
  });
}

export function useChangePassword() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: changePassword,
    // The other sessions are gone on the server, so the list is old.
    onSuccess: () => client.invalidateQueries({ queryKey: SESSIONS_KEY }),
  });
}

export function useSessions() {
  return useQuery({
    queryKey: SESSIONS_KEY,
    queryFn: ({ signal }) => fetchSessions(signal),
  });
}

export function useSignOutOthers() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: signOutOtherDevices,
    onSuccess: () => client.invalidateQueries({ queryKey: SESSIONS_KEY }),
  });
}

export function useMembers(workspaceId: string) {
  return useQuery({
    queryKey: ["workspace", workspaceId, "members"],
    queryFn: ({ signal }) => fetchMembers(workspaceId, signal),
  });
}

export function useUpdateWorkspace(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { name?: string; key_prefix?: string }) =>
      updateWorkspace(workspaceId, body),
    onSuccess: () => {
      // Every item key starts with the prefix, so every list of this workspace is old.
      void client.invalidateQueries({ queryKey: ["workspace", workspaceId] });
      return client.invalidateQueries({ queryKey: WORKSPACES_KEY });
    },
  });
}

export function useActivity() {
  return useQuery({
    queryKey: ACTIVITY_KEY,
    queryFn: ({ signal }) => fetchActivity(signal),
  });
}
