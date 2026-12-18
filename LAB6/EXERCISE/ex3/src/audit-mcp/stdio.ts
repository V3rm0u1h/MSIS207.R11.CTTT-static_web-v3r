/**
 * Sprint 3 audit MCP server over stdio.
 *   AUDIT_ROOT=<dir to audit> npx tsx src/audit-mcp/stdio.ts
 * stdout = JSON-RPC only; diagnostics go to stderr (see ./AGENTS.md).
 */
import path from 'node:path';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import { AUDIT_SERVER_INFO, createAuditServer } from './createAuditServer.js';
import { createStderrLogger } from './log.js';

const env = z.object({ AUDIT_ROOT: z.string().min(1).default(process.cwd()) }).parse(process.env);
const root = path.resolve(env.AUDIT_ROOT);
const log = createStderrLogger(`${AUDIT_SERVER_INFO.name}:stdio`);

serveStdio(() => createAuditServer({ root, logger: log }), { onerror: (e) => { log.error('stdio transport error', e); } });
log.info('audit MCP server ready', { root });
