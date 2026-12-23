import { ApiError } from "../../api/client";
import { Banner } from "./Banner";
import { useStartDemo } from "./session";

// What the person is told when the demo cannot start. The wording says what happened and what
// to do next, like every other error in the app.
function demoProblem(error: unknown): { title: string; text: string } {
  if (error instanceof ApiError) {
    if (error.code === "TOO_MANY_REQUESTS") {
      const minutes = error.retryAfter ? Math.max(1, Math.ceil(error.retryAfter / 60)) : null;
      return {
        title: "Too many demos from this network",
        text: minutes ? `Try again in about ${minutes} min.` : "Try again in a while.",
      };
    }
    if (error.code === "DEMO_BUSY") {
      return { title: "The demo is busy", text: "Try again in a few minutes." };
    }
    if (error.status === 404) {
      return { title: "The live demo is not open here", text: "You can still create an account." };
    }
    if (error.code === "NETWORK") {
      return { title: "Cannot reach the server", text: "Check your connection and try again." };
    }
  }
  return { title: "Something went wrong", text: "Try again in a moment." };
}

// Under the sign-in and sign-up forms. No account and no email: one click, and the visitor has a
// private copy of the sample data for a day.
export function DemoEntry() {
  const demo = useStartDemo();
  const problem = demo.isError ? demoProblem(demo.error) : null;

  return (
    <section className="demo-entry" aria-label="Live demo">
      <p className="k2">Just looking? No account needed.</p>
      {problem && <Banner title={problem.title}>{problem.text}</Banner>}
      <button
        type="button"
        className="btn btn-secondary demo-go"
        disabled={demo.isPending}
        aria-live="polite"
        onClick={() => demo.mutate()}
      >
        {demo.isPending ? "Opening the demo" : "Open the live demo"}
      </button>
      <p className="k3">Sample data in a copy that only you can see. It is removed after a day.</p>
    </section>
  );
}
