import { useEffect } from "react";

// Clean lifecycle + fallback guard (HW2 brief, slide 27):
// - feature-detected with 'modelContext' in navigator (no API → no-op);
// - registered in useEffect, unregistered by name on unmount;
// - `createTools` must be stable (module-level or useCallback).
export function useWebMcpTools(createTools) {
    useEffect(() => {
        if (typeof navigator === "undefined" || !("modelContext" in navigator)) return undefined;
        const mc = navigator.modelContext;
        const tools = createTools();
        const registered = [];
        for (const tool of tools) {
            try {
                mc.registerTool(tool);
                registered.push(tool.name);
            } catch (err) {
                console.warn(`WebMCP: could not register ${tool.name}`, err);
            }
        }
        return () => {
            for (const name of registered) {
                try {
                    mc.unregisterTool(name);
                } catch {
                    // Already gone (navigation, agent detached): nothing to leak.
                }
            }
        };
    }, [createTools]);
}
