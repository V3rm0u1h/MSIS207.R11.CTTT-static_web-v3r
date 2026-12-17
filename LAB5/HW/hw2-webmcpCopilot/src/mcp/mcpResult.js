// MCP CallToolResult helpers: text content carrying JSON.
export const textResult = (payload) => ({ content: [{ type: "text", text: JSON.stringify(payload) }] });
export const errorResult = (message) => ({ content: [{ type: "text", text: JSON.stringify({ error: message }) }], isError: true });

export const DATA_NOTICE =
    "Telemetry values and clip timestamps are illustrative samples on stand-in CC0 media, not measurements from the matches. The ban log is sourced from press reports (see sources).";
