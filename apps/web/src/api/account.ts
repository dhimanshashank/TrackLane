import { api } from "./client";
import type { User, Workspace } from "./auth";
import type { EntryKind, ItemStatus, IterationType, StageStatus } from "./work-items";

// PATCH /auth/me. The password is needed only when the email changes.
export type UpdateMeBody = {
  first_name?: string;
  last_name?: string | null;
  email?: string;
  current_password?: string;
};

export async function updateMe(body: UpdateMeBody) {
  const { user } = await api<{ user: User }>("/auth/me", { method: "PATCH", body });
  return user;
}

export function changePassword(body: { current_password: string; new_password: string }) {
  return api<{ signed_out: number }>("/auth/password", { method: "POST", body });
}

export type DeviceSession = {
  id: string;
  user_agent: string | null;
  ip: string | null;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  current: boolean;
};

export async function fetchSessions(signal?: AbortSignal) {
  const { sessions } = await api<{ sessions: DeviceSession[] }>("/auth/sessions", { signal });
  return sessions;
}

export function signOutOtherDevices() {
  return api<{ signed_out: number }>("/auth/sessions/others", { method: "DELETE" });
}

export type Member = {
  user_id: string;
  first_name: string;
  last_name: string | null;
  role: string;
  joined_at: string;
};

export async function fetchMembers(workspaceId: string, signal?: AbortSignal) {
  const { members } = await api<{ members: Member[] }>(`/workspaces/${workspaceId}/members`, {
    signal,
  });
  return members;
}

export async function updateWorkspace(
  workspaceId: string,
  body: { name?: string; key_prefix?: string },
) {
  const { workspace } = await api<{ workspace: Workspace }>(`/workspaces/${workspaceId}`, {
    method: "PATCH",
    body,
  });
  return workspace;
}

export type ActivityItem = {
  id: string;
  number: number;
  key: string;
  title: string;
  status: ItemStatus;
  workspace_id: string;
  current_iteration: { position: number; type: IterationType; closed_at: string | null } | null;
  stage_progress: { done: number; total: number };
  next_stage: { id: string; name: string; status: StageStatus } | null;
};

export type Activity = {
  totals: {
    entries: number;
    by_kind: Record<EntryKind, number>;
    since: string | null;
  };
  open_items: ActivityItem[];
  recent: {
    id: string;
    kind: EntryKind;
    created_at: string;
    excerpt: string;
    workspace_id: string;
    key: string;
    number: number;
    title: string;
    round: number;
  }[];
};

export function fetchActivity(signal?: AbortSignal) {
  return api<Activity>("/me/activity", { signal });
}
