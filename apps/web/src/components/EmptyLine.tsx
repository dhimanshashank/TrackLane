// The drawing of an empty place: one round that starts, and the ones that may follow.
export function EmptyLine() {
  return (
    <svg className="empty-line" viewBox="202 230 396 20" aria-hidden="true">
      <circle cx="212" cy="240" r="8.5" />
      <path d="M220.5 240H323M337 240h76M427 240h76M517 240h61" />
      <g strokeDasharray="3 3">
        <circle cx="330" cy="240" r="6.5" />
        <circle cx="420" cy="240" r="6.5" />
        <circle cx="510" cy="240" r="6.5" />
        <rect x="579" y="231.5" width="17" height="17" rx="2.5" />
      </g>
    </svg>
  );
}
