import { api, ApiError } from "./client";

export type User = {
  id: string;
  email: string;
  first_name: string;
  last_name: string | null;
};

export type Workspace = {
  id: string;
  name: string;
  key_prefix: string;
  role: string;
  // Only in the list answer (GET /workspaces).
  item_count?: number;
};

// "Nobody is signed in" is a normal answer, not an error. So 401 UNAUTHENTICATED gives null.
export async function fetchSession(signal?: AbortSignal): Promise<User | null> {
  try {
    const { user } = await api<{ user: User }>("/auth/me", { signal });
    return user;
  } catch (error) {
    if (error instanceof ApiError && error.code === "UNAUTHENTICATED") return null;
    throw error;
  }
}

export async function login(body: { email: string; password: string; stay_signed_in: boolean }) {
  const { user } = await api<{ user: User }>("/auth/login", { method: "POST", body });
  return user;
}

export async function signup(body: {
  email: string;
  password: string;
  first_name: string;
  last_name?: string;
}) {
  const { user } = await api<{ user: User }>("/auth/signup", { method: "POST", body });
  return user;
}

// A private copy of the sample data, with a session for it. Only when the API has DEMO_SANDBOX on.
export async function startDemo() {
  const { user } = await api<{ user: User }>("/demo/sandbox", { method: "POST" });
  return user;
}

export function logout() {
  return api<void>("/auth/logout", { method: "POST" });
}

export async function fetchWorkspaces(signal?: AbortSignal) {
  const { workspaces } = await api<{ workspaces: Workspace[] }>("/workspaces", { signal });
  return workspaces;
}

export async function createWorkspace(body: { name: string; key_prefix: string }) {
  const { workspace } = await api<{ workspace: Workspace }>("/workspaces", {
    method: "POST",
    body,
  });
  return workspace;
}
