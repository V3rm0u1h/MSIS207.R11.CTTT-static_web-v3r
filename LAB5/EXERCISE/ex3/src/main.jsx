import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/tailwind.css";
import "./styles/theme.css";
import "./styles/layout.css";
import "./styles/reels.css";
import "./styles/chat.css";

const container = document.getElementById("root");
if (!container) {
    throw new Error("Missing #root element in index.html");
}

const render = () =>
    createRoot(container).render(
        <StrictMode>
            <App />
        </StrictMode>
    );

// Dev-only WebMCP shim, installed before the first render so tools register.
// The whole branch is dropped from production builds (import.meta.env.DEV).
if (import.meta.env.DEV && import.meta.env.VITE_WEBMCP_DEV_SHIM === "true") {
    import("./mcp/devModelContext")
        .then(({ installDevModelContext }) => installDevModelContext())
        .finally(render);
} else {
    render();
}
