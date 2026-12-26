// Bars in the place where text will be. The caller gives the widths, so that the shape is close to
// what comes. The parent has role="status" and a label; the bars themselves say nothing.
export function SkeletonLines({ widths }: { widths: string[] }) {
  return (
    <div className="sk-stack" aria-hidden="true">
      {widths.map((width, i) => (
        <span key={i} className="sk" style={{ width }} />
      ))}
    </div>
  );
}

export function SkeletonCard({ widths }: { widths: string[] }) {
  return (
    <div className="sk-card" aria-hidden="true">
      {widths.map((width, i) => (
        <span key={i} className="sk" style={{ width }} />
      ))}
    </div>
  );
}
