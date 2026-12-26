import { isDemoUser } from "../../lib/demo";
import { useLogout, useSession } from "../auth/session";

// Shown on every screen while a demo visitor is inside. It says what this is, and gives the way
// out: sign out of the demo, and start the real sign-up.
export function DemoStrip() {
  const session = useSession();
  const logout = useLogout();
  if (!isDemoUser(session.data)) return null;

  return (
    <div className="demo-strip" role="note">
      <strong>Live demo</strong>
      <span className="k2">
        This is sample data in a copy that only you can see. It is removed after a day.
      </span>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={logout.isPending}
        data-busy={logout.isPending || undefined}
        onClick={() => logout.mutate({ then: "signup" })}
      >
        {logout.isPending ? "Leaving the demo" : "Create your own account"}
      </button>
    </div>
  );
}
