import { useEffect } from "react";
import { queryClips } from "../mcp/queryClips";

// Exposes the dashboard's evidence data to in-browser AI agents through the
// W3C WebMCP API. Read-only, feature-detected, and torn down on unmount.
export function useEvidenceMcp() {
  useEffect(() => {
    if (!('modelContext' in navigator)) return;

    navigator.modelContext.registerTool({
      name: 'searchEvidenceClips',
      description:
        'Query FPS telemetry and handcam clips by player',
      parameters: {
        type: 'object',
        properties: { player: { type: 'string' } }
      },
      readOnlyHint: true,
      execute: async ({ player }) => queryClips(player)
    });

    return () =>
      navigator.modelContext.unregisterTool('searchEvidenceClips');
  }, []);
}
