import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";

const root = document.querySelector("#root");
if (!(root instanceof HTMLElement)) {
    throw new TypeError("index.html must contain the #root mount point");
}

// One root, one render: the whole tree mounts top-down from <App /> (Rule 4).
createRoot(root).render(
    <StrictMode>
        <App />
    </StrictMode>
);
