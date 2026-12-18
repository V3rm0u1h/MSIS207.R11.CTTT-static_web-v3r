/**
 * stdio entry. stdout belongs to JSON-RPC; the logger and every diagnostic
 * use stderr. console.log is re-pointed at stderr as a last line of defence
 * against a dependency printing to stdout and corrupting a frame.
 */
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { readEnv } from './config.js';
import { createWebDevServer, SERVER_INFO } from './server/createServer.js';
import { createStderrLogger } from './server/log.js';

const log = createStderrLogger(`${SERVER_INFO.name}:stdio`);
console.log = (...args: unknown[]) => log.warn('console.log redirected to stderr', args.map(String).join(' '));
console.info = console.log;

const env = readEnv();
serveStdio(() => createWebDevServer({ workspaceRoot: env.MCP_WORKSPACE_ROOT, logger: log }), {
  onerror: (error) => log.error('stdio transport error', error),
});
log.info('stdio server ready', { workspace: env.MCP_WORKSPACE_ROOT });
