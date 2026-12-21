import { useQuery } from "@tanstack/react-query";
import { fetchWorkspaces } from "../api/auth";
import { useLogout, useSession } from "../features/auth/session";

// A stand-in until the app shell (W2). It proves that the session and the guard work.
export function Home() {
  const { data: user } = useSession();
  const logout = useLogout();
  const workspaces = useQuery({
    queryKey: ["workspaces"],
    queryFn: ({ signal }) => fetchWorkspaces(signal),
  });

  if (!user) return null;

  return (
    <main className="boot">
      <h1>tracklane</h1>
      <p>
        Signed in as {user.first_name} <span className="k3">({user.email})</span>
      </p>

      {workspaces.isPending && <p role="status">Loading workspaces</p>}
      {workspaces.isError && <p role="alert">Could not load your workspaces.</p>}
      {workspaces.data && (
        <ul className="boot-list">
          {workspaces.data.map((workspace) => (
            <li key={workspace.id}>
              <span className="tl-mono">{workspace.key_prefix}</span> {workspace.name}{" "}
              <span className="k3">{workspace.role}</span>
            </li>
          ))}
        </ul>
      )}

      {logout.isError && <p role="alert">Could not sign out. Try again.</p>}
      <p>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={logout.isPending}
          onClick={() => logout.mutate()}
        >
          {logout.isPending ? "Signing out" : "Sign out"}
        </button>
      </p>
    </main>
  );
}
