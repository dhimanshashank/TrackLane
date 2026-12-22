// A short status line for a screen that has nothing else to show yet ("Loading").
export function Message({ children }: { children: React.ReactNode }) {
  return (
    <main className="boot">
      <p role="status">{children}</p>
    </main>
  );
}
