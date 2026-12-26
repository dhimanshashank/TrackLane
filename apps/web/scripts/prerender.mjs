// Runs after "vite build". It turns dist/index.html into four files:
//   index.html     "/", with the landing page already in it
//   privacy.html   "/privacy", the same way
//   app.html       the addresses of the app: its empty shell, not for search engines
//   404.html       every other address: the same shell, with the status 404
// vercel.json sends each address to its file, and Vercel knows 404.html by its name. Another server
// needs the same rules. app/hosting.test.ts checks that no address of the app is missing.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createServer, loadEnv } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = `${root}dist/`;
const site = (loadEnv("production", root, "SITE_").SITE_URL ?? "").replace(/\/+$/, "");
if (!site) console.warn("SITE_URL is not set: canonical links and the sitemap are not complete.");

// Replaces exactly one piece of the HTML. A build that changed shape must fail, not go live wrong.
function swap(html, find, value) {
  if (html.split(find).length !== 2) throw new Error(`Expected one "${find}" in dist/index.html`);
  // A function, because "$" has a meaning in a replacement text.
  return html.replace(find, () => value);
}
// The whole <meta> tag, also when the formatter has put it on several lines.
function setMeta(html, key, content) {
  const [tag] = html.match(new RegExp(`<meta\\s+(name|property)="${key}"[^>]*>`)) ?? [];
  if (!tag) throw new Error(`No <meta> "${key}" in dist/index.html`);
  const attribute = tag.includes("property=") ? "property" : "name";
  return swap(html, tag, `<meta ${attribute}="${key}" content="${escape(content)}" />`);
}
const escape = (text) =>
  text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

const shell = await readFile(`${dist}index.html`, "utf8");
const assets = await readdir(`${dist}assets`);

const vite = await createServer({
  root,
  appType: "custom",
  logLevel: "error",
  server: { middlewareMode: true, ws: false },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { pages } = await vite.ssrLoadModule("/src/prerender.tsx");

  for (const page of pages) {
    let html = swap(shell, "<title>TrackLane</title>", `<title>${escape(page.title)}</title>`);
    const url = site + page.path;
    let head = `<link rel="canonical" href="${url}" />\n`;

    if (page.css) {
      const file = assets.find((name) => name.startsWith(`${page.css}-`) && name.endsWith(".css"));
      if (!file) throw new Error(`No stylesheet for ${page.path} in dist/assets`);
      head += `<link rel="stylesheet" href="/assets/${file}" />\n`;
    }
    if (page.path === "/") {
      head += `<script type="application/ld+json">${JSON.stringify(structuredData())}</script>\n`;
    } else {
      html = setMeta(html, "description", page.description);
      html = setMeta(html, "og:title", page.title);
      html = setMeta(html, "og:description", page.description);
      html = setMeta(html, "og:url", url);
    }

    html = swap(html, "</head>", `${head}</head>`);
    // The page is there already, so no loading screen. src/lib/boot.ts removes #prerender when
    // React has drawn the same page.
    html = swap(html, '<div id="boot" ', '<div id="boot" hidden ');
    html = html.replace(/<noscript>.*?<\/noscript>/s, "");
    html = swap(
      html,
      '<div id="root"></div>',
      `<div id="prerender">${page.render()}</div>\n<div id="root"></div>`,
    );
    await writeFile(dist + page.file, html);
  }
} finally {
  await vite.close();
}

const appShell = swap(shell, "</head>", '<meta name="robots" content="noindex" />\n</head>');
await writeFile(`${dist}app.html`, appShell);
await writeFile(`${dist}404.html`, appShell);

for (const file of ["robots.txt", "sitemap.xml", "llms.txt"]) {
  const text = await readFile(dist + file, "utf8");
  await writeFile(dist + file, text.replaceAll("%SITE_URL%", site));
}
console.log("Prerendered /, /privacy and the app shell.");

// Facts only: no ratings, no price, nothing that the page itself does not say.
function structuredData() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", "@id": `${site}/#site`, name: "TrackLane", url: `${site}/` },
      {
        "@type": "SoftwareApplication",
        "@id": `${site}/#app`,
        name: "TrackLane",
        url: `${site}/`,
        image: `${site}/og.jpg`,
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Web browser",
        description:
          "A work record for developers. When finished work comes back, TrackLane opens a new round for it, with its own decisions, stages, branch and log.",
        featureList: [
          "One open round for each work item",
          "Unfinished stages are carried to the next round",
          "Decisions, blockers and progress in one log",
          "Branches, commits and merge requests as references",
          "Copies a round as Markdown for a coding agent",
        ],
        author: { "@type": "Person", name: "Shashank Dhiman", url: "https://shashankdhiman.in" },
      },
    ],
  };
}
