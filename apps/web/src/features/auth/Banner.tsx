// The error from the server, above the form. The red edge follows the design.
export function Banner({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="banner" role="alert">
      <p className="banner-title">{title}</p>
      {children ? <p className="k2">{children}</p> : null}
    </div>
  );
}
