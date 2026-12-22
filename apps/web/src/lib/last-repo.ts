// The repository is typed once per workspace, then offered again. Only a name, never code.
const key = (workspaceId: string) => `tl-repo:${workspaceId}`;

export function readRepo(workspaceId: string) {
  try {
    return localStorage.getItem(key(workspaceId)) ?? "";
  } catch {
    return "";
  }
}

export function saveRepo(workspaceId: string, repo: string) {
  try {
    localStorage.setItem(key(workspaceId), repo);
  } catch {
    // Storage can be blocked. The person types it again next time.
  }
}
