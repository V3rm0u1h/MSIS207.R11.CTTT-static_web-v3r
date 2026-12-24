import path from 'node:path';
import { createMCPClient, type MCPClient } from '@ai-sdk/mcp';
import { StdioMCPTransport } from '@ai-sdk/mcp/mcp-stdio';
import type { ToolSet } from 'ai';
import { PROJECT_ROOT } from '../config.js';

export interface McpConnection {
  client: MCPClient;
  tools: ToolSet;
  close: () => Promise<void>;
}

const KEEP_ENV = ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'HOME', 'LOCALAPPDATA', 'PROGRAMFILES', 'ProgramFiles', 'ProgramFiles(x86)'];

/**
 * Spawns this project's MCP server over stdio and returns its tools for the
 * AI SDK. The child gets a minimal environment: no API keys are inherited.
 */
export async function connectQaServer(options: { workspaceRoot: string; auditBaseUrl: string; browserChannel?: string }): Promise<McpConnection> {
  const env: Record<string, string> = {};
  for (const key of KEEP_ENV) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  env.MCP_WORKSPACE_ROOT = options.workspaceRoot;
  env.MCP_AUDIT_BASE_URL = options.auditBaseUrl;
  if (options.browserChannel) env.MCP_BROWSER_CHANNEL = options.browserChannel;
  const client = await createMCPClient({
    transport: new StdioMCPTransport({
      command: process.execPath,
      args: [path.join(PROJECT_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(PROJECT_ROOT, 'src', 'stdio.ts')],
      env,
      stderr: 'ignore',
    }),
  });
  const tools = (await client.tools()) as ToolSet;
  return { client, tools, close: () => client.close() };
}
