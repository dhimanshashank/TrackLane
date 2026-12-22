import type { RouteObject } from "react-router";
import { GuestOnly, RequireAuth } from "../features/auth/guards";
import { SignInPage } from "../features/auth/SignInPage";
import { SignUpPage } from "../features/auth/SignUpPage";
import { CrashPage } from "../pages/CrashPage";
import { NotFound } from "../pages/NotFound";
import { PlaceholderPage } from "../pages/PlaceholderPage";
import { ItemListPage } from "../features/items/ItemListPage";
import { ItemPage } from "../features/record/ItemPage";
import { WorkspaceLayout } from "../features/shell/WorkspaceLayout";
import { WorkspaceRedirect } from "../features/shell/WorkspaceRedirect";

// Layout routes without a path: they add a check around their children.
export const routes: RouteObject[] = [
  {
    // One error page for every screen below it.
    errorElement: <CrashPage />,
    children: appRoutes(),
  },
];

function appRoutes(): RouteObject[] {
  return [
    {
      element: <RequireAuth />,
      children: [
        { path: "/", element: <WorkspaceRedirect /> },
        {
          path: "/w/:workspaceId",
          element: <WorkspaceLayout />,
          children: [
            { index: true, element: <ItemListPage /> },
            { path: "items/:number", element: <ItemPage /> },
            {
              path: "mcp",
              element: (
                <PlaceholderPage
                  title="MCP & agents"
                  text="Agents will read a round and write back to it from v0.5. Until then, copy a round from the item page."
                />
              ),
            },
            {
              path: "profile",
              element: (
                <PlaceholderPage title="Profile" text="Your profile arrives in the next phase." />
              ),
            },
            {
              path: "settings",
              element: (
                <PlaceholderPage title="Settings" text="Settings arrive in the next phase." />
              ),
            },
          ],
        },
      ],
    },
    {
      element: <GuestOnly />,
      children: [
        { path: "/signin", element: <SignInPage /> },
        { path: "/signup", element: <SignUpPage /> },
      ],
    },
    { path: "*", element: <NotFound /> },
  ];
}
