import { createContext, useContext, type ReactNode } from "react";

export const InsideMain = createContext(false);

// A page has one <main>. "Page not found" and "Connection lost" can be the whole screen or a part
// of the app shell, which already has a <main>. Inside another Main this draws a plain div.
export function Main({ className, children }: { className?: string; children: ReactNode }) {
  const inside = useContext(InsideMain);
  if (inside) return <div className={className}>{children}</div>;
  return (
    <InsideMain value={true}>
      <main className={className}>{children}</main>
    </InsideMain>
  );
}
