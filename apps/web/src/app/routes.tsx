import type { RouteObject } from "react-router";
import { GuestOnly, RequireAuth } from "../features/auth/guards";
import { SignInPage } from "../features/auth/SignInPage";
import { SignUpPage } from "../features/auth/SignUpPage";
import { NotFound } from "../pages/NotFound";
import { ItemListPage } from "../features/items/ItemListPage";
import { ItemPlaceholder } from "../features/items/ItemPlaceholder";
import { WorkspaceLayout } from "../features/shell/WorkspaceLayout";
import { WorkspaceRedirect } from "../features/shell/WorkspaceRedirect";

// Layout routes without a path: they add a check around their children.
export const routes: RouteObject[] = [
  {
    element: <RequireAuth />,
    children: [
      { path: "/", element: <WorkspaceRedirect /> },
      {
        path: "/w/:workspaceId",
        element: <WorkspaceLayout />,
        children: [
          { index: true, element: <ItemListPage /> },
          // The item screen comes in W4.
          { path: "items/:number", element: <ItemPlaceholder /> },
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
