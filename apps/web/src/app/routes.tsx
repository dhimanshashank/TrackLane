import type { RouteObject } from "react-router";
import { GuestOnly, RequireAuth } from "../features/auth/guards";
import { SignInPage } from "../features/auth/SignInPage";
import { SignUpPage } from "../features/auth/SignUpPage";
import { CrashPage } from "../pages/CrashPage";
import { NotFound } from "../pages/NotFound";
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
