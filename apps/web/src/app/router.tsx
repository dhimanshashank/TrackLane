import { createBrowserRouter } from "react-router";
import { Home } from "../pages/Home";
import { NotFound } from "../pages/NotFound";

export const router = createBrowserRouter([
  { path: "/", element: <Home /> },
  // Later: /signin, /signup, /w/:workspaceId, /w/:workspaceId/items/:number
  { path: "*", element: <NotFound /> },
]);
