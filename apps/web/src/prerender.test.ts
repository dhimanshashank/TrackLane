import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROADMAP } from "./features/landing/content";
import { pages } from "./prerender";

const file = (path: string) => readFileSync(path, "utf8");

describe("the pages for crawlers", () => {
  it.each(pages)("$path is complete without JavaScript", ({ render, title }) => {
    const page = document.createElement("div");
    page.innerHTML = render();

    expect(title).toContain("TrackLane");
    expect(page.querySelectorAll("h1")).toHaveLength(1);
    expect(page.querySelectorAll("main")).toHaveLength(1);
    expect(page.textContent!.length).toBeGreaterThan(1500);
    // Every link of a public page must work before the app has loaded.
    for (const link of page.querySelectorAll("a")) {
      expect(link.getAttribute("href")).toMatch(/^(\/|#|https:|mailto:)/);
    }
  });

  it("are the pages in the sitemap", () => {
    const listed = [...file("public/sitemap.xml").matchAll(/<loc>%SITE_URL%(.*?)<\/loc>/g)];
    expect(listed.map((match) => match[1])).toEqual(pages.map((page) => page.path));
  });

  it("have their own rule in vercel.json", () => {
    const { routes, rewrites } = JSON.parse(file("vercel.json")) as {
      routes: { src: string }[];
      rewrites: { source: string; destination: string }[];
    };
    const sources = rewrites.map((rule) => rule.source);
    // "/" needs no rule: index.html is a file, and files come first.
    for (const page of pages.filter((one) => one.path !== "/")) {
      expect(rewrites).toContainEqual({ source: page.path, destination: `/${page.file}` });
    }
    // Vercel reads routes before rewrites, so only the API may be there.
    expect(routes.map((route) => route.src)).toEqual(["^/api/(.*)$"]);
    // No rule for "every address": what is left over gets 404.html (see app/hosting.test.ts).
    expect(sources).not.toContain("/(.*)");
  });
});

describe("llms.txt", () => {
  it("has the same roadmap as the landing page", () => {
    const text = file("public/llms.txt");
    for (const { version } of ROADMAP) expect(text).toContain(version);
    expect(text).toContain("There is no MCP endpoint to connect to today.");
    expect(text).toContain("v1.0: AI summaries");
  });
});
