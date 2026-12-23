// A short name for a device from its User-Agent. A guess is fine here: the text is only there
// so a person can tell their own devices apart.
export function deviceName(userAgent: string | null) {
  if (!userAgent) return "Unknown device";
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /Firefox\//.test(userAgent)
      ? "Firefox"
      : /Chrome\//.test(userAgent)
        ? "Chrome"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : "Browser";
  const system = /iPhone|iPad/.test(userAgent)
    ? "iPhone"
    : /Android/.test(userAgent)
      ? "Android"
      : /Windows/.test(userAgent)
        ? "Windows"
        : /Mac OS X/.test(userAgent)
          ? "macOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : null;
  return system ? `${browser} on ${system}` : browser;
}

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

export function formatDay(iso: string) {
  return DAY.format(new Date(iso));
}

export function formatDayYear(iso: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

// "Active now, until 21 Jan" for this device. Other devices say when they were last used.
export function sessionWhen(
  session: { current: boolean; last_seen_at: string; expires_at: string },
  now: Date,
) {
  const until = `until ${formatDay(session.expires_at)}`;
  if (session.current) return `Active now, ${until}`;
  const minutes = Math.round((now.getTime() - new Date(session.last_seen_at).getTime()) / 60_000);
  if (minutes < 2) return `Active now, ${until}`;
  if (minutes < 60) return `Last active ${minutes} min ago, ${until}`;
  if (minutes < 60 * 24) return `Last active ${Math.round(minutes / 60)} h ago, ${until}`;
  return `Last active ${formatDay(session.last_seen_at)}, ${until}`;
}
