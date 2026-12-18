import { McpServer, type CallToolResult } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { AuditInputError, resolveInside } from './fsWalk.js';
import type { Logger } from './log.js';
import { scanEnvLeaks } from './tools/envLeaks.js';
import { auditWcagButtons } from './tools/wcagButtons.js';

export const AUDIT_SERVER_INFO = { name: 'lab6-audit-qa', version: '1.0.0' } as const;

const target = z
  .string()
  .min(1)
  .max(260)
  .default('.')
  .describe('Directory or file to scan, relative to the audit root (e.g. "src" or "src/feed/PostCard.tsx")');

export const EnvLeaksInput = z.object({ path: target }).strict();
export const EnvLeaksOutput = z.object({
  root: z.string(),
  scannedFiles: z.number().int().nonnegative(),
  envFiles: z.array(z.object({ file: z.string(), gitignored: z.boolean() })),
  findings: z.array(
    z.object({
      severity: z.enum(['high', 'medium', 'info']),
      rule: z.string(),
      file: z.string(),
      line: z.number().int().positive(),
      preview: z.string(),
      message: z.string(),
    }),
  ),
  passed: z.boolean(),
});

export const WcagInput = z.object({ path: target }).strict();
export const WcagOutput = z.object({
  root: z.string(),
  filesScanned: z.number().int().nonnegative(),
  buttonsFound: z.number().int().nonnegative(),
  findings: z.array(
    z.object({
      rule: z.string(),
      wcag: z.string(),
      file: z.string(),
      line: z.number().int().positive(),
      column: z.number().int().positive(),
      element: z.string(),
      message: z.string(),
    }),
  ),
  passed: z.boolean(),
});

/**
 * Error frame protocol: a defect found (or bad input) is a tool-level error
 * the host LLM can read and act on (`isError: true`), never a thrown
 * protocol error and never a crashed process. Structured data rides along
 * in structuredContent and, for content-only hosts, as JSON text.
 */
function result(structured: Record<string, unknown> & { passed: boolean }, summary: string): CallToolResult {
  return {
    ...(structured.passed ? {} : { isError: true }),
    content: [{ type: 'text', text: `${summary}\n${JSON.stringify(structured)}` }],
    structuredContent: structured,
  };
}

function inputError(error: unknown, log: Logger, tool: string): CallToolResult {
  if (error instanceof AuditInputError) {
    log.warn(`${tool} rejected input`, error.message);
    return { isError: true, content: [{ type: 'text', text: `INVALID_INPUT: ${error.message}` }] };
  }
  log.error(`${tool} crashed`, error);
  return { isError: true, content: [{ type: 'text', text: `INTERNAL: ${tool} failed; see server stderr` }] };
}

export function createAuditServer({ root, logger }: { root: string; logger: Logger }): McpServer {
  if (typeof root !== 'string' || root.trim() === '') throw new TypeError('Audit root must be a non-empty string');
  const server = new McpServer(AUDIT_SERVER_INFO, { capabilities: { tools: {} } });

  server.registerTool(
    'check_env_leaks',
    {
      title: 'Check for leaked secrets and un-ignored .env files',
      description:
        'Scan local source for hardcoded secrets and API keys (AWS, Google, GitHub, Stripe, Slack, PEM, secret-named literals), secrets exposed through VITE_/NEXT_PUBLIC_ env vars, and .env files not covered by .gitignore. Values are redacted. Returns isError: true when anything above info severity is found.',
      inputSchema: EnvLeaksInput,
      outputSchema: EnvLeaksOutput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ path }) => {
      try {
        const report = await scanEnvLeaks(root, resolveInside(root, path));
        const bad = report.findings.filter((f) => f.severity !== 'info').length;
        return result({ root: path, ...report }, report.passed ? `check_env_leaks: PASS (${report.scannedFiles} files)` : `check_env_leaks: FAIL, ${bad} leak(s) in ${report.scannedFiles} files`);
      } catch (error) {
        return inputError(error, logger, 'check_env_leaks');
      }
    },
  );

  server.registerTool(
    'audit_wcag_buttons',
    {
      title: 'Audit interactive elements for WCAG 2.2',
      description:
        'Parse JSX/TSX (AST) and HTML (parse5) and report clickable non-interactive elements (<div onClick>), buttons without an accessible name, role="button" without keyboard focus and <a> used as a button. Returns isError: true when any finding exists.',
      inputSchema: WcagInput,
      outputSchema: WcagOutput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ path }) => {
      try {
        const report = await auditWcagButtons(root, resolveInside(root, path));
        return result(
          { root: path, ...report },
          report.passed
            ? `audit_wcag_buttons: PASS (${report.buttonsFound} buttons in ${report.filesScanned} files)`
            : `audit_wcag_buttons: FAIL, ${report.findings.length} finding(s)`,
        );
      } catch (error) {
        return inputError(error, logger, 'audit_wcag_buttons');
      }
    },
  );

  return server;
}
