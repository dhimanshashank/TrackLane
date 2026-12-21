// "next" comes from the URL, so anyone can write it. Only a path on this site is allowed.
// Otherwise a link such as /signin?next=//evil.example would send a person away after sign-in.
export function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  try {
    const url = new URL(raw, "http://tracklane.invalid");
    if (url.origin !== "http://tracklane.invalid") return "/";
  } catch {
    return "/";
  }
  return raw;
}
