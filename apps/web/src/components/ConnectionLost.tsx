import { DeadEnd } from "./DeadEnd";

// A failed check (for example the API is down) is not the same as "signed out" or "not found".
// So the screen says what happened and lets the person try again.
export function ConnectionLost({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <DeadEnd
      title="Connection lost"
      actions={
        <button type="button" className="btn btn-primary" onClick={onRetry}>
          Retry
        </button>
      }
    >
      <p className="k2">{text}</p>
    </DeadEnd>
  );
}
