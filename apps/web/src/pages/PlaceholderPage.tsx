import { useDocumentTitle } from "../lib/document-title";

// A page that the design has, and that arrives in a later phase. The link in the sidebar or the
// account menu works today, so nobody meets a dead end.
export function PlaceholderPage({ title, text }: { title: string; text: string }) {
  useDocumentTitle(title);
  return (
    <section className="placeholder">
      <h1>{title}</h1>
      <p className="k2">{text}</p>
    </section>
  );
}
