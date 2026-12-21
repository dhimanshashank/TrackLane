import type { RouteObject } from "react-router";
import { GuestOnly, RequireAuth } from "../features/auth/guards";
import { SignInPage } from "../features/auth/SignInPage";
import { SignUpPage } from "../features/auth/SignUpPage";
import { Home } from "../pages/Home";
import { NotFound } from "../pages/NotFound";

// Layout routes without a path: they add a check around their children.
export const routes: RouteObject[] = [
  {
    element: <RequireAuth />,
    // Later: /w/:workspaceId, /w/:workspaceId/items/:number
    children: [{ path: "/", element: <Home /> }],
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
