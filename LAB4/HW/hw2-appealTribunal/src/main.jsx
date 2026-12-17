import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { createRoutes } from "./routes.jsx";
import "./index.css";

const root = document.querySelector("#root");
if (!(root instanceof HTMLElement)) {
    throw new TypeError("index.html must contain the #root mount point");
}

const router = createBrowserRouter(createRoutes());

// One root, one render: the route tree mounts top-down (Rule 4).
createRoot(root).render(
    <StrictMode>
        <RouterProvider router={router} />
    </StrictMode>
);
