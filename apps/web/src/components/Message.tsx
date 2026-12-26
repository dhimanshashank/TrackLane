import { Main } from "./Main";

// A short status line for a screen that has nothing else to show.
export function Message({ children }: { children: React.ReactNode }) {
  return (
    <Main className="boot">
      <p role="status">{children}</p>
    </Main>
  );
}
