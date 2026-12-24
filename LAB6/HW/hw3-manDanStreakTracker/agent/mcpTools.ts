import path from 'node:path';
import { createMCPClient } from '@ai-sdk/mcp';
import { StdioMCPTransport } from '@ai-sdk/mcp/mcp-stdio';
import type { ToolSet } from 'ai';

type Tool = ToolSet[string];

const PROJECT_ROOT = path.resolve(import.meta.dirname, '..');
/** The child gets only what it needs to start: no API keys or tokens are inherited. */
const KEEP_ENV = ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'HOME', 'LOCALAPPDATA', 'PROGRAMFILES', 'ProgramFiles', 'ProgramFiles(x86)'];

export interface McpTools {
  scanSecretsTool: Tool;
  auditWcagTool: Tool;
  applyPatchTool: Tool;
  close: () => Promise<void>;
}

/**
 * Spawns mcp-audit-server over stdio (MCP 2026-07-28) and adapts its tools to
 * the AI SDK. The names the agent sees (scanSecrets, auditWcag, applyPatch)
 * map onto the server tools check_env_leaks, audit_wcag and apply_patch.
 */
export async function loadMcpTools(options: { workspaceRoot: string; auditBaseUrl: string; browserChannel?: string }): Promise<McpTools> {
  const env: Record<string, string> = {};
  for (const key of KEEP_ENV) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  env['MCP_WORKSPACE_ROOT'] = options.workspaceRoot;
  env['MCP_AUDIT_BASE_URL'] = options.auditBaseUrl;
  if (options.browserChannel) env['MCP_BROWSER_CHANNEL'] = options.browserChannel;
  const client = await createMCPClient({
    transport: new StdioMCPTransport({
      command: process.execPath,
      args: [path.join(PROJECT_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(PROJECT_ROOT, 'mcp-audit-server', 'src', 'index.ts')],
      env,
      stderr: 'ignore',
    }),
  });
  const tools = (await client.tools()) as ToolSet;
  const pick = (name: string): Tool => {
    const tool = tools[name];
    if (!tool) throw new TypeError(`mcp-audit-server does not expose ${name}`);
    return tool;
  };
  return { scanSecretsTool: pick('check_env_leaks'), auditWcagTool: pick('audit_wcag'), applyPatchTool: pick('apply_patch'), close: () => client.close() };
}
