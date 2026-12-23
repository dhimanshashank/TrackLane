import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/controls.css";
import "./styles/auth.css";
import "./styles/shell.css";
import "./styles/list.css";
import "./styles/drawer.css";
import "./styles/item.css";
import "./styles/palette.css";
import "./styles/account.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router/dom";
import { createQueryClient } from "./app/query-client";
import { router } from "./app/router";
import { applyTheme, readTheme } from "./lib/theme";

// Before the first render, so a light theme does not flash dark.
applyTheme(readTheme());

const queryClient = createQueryClient();

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing in index.html");

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
