import { McpServer, type CallToolResult } from '@modelcontextprotocol/server';
import type { Browser } from 'playwright';
import * as z from 'zod/v4';
import { proposeA11yPatch } from '../tools/a11yPatch.js';
import { scanEnvSecrets } from '../tools/envSecrets.js';
import { auditWcagRoute } from '../tools/wcagRoute.js';
import { createStderrLogger, type Logger } from './log.js';
import { ToolFailure, Workspace } from './workspace.js';

export const SERVER_INFO = { name: 'lab6-hw2-webdev-qa', version: '1.0.0' } as const;
export const TOOL_NAMES = ['scan_env_secrets', 'audit_wcag_route', 'propose_a11y_patch'] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

const relPath = z.string().min(1).max(260).describe('Path relative to the workspace root, e.g. "." or "src/App.tsx"');

export const ScanInput = z.object({ path: relPath.default('.') }).strict();
export const ScanOutput = z.object({
  root: z.string(),
  scannedFiles: z.number().int().nonnegative(),
  astParsedFiles: z.number().int().nonnegative(),
  envFiles: z.array(z.object({ file: z.string(), tracked: z.boolean(), gitignored: z.boolean() })),
  findings: z.array(
    z.object({
      severity: z.enum(['high', 'medium', 'info']),
      rule: z.string(),
      source: z.enum(['regex', 'ast', 'git']),
      file: z.string(),
      line: z.number().int().positive(),
      preview: z.string(),
      message: z.string(),
    }),
  ),
  passed: z.boolean(),
});

export const AuditInput = z
  .object({ route: z.string().min(1).max(300).describe('Path on the configured loopback app, e.g. "/" or "/feed.html"') })
  .strict();
export const AuditOutput = z.object({
  route: z.string(),
  url: z.string(),
  title: z.string(),
  status: z.number().int().nullable(),
  nodeCount: z.number().int().nonnegative(),
  tree: z.string(),
  findings: z.array(
    z.object({
      source: z.enum(['aria-tree', 'axe']),
      rule: z.string(),
      wcag: z.string(),
      impact: z.enum(['critical', 'serious', 'moderate', 'minor']),
      target: z.string(),
      message: z.string(),
    }),
  ),
  passed: z.boolean(),
});

export const PatchInput = z
  .object({
    path: relPath,
    search: z.string().min(1).max(4000).describe('Exact text to replace; must occur exactly once in the file'),
    replace: z.string().max(4000).describe('Accessible replacement text'),
    reason: z.string().min(3).max(300).describe('Why the change is needed, shown to the human approver'),
    wcag: z.string().min(3).max(80).describe('WCAG 2.2 success criterion addressed, e.g. "4.1.2 Name, Role, Value"'),
  })
  .strict();
export const PatchOutput = z.object({
  path: z.string(),
  patchFile: z.string(),
  diff: z.string(),
  linesAdded: z.number().int().nonnegative(),
  linesRemoved: z.number().int().nonnegative(),
  reason: z.string(),
  wcag: z.string(),
  applied: z.literal(false),
});

/** Recoverable error frame: the model can read it and correct its next call. */
export function toolError(message: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: message }] };
}

/**
 * Success: structured content plus the same JSON in a text block, because some
 * hosts (the AI SDK MCP adapter among them) pass only `content` to the model.
 */
function ok(structured: Record<string, unknown>, summary: string): CallToolResult {
  return { content: [{ type: 'text', text: `${summary}\n${JSON.stringify(structured)}` }], structuredContent: structured };
}

async function guard(log: Logger, tool: ToolName, run: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ToolFailure) {
      log.warn(`${tool} failed`, { code: error.code, message: error.message });
      return toolError(`${error.code}: ${error.message}`);
    }
    log.error(`${tool} crashed`, error);
    return toolError(`INTERNAL: ${tool} could not complete; see the server log (stderr)`);
  }
}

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
  const ws = new Workspace(workspaceRoot);
  const log = logger ?? createStderrLogger(SERVER_INFO.name);
  const server = new McpServer(SERVER_INFO, { capabilities: { tools: {} } });

  server.registerTool(
    'scan_env_secrets',
    {
      title: 'Scan for exposed secrets',
      description:
        'READ-ONLY. Scan workspace files for exposed API keys (regex over raw text), unmasked tokens and browser-exposed secret env vars (AST over JS/TS), and .env files that are committed or not git-ignored. Secrets are always redacted in the output.',
      inputSchema: ScanInput,
      outputSchema: ScanOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ path }) =>
      guard(log, 'scan_env_secrets', async () => {
        const report = await scanEnvSecrets(ws, path);
        const high = report.findings.filter((f) => f.severity === 'high').length;
        return ok({ ...report }, `${report.root}: ${report.scannedFiles} files, ${high} high-severity finding(s)`);
      }),
  );

  server.registerTool(
    'audit_wcag_route',
    {
      title: 'Audit a route for WCAG 2.2 AA',
      description:
        'READ-ONLY. Open a route of the locally served app in a real browser (Playwright), inspect its accessibility tree and run axe-core with WCAG 2.2 AA rules. Only paths on the configured loopback origin are allowed.',
      inputSchema: AuditInput,
      outputSchema: AuditOutput,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ route }) =>
      guard(log, 'audit_wcag_route', async () => {
        const report = await auditWcagRoute(route, { baseUrl: auditBaseUrl, channel: browserChannel, ...(browser ? { browser } : {}) });
        return ok({ ...report }, `${report.url}: ${report.findings.length} WCAG finding(s), ${report.nodeCount} tree nodes`);
      }),
  );

  server.registerTool(
    'propose_a11y_patch',
    {
      title: 'Propose an accessibility patch [MUTATING]',
      description:
        'MUTATING: writes a unified diff to .a11y-patches/ in the workspace (the source file is not changed). Requires explicit human approval before every call. Replace one exact, unique snippet with an accessible version.',
      inputSchema: PatchInput,
      outputSchema: PatchOutput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (input) =>
      guard(log, 'propose_a11y_patch', async () => {
        const result = await proposeA11yPatch(ws, input);
        log.info('propose_a11y_patch wrote a patch file', { patchFile: result.patchFile, path: result.path });
        return ok({ ...result }, `wrote ${result.patchFile} (+${result.linesAdded} -${result.linesRemoved}); not applied`);
      }),
  );

  return server;
}
