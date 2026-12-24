import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AuthProvider } from "./auth/AuthProvider";
import "./styles.css";

// React 19 concurrent root (0.1 "Purge Legacy ReactDOM.render").
const container = document.getElementById("root");
if (!(container instanceof HTMLElement)) throw new TypeError("#root element is missing from index.html");

createRoot(container).render(
    <StrictMode>
        <AuthProvider>
            <App />
        </AuthProvider>
    </StrictMode>
);
