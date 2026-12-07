import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/theme.css";
import "./styles/layout.css";
import "./styles/reels.css";
import "./styles/chat.css";

const container = document.getElementById("root");
if (!container) {
    throw new Error("Missing #root element in index.html");
}

createRoot(container).render(
    <StrictMode>
        <App />
    </StrictMode>
);
