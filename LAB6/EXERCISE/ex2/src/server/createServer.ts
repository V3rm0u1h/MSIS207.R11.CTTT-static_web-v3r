import { McpServer, type CallToolResult } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { inspectMarkup, lintMarkup } from './markup.js';
import { createStderrLogger, type Logger } from './log.js';
import { ToolFailure, Workspace } from './workspace.js';

export const SERVER_INFO = { name: 'lab6-webdev-tools', version: '1.0.0' } as const;

const relPath = z
  .string()
  .min(1)
  .max(260)
  .describe('File path relative to the workspace root, e.g. "index.html" or "src/Feed.tsx"');

export const InspectInput = z.object({ path: relPath }).strict();
export const InspectOutput = z.object({
  path: z.string(),
  bytes: z.number().int().nonnegative(),
  lineCount: z.number().int().nonnegative(),
  tagCounts: z.record(z.string(), z.number().int().nonnegative()),
  divCount: z.number().int().nonnegative(),
  semanticCount: z.number().int().nonnegative(),
  divRatio: z.number().min(0).max(1),
});

export const LintInput = z.object({ path: relPath }).strict();
export const LintOutput = z.object({
  path: z.string(),
  passed: z.boolean(),
  findings: z.array(
    z.object({
      rule: z.enum(['clickable-div', 'unsafe-html-sink', 'div-soup']),
      line: z.number().int().positive(),
      message: z.string(),
      snippet: z.string(),
    }),
  ),
});

export const PatchInput = z
  .object({
    path: relPath,
    search: z.string().min(1).max(4000).describe('Exact text to replace; must occur exactly once'),
    replace: z.string().max(4000).describe('Replacement text'),
    reason: z.string().min(3).max(300).describe('Why this repair is needed (shown to the human reviewer)'),
  })
  .strict();
export const PatchOutput = z.object({
  path: z.string(),
  applied: z.literal(true),
  bytesBefore: z.number().int().nonnegative(),
  bytesAfter: z.number().int().nonnegative(),
  reason: z.string(),
});

/** The error frame protocol: a recoverable failure the LLM can read and self-correct from. */
export function toolError(message: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: message }] };
}

/**
 * Success result. The spec asks tools that return structuredContent to also
 * serialise it into a text block: hosts such as the AI SDK MCP adapter pass
 * only `content` to the model, so a bare summary would hide the data.
 */
function ok<T extends Record<string, unknown>>(structured: T, summary: string): CallToolResult {
  return {
    content: [{ type: 'text', text: `${summary}\n${JSON.stringify(structured)}` }],
    structuredContent: structured,
  };
}

async function guard(log: Logger, tool: string, run: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ToolFailure) {
      log.warn(`${tool} failed`, { code: error.code, message: error.message });
      return toolError(`${error.code}: ${error.message}`);
    }
    log.error(`${tool} crashed`, error);
    return toolError(`INTERNAL: ${tool} could not complete; see server stderr`);
  }
}

export interface ServerOptions {
  workspaceRoot: string;
  logger?: Logger;
}

/** Factory: one fully-registered McpServer per connection / request. */
export function createWebDevServer({ workspaceRoot, logger }: ServerOptions): McpServer {
  const ws = new Workspace(workspaceRoot);
  const log = logger ?? createStderrLogger(SERVER_INFO.name);
  const server = new McpServer(SERVER_INFO, { capabilities: { tools: {} } });

  server.registerTool(
    'inspect_component',
    {
      title: 'Inspect component markup',
      description:
        'Read one HTML/JSX/TSX file in the workspace and count its element tags, <div> usage and semantic elements. Read-only.',
      inputSchema: InspectInput,
      outputSchema: InspectOutput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ path }) =>
      guard(log, 'inspect_component', async () => {
        const { absolute, text } = await ws.read(path);
        const result = { path: ws.display(absolute), ...inspectMarkup(text) };
        return ok(result, `${result.path}: ${result.divCount} div / ${result.semanticCount} semantic elements`);
      }),
  );

  server.registerTool(
    'lint_semantic_markup',
    {
      title: 'Lint semantic markup and XSS sinks',
      description:
        'Scan one HTML/JSX/TSX file for clickable <div> elements, HTML-string sinks (innerHTML, dangerouslySetInnerHTML, ...) and div soup. Read-only.',
      inputSchema: LintInput,
      outputSchema: LintOutput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ path }) =>
      guard(log, 'lint_semantic_markup', async () => {
        const { absolute, text } = await ws.read(path);
        const findings = lintMarkup(text);
        const result = { path: ws.display(absolute), passed: findings.length === 0, findings };
        return ok(result, `${result.path}: ${findings.length} finding(s)`);
      }),
  );

  server.registerTool(
    'apply_patch',
    {
      title: 'Apply a repair patch',
      description:
        'Replace one exact, unique snippet in a workspace file. State-mutating: hosts must ask a human before running it.',
      inputSchema: PatchInput,
      outputSchema: PatchOutput,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    async ({ path, search, replace, reason }) =>
      guard(log, 'apply_patch', async () => {
        const { absolute, text } = await ws.read(path);
        // Models send LF; Windows checkouts are often CRLF. Match the file's line endings.
        if (text.includes('\r\n') && !search.includes('\r\n')) {
          search = search.replace(/\n/g, '\r\n');
          replace = replace.replace(/\n/g, '\r\n');
        }
        const first = text.indexOf(search);
        if (first === -1) throw new ToolFailure('PATCH_NO_MATCH', `search text not found in ${path}`);
        if (text.indexOf(search, first + search.length) !== -1) {
          throw new ToolFailure('PATCH_AMBIGUOUS', `search text occurs more than once in ${path}; include more context`);
        }
        const next = text.slice(0, first) + replace + text.slice(first + search.length);
        await ws.write(absolute, next);
        log.info('apply_patch wrote file', { path, reason });
        const result = {
          path: ws.display(absolute),
          applied: true as const,
          bytesBefore: Buffer.byteLength(text, 'utf8'),
          bytesAfter: Buffer.byteLength(next, 'utf8'),
          reason,
        };
        return ok(result, `patched ${result.path} (${result.bytesBefore} -> ${result.bytesAfter} bytes)`);
      }),
  );

  return server;
}
