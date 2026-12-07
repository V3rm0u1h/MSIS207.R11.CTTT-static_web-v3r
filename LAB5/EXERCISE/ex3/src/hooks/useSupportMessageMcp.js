import { useEffect } from "react";
import { useAuth } from "../context/AuthProvider";
import { createSendSupportMessageTool } from "../mcp/sendSupportMessage";

// Registers the consent-gated sendSupportMessage tool once; torn down on unmount.
export function useSupportMessageMcp() {
    const { getIdToken } = useAuth(); // stable (useCallback in AuthProvider)

    useEffect(() => {
        if (!("modelContext" in navigator)) return undefined;
        navigator.modelContext.registerTool(createSendSupportMessageTool({ getIdToken }));
        return () => navigator.modelContext.unregisterTool("sendSupportMessage");
    }, [getIdToken]);
}
