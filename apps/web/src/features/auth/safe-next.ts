// The way into the app: it goes on to the first workspace. "/" is the public landing page.
export const APP_HOME = "/w";

// "next" comes from the URL, so anyone can write it. Only a path on this site is allowed.
// Otherwise a link such as /signin?next=//evil.example would send a person away after sign-in.
export function safeNext(raw: string | null): string {
  // "/" is allowed but pointless: a person who signs in wants the app, not the landing page.
  if (!raw || raw === "/" || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\"))
    return APP_HOME;
  try {
    const url = new URL(raw, "http://tracklane.invalid");
    if (url.origin !== "http://tracklane.invalid") return APP_HOME;
  } catch {
    return APP_HOME;
  }
  return raw;
}
