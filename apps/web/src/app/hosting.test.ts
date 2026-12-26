import { matchRoutes, type RouteObject } from "react-router";
import { describe, expect, it } from "vitest";
import config from "../../vercel.json";
import { routes } from "./routes";

// Vercel answers an address that no rule knows with 404. So a new screen needs a rule too: without
// it, the screen works from a link, but a reload gives the status 404.
const rules = config.rewrites
  .filter((rule) => rule.destination.endsWith(".html"))
  .map((rule) => new RegExp(`^${rule.source}$`));
const known = (path: string) => path === "/" || rules.some((rule) => rule.test(path));

function paths(list: RouteObject[], parent = ""): string[] {
  return list.flatMap((route) => {
    if (route.path === "*") return [];
    const own = route.path?.startsWith("/") ? route.path : `${parent}/${route.path ?? ""}`;
    const here = route.path === undefined ? parent : own;
    return route.children ? paths(route.children, here) : [here.replace(/:\w+/g, "1") || "/"];
  });
}

describe("the rules of the host", () => {
  it.each(paths(routes))("know the address %s", (path) => {
    expect(matchRoutes(routes, path)?.at(-1)?.route.path).not.toBe("*");
    expect(known(path)).toBe(true);
  });

  it.each(["/nowhere", "/signin/x", "/wrong", "/assets/old-1a2b.js"])("leave %s to 404", (path) => {
    expect(known(path)).toBe(false);
  });
});
