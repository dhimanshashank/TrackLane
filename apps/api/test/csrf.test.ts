import { describe, expect, it } from "vitest";
import { isCrossOriginRequest } from "../src/lib/csrf";

const TRUSTED = "http://localhost:5173";
const EVIL = "https://evil.example";

// Unit tests for the pure decision function: no app, no DB, no HTTP.
// Each row is one line of the rules table: [description, method, origin, secFetchSite, blocked].
describe("isCrossOriginRequest", () => {
  it.each([
    // Rule 1: safe methods never change state, so they're never blocked.
    ["GET is always allowed, even cross-site", "GET", EVIL, "cross-site", false],
    ["HEAD is always allowed", "HEAD", EVIL, "cross-site", false],
    ["OPTIONS (CORS preflight) is always allowed", "OPTIONS", EVIL, "cross-site", false],

    // Rule 2: our own web app. When deployed it may be "same-site" (app. vs api.), so the
    // allowlist must be checked BEFORE Sec-Fetch-Site.
    ["POST from our web app", "POST", TRUSTED, "same-site", false],
    ["POST from our web app (old browser, no Fetch Metadata)", "POST", TRUSTED, undefined, false],

    // Rule 3: the browser says the request came from this origin, or the user typed the URL.
    ["POST same-origin (no Origin)", "POST", undefined, "same-origin", false],
    ["POST typed into the address bar", "POST", undefined, "none", false],

    // Rule 4: any other Sec-Fetch-Site value is blocked.
    ["POST cross-site with an evil Origin", "POST", EVIL, "cross-site", true],
    ["POST cross-site without an Origin", "POST", undefined, "cross-site", true],
    ["POST from a sibling subdomain", "POST", undefined, "same-site", true],
    ["DELETE is not a safe method", "DELETE", EVIL, "cross-site", true],
    ["PATCH is not a safe method", "PATCH", EVIL, "cross-site", true],

    // Rule 5: no Fetch Metadata (older browser) and an Origin we don't trust.
    ["old browser: evil Origin, no Fetch Metadata", "POST", EVIL, undefined, true],
    ["POST with Origin: null (sandboxed page)", "POST", "null", undefined, true],
    [
      "trusted origin with a trailing slash is NOT the same string",
      "POST",
      `${TRUSTED}/`,
      undefined,
      true,
    ],

    // Rule 6: neither header, so not a browser (curl, Postman, server-to-server).
    ["curl / Postman: no headers at all", "POST", undefined, undefined, false],
  ] as const)("%s", (_name, method, origin, secFetchSite, blocked) => {
    expect(isCrossOriginRequest({ method, origin, secFetchSite }, TRUSTED)).toBe(blocked);
  });
});
