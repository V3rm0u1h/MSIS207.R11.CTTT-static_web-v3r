// Development-only WebMCP shim (continued from LAB5/EXERCISE/ex3). Browsers
// do not ship navigator.modelContext yet; this provides the subset the app
// uses so a simulated agent (Playwright, the dev console) can call tools.
// Loaded only when import.meta.env.DEV && VITE_WEBMCP_DEV_SHIM === "true".
//
// Like the draft spec, execute() receives (input, client) and
// client.requestUserInteraction(callback) runs a page-owned UI callback while
// the agent waits; the callback's result is returned to the tool.
export function createDevModelContext() {
    const tools = new Map();

    const client = {
        async requestUserInteraction(callback) {
            if (typeof callback !== "function") throw new TypeError("requestUserInteraction needs a callback");
            return callback();
        }
    };

    return {
        registerTool(tool) {
            if (!tool || typeof tool.name !== "string" || typeof tool.execute !== "function") {
                throw new TypeError("registerTool requires { name, execute }");
            }
            if (tools.has(tool.name)) throw new Error(`Tool already registered: ${tool.name}`);
            tools.set(tool.name, tool);
        },
        unregisterTool(name) {
            tools.delete(name);
        },
        // Dev-only helpers for a simulated agent (not part of the standard).
        listTools() {
            return [...tools.values()].map(({ name, description, inputSchema, annotations }) => ({
                name, description, inputSchema, annotations
            }));
        },
        async callTool(name, input = {}) {
            const tool = tools.get(name);
            if (!tool) throw new Error(`Unknown tool: ${name}`);
            return tool.execute(input, client);
        }
    };
}

export function installDevModelContext() {
    if ("modelContext" in navigator) return false; // a native implementation wins
    Object.defineProperty(navigator, "modelContext", { value: createDevModelContext(), configurable: true });
    return true;
}
