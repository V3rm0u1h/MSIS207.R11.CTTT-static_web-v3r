import { readEnv } from './config.js';
import { createHttpServer } from './http/createHttpServer.js';
import { parseAllowedOrigins } from './http/originGuard.js';
import { SERVER_INFO } from './server/createServer.js';
import { createStderrLogger } from './server/log.js';

const log = createStderrLogger(`${SERVER_INFO.name}:http`);
const env = readEnv();
const { server, listen } = createHttpServer({
  workspaceRoot: env.MCP_WORKSPACE_ROOT,
  allowedOrigins: parseAllowedOrigins(env.MCP_ALLOWED_ORIGINS),
  logger: log,
  port: env.MCP_HTTP_PORT,
});

const address = await listen();
log.info('Streamable HTTP MCP endpoint ready', { url: `http://${address.address}:${address.port}/mcp` });

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
