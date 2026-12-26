import { Main } from "./Main";

// A failed check (for example the API is down) is not the same as "signed out" or "not found".
// So the screen says what happened and lets the person try again.
export function ConnectionLost({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <Main className="boot">
      <h1>Connection lost</h1>
      <p>{text}</p>
      <p>
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          Retry
        </button>
      </p>
    </Main>
  );
}
