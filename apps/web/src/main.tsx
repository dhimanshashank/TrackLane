import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/controls.css";
import "./styles/loading.css";
import "./styles/auth.css";
import "./styles/shell.css";
import "./styles/list.css";
import "./styles/drawer.css";
import "./styles/item.css";
import "./styles/palette.css";
import "./styles/account.css";
import "./styles/agents.css";
import "./styles/tips.css";
import { StrictMode, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router/dom";
import { Tips } from "./components/Tips";
import { createQueryClient } from "./app/query-client";
import { router } from "./app/router";
import { appStarted } from "./lib/boot";
import { applyTheme, readTheme } from "./lib/theme";

applyTheme(readTheme());

const queryClient = createQueryClient();

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing in index.html");

function App() {
  // Runs after the effects of the first screen, so a screen that still waits already holds #boot.
  useLayoutEffect(appStarted, []);
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Tips />
    </QueryClientProvider>
  );
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
