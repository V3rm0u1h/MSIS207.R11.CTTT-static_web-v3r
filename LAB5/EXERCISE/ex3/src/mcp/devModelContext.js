// Development-only WebMCP shim. Browsers do not ship navigator.modelContext
// yet; this provides the subset the app uses so tools can be exercised by a
// simulated agent. Never replaces a native implementation and is only loaded
// when import.meta.env.DEV && VITE_WEBMCP_DEV_SHIM === "true" (see main.jsx).
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import ConsentDialog from "../components/ConsentDialog";

export function createDevModelContext({ container = document.body } = {}) {
    const tools = new Map();
    const queue = [];
    let active = null;
    let root = null;
    let host = null;

    function showNext() {
        if (active || queue.length === 0) return;
        active = queue.shift();
        if (!root) {
            host = document.createElement("div");
            host.setAttribute("data-webmcp-consent", "");
            container.appendChild(host);
            root = createRoot(host);
        }
        const request = active;
        root.render(
            createElement(ConsentDialog, {
                key: request.id,
                prompt: request.prompt,
                onResolve: (approved) => {
                    request.resolve(approved === true);
                    active = null;
                    root.render(null);
                    showNext();
                }
            })
        );
    }

    let nextId = 0;
    return {
        registerTool(tool) {
            if (!tool || typeof tool.name !== "string" || typeof tool.execute !== "function") {
                throw new TypeError("registerTool requires { name, execute }");
            }
            tools.set(tool.name, tool);
        },
        unregisterTool(name) {
            tools.delete(name);
        },
        // Human confirmation rendered by the page itself (trusted UI).
        requestUserInteraction({ type, prompt } = {}) {
            if (type !== "confirm" || typeof prompt !== "string") return Promise.resolve(false);
            return new Promise((resolve) => {
                queue.push({ id: ++nextId, prompt, resolve });
                showNext();
            });
        },
        // Dev-only helpers for a simulated agent (not part of the standard).
        listTools() {
            return [...tools.values()].map(({ name, description, parameters, readOnlyHint }) => ({
                name, description, parameters, readOnlyHint
            }));
        },
        async callTool(name, args = {}) {
            const tool = tools.get(name);
            if (!tool) throw new Error(`Unknown tool: ${name}`);
            return tool.execute(args);
        }
    };
}

export function installDevModelContext(options) {
    if ("modelContext" in navigator) return false; // native wins
    Object.defineProperty(navigator, "modelContext", {
        value: createDevModelContext(options),
        configurable: true
    });
    return true;
}
