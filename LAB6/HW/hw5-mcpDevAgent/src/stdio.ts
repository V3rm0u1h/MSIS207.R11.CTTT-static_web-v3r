/**
 * stdio entry. stdout belongs to JSON-RPC frames; the logger and every
 * diagnostic use stderr. console.log/info/debug are re-pointed at stderr as a
 * last line of defence against a dependency printing to stdout mid-frame.
 */
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { readEnv } from './config.js';
import { createQaServer, SERVER_INFO } from './server/createServer.js';
import { createStderrLogger } from './server/log.js';

const log = createStderrLogger(`${SERVER_INFO.name}:stdio`);
const toStderr = (...args: unknown[]) => log.warn('console output redirected to stderr', args.map(String).join(' '));
console.log = toStderr;
console.info = toStderr;
console.debug = toStderr;

const env = readEnv();
serveStdio(
  () => createQaServer({ workspaceRoot: env.MCP_WORKSPACE_ROOT, auditBaseUrl: env.MCP_AUDIT_BASE_URL, browserChannel: env.MCP_BROWSER_CHANNEL, logger: log }),
  { onerror: (error) => log.error('stdio transport error', error) },
);
log.info('stdio server ready', { workspace: env.MCP_WORKSPACE_ROOT, auditBaseUrl: env.MCP_AUDIT_BASE_URL });
