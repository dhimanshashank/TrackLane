import type { RouteObject } from "react-router";
import { GuestOnly, RequireAuth } from "../features/auth/guards";
import { APP_HOME } from "../features/auth/safe-next";
import { SignInPage } from "../features/auth/SignInPage";
import { SignUpPage } from "../features/auth/SignUpPage";
import { WelcomePage } from "../features/auth/WelcomePage";
import { ProfilePage } from "../features/account/ProfilePage";
import { SettingsPage } from "../features/account/SettingsPage";
import { CrashPage } from "../pages/CrashPage";
import { NotFound } from "../pages/NotFound";
import { PlaceholderPage } from "../pages/PlaceholderPage";
import { PrivacyPage } from "../pages/PrivacyPage";
import { HomePage } from "../features/landing/HomePage";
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
    { path: "/", element: <HomePage /> },
    // For everybody, signed in or not.
    { path: "/privacy", element: <PrivacyPage /> },
    {
      element: <RequireAuth />,
      children: [
        { path: APP_HOME, element: <WorkspaceRedirect /> },
        { path: "/welcome", element: <WelcomePage /> },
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
            { path: "profile", element: <ProfilePage /> },
            { path: "settings", element: <SettingsPage /> },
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
