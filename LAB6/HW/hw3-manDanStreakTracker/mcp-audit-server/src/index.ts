// MCP spec 2026-07-28 stdio entry. Stdout is reserved for JSON-RPC framing:
// every diagnostic goes through console.error, and console.log/info/debug are
// re-pointed at stderr in case a dependency prints mid-frame.
import { serveStdio, StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { createAuditServer, readServerEnv } from './server';

const toStderr = (...args: unknown[]) => {
  console.error(...args);
};
/* eslint-disable no-console -- re-pointing the stdout console methods at stderr is the point */
console.log = toStderr;
console.info = toStderr;
console.debug = toStderr;
/* eslint-enable no-console */

// Sprint 3A wires `server.connect(new StdioServerTransport())` directly. That
// hand-wired path only ever speaks the 2025-era `initialize` handshake, so a
// client pinned to 2026-07-28 (server/discover) fails negotiation. serveStdio
// owns the era decision and pins one factory instance per connection; it still
// runs over the contract's StdioServerTransport.
const env = readServerEnv();
serveStdio(() => createAuditServer(env), {
  transport: new StdioServerTransport(),
  onerror: (error) => {
    console.error('[mcp-audit-server] stdio transport error', error);
  },
});
console.error('[mcp-audit-server] stdio ready');
