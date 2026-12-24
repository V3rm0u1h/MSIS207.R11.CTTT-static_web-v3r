import { McpServer, type CallToolResult } from '@modelcontextprotocol/server';
import type { Browser } from '@playwright/test';
import { z } from 'zod';
import { applyPatch } from './applyPatch';
import { auditWcag } from './auditWcag';
import { checkEnvLeaks } from './checkEnvLeaks';
import { ToolFailure, Workspace } from './workspace';

export const SERVER_INFO = { name: 'mcp-audit-server', version: '2.0.0' } as const;
export const TOOL_NAMES = ['check_env_leaks', 'audit_wcag', 'apply_patch'] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

export interface AuditServerOptions {
  workspaceRoot: string;
  auditBaseUrl: string;
  browserChannel?: string;
  /** Tests share one browser between calls. */
  browser?: Browser;
}

const relPath = z.string().min(1).max(260);

/** Diagnostics go to stderr (console.error) only: stdout carries JSON-RPC frames. */
const log = (message: string) => {
  console.error(`[mcp-audit-server] ${message}`);
};

const ok = (summary: string, data: unknown): CallToolResult => ({ content: [{ type: 'text', text: `${summary}\n${JSON.stringify(data)}` }] });

/**
 * Strict recoverable error flags: a non-fatal failure is returned as
 * `isError: true` with a readable message, so the model can correct its next
 * call instead of the whole request failing.
 */
async function guard(tool: ToolName, run: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await run();
  } catch (err) {
    const message = err instanceof ToolFailure ? `${err.code}: ${err.message}` : `INTERNAL: ${tool} failed (${err instanceof Error ? err.message : String(err)})`;
    log(`${tool} failed: ${message}`);
    return { isError: true, content: [{ type: 'text', text: `Scan failed: ${message}` }] };
  }
}

/** v2 API: every tool goes through server.registerTool (the v1 server.tool() API is gone). */
export function createAuditServer({ workspaceRoot, auditBaseUrl, browserChannel, browser }: AuditServerOptions): McpServer {
  const ws = new Workspace(workspaceRoot);
  const server = new McpServer(SERVER_INFO, { capabilities: { tools: {} } });

  server.registerTool(
    'check_env_leaks',
    {
      description: 'READ-ONLY. Scans project src/ for hardcoded API keys, secrets, or Heroku URLs. Values are redacted in the result.',
      inputSchema: z.object({ dir: relPath.describe('Directory relative to the project root, e.g. "src" or "."') }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ dir }) =>
      guard('check_env_leaks', async () => {
        log(`[INFO] Scanning directory ${dir} for leaks...`);
        const report = await checkEnvLeaks(ws, dir);
        return ok(report.clean ? `Clean: Zero leaked credentials detected in ${report.dir} (${report.scannedFiles} files).` : `${report.findings.length} leak(s) in ${report.dir}.`, report);
      }),
  );

  server.registerTool(
    'audit_wcag',
    {
      description: 'READ-ONLY. Opens a route of the locally served app in a real browser and runs axe-core with WCAG 2.2 AA rules.',
      inputSchema: z.object({ route: z.string().min(1).max(300).describe('Path on the local app, e.g. "/"') }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ route }) =>
      guard('audit_wcag', async () => {
        const report = await auditWcag(route, { baseUrl: auditBaseUrl, ...(browserChannel ? { channel: browserChannel } : {}), ...(browser ? { browser } : {}) });
        return ok(report.passed ? `${report.url}: no WCAG 2.2 AA violations.` : `${report.url}: ${report.violations.length} WCAG 2.2 AA violation(s).`, report);
      }),
  );

  server.registerTool(
    'apply_patch',
    {
      description:
        'MUTATING: writes to disk. Applies one unified diff to one project file; it must apply cleanly and may not add innerHTML-style sinks. Never call it without human approval.',
      inputSchema: z.object({ path: relPath, diff: z.string().min(10).max(20_000).describe('A unified diff for exactly this file') }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    async ({ path, diff }) =>
      guard('apply_patch', async () => {
        const result = await applyPatch(ws, path, diff);
        log(`apply_patch wrote ${result.path} (+${result.linesAdded} -${result.linesRemoved})`);
        return ok(`Patched ${result.path} (+${result.linesAdded} -${result.linesRemoved}).`, result);
      }),
  );
  return server;
}

export function readServerEnv(env: NodeJS.ProcessEnv = process.env): AuditServerOptions {
  const parsed = z
    .object({
      MCP_WORKSPACE_ROOT: z.string().min(1).default(process.cwd()),
      MCP_AUDIT_BASE_URL: z.url().default('http://127.0.0.1:5241'),
      MCP_BROWSER_CHANNEL: z.enum(['msedge', 'chrome', 'chromium']).optional(),
    })
    .parse(env);
  return { workspaceRoot: parsed.MCP_WORKSPACE_ROOT, auditBaseUrl: parsed.MCP_AUDIT_BASE_URL, ...(parsed.MCP_BROWSER_CHANNEL ? { browserChannel: parsed.MCP_BROWSER_CHANNEL } : {}) };
}
