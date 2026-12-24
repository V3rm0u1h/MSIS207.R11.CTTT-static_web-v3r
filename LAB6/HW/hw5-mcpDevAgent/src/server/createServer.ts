import { McpServer } from '@modelcontextprotocol/server';
import type { Browser } from 'playwright';
import { registerA11yPatchTool } from '../tools/a11yPatch.js';
import { registerWcagTool } from '../tools/auditWcag.js';
import type { ToolContext } from '../tools/context.js';
import { registerScanEnvSecretsTool } from '../tools/scanEnvSecrets.js';
import { createStderrLogger, type Logger } from './log.js';
import { Workspace } from './workspace.js';

export { AuditInput, AuditOutput } from '../tools/auditWcag.js';
export { PatchInput, PatchOutput } from '../tools/a11yPatch.js';
export { ScanInput, ScanOutput } from '../tools/scanEnvSecrets.js';
export { toolError } from '../tools/context.js';

export const SERVER_INFO = { name: 'lab6-hw5-mcp-dev-agent', version: '2.0.0' } as const;
export const TOOL_NAMES = ['scan_env_secrets', 'audit_wcag_route', 'propose_a11y_patch'] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

export interface ServerOptions {
  workspaceRoot: string;
  auditBaseUrl: string;
  browserChannel?: 'msedge' | 'chrome' | 'chromium';
  /** Tests share one browser across calls. */
  browser?: Browser;
  logger?: Logger;
}

/** One fully registered McpServer per connection (stdio) or per request (Streamable HTTP). */
export function createQaServer({ workspaceRoot, auditBaseUrl, browserChannel = 'msedge', browser, logger }: ServerOptions): McpServer {
  const ctx: ToolContext = {
    ws: new Workspace(workspaceRoot),
    log: logger ?? createStderrLogger(SERVER_INFO.name),
    auditBaseUrl,
    browserChannel,
    ...(browser ? { browser } : {}),
  };
  const server = new McpServer(SERVER_INFO, { capabilities: { tools: {} } });
  registerScanEnvSecretsTool(server, ctx);
  registerWcagTool(server, ctx);
  registerA11yPatchTool(server, ctx);
  return server;
}
