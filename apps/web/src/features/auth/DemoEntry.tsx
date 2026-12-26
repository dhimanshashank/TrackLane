import { Banner } from "./Banner";
import { demoProblem } from "./demo-problem";
import { useStartDemo } from "./session";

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
        data-busy={demo.isPending || undefined}
        aria-live="polite"
        onClick={() => demo.mutate()}
      >
        {demo.isPending ? "Opening the demo" : "Open the live demo"}
      </button>
      <p className="k3">Sample data in a copy that only you can see. It is removed after a day.</p>
    </section>
  );
}
