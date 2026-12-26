import { StrictMode, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { LandingPage } from "./features/landing/LandingPage";
import { HOME_TITLE, pageTitle } from "./lib/document-title";
import { PrivacyPage } from "./pages/PrivacyPage";

// Used by scripts/prerender.mjs at build time only. Many crawlers, and nearly all AI assistants,
// do not run JavaScript: without this they would see an empty page.
const html = (page: ReactNode) =>
  renderToStaticMarkup(
    <StrictMode>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>{page}</MemoryRouter>
      </QueryClientProvider>
    </StrictMode>,
  );

// css: the start of the name of the stylesheet that the page loads with its own code, if any.
export const pages = [
  {
    path: "/",
    file: "index.html",
    css: "LandingPage",
    title: HOME_TITLE,
    description: undefined, // the one in index.html
    render: () => html(<LandingPage user={null} />),
  },
  {
    path: "/privacy",
    file: "privacy.html",
    css: undefined,
    title: pageTitle("Privacy"),
    description:
      "What TrackLane stores about you, where it is, how long it stays, and how to get a copy or have it deleted.",
    render: () => html(<PrivacyPage />),
  },
];
