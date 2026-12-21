export function PassRelayMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 7h16"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.35"
      />
      <circle cx="6" cy="7" r="2.2" fill="currentColor" opacity="0.6" />
      <circle cx="12" cy="7" r="2.2" fill="currentColor" />
      <path
        d="M12 7v8.5a2.5 2.5 0 0 0 2.5 2.5H19"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <rect x="16.5" y="15.2" width="5.2" height="5.2" rx="1.4" fill="#38BDF8" />
    </svg>
  );
}
