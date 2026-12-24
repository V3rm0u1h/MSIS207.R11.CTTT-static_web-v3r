import { createHttpServer } from './http';
import { readServerEnv } from './server';

const { listen } = createHttpServer({ ...readServerEnv(), port: Number(process.env['MCP_HTTP_PORT'] ?? 4841) });
const address = await listen();
console.error(`[mcp-audit-server] Streamable HTTP on http://${address.address}:${address.port}/mcp`);
