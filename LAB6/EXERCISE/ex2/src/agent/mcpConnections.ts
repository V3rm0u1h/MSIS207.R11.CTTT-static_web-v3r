import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMCPClient, type MCPClient } from '@ai-sdk/mcp';
import { StdioMCPTransport } from '@ai-sdk/mcp/mcp-stdio';
import type { ToolSet } from 'ai';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '..', '..');
const bin = (rel: string) => path.join(pkgRoot, 'node_modules', rel);

export interface McpConnection {
  name: string;
  client: MCPClient;
  tools: ToolSet;
  close: () => Promise<void>;
}

async function connect(name: string, command: string, args: string[], env?: Record<string, string>): Promise<McpConnection> {
  const client = await createMCPClient({
    transport: new StdioMCPTransport({ command, args, stderr: 'ignore', ...(env ? { env } : {}) }),
  });
  const tools = (await client.tools()) as ToolSet;
  return { name, client, tools, close: () => client.close() };
}

/** Our own 2.1 server over stdio. */
export function connectWebDevTools(workspaceRoot: string): Promise<McpConnection> {
  return connect('lab6-webdev-tools', process.execPath, [bin('tsx/dist/cli.mjs'), path.join(pkgRoot, 'src', 'stdio.ts')], {
    ...pickEnv(['PATH', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'HOME']),
    MCP_WORKSPACE_ROOT: workspaceRoot,
  });
}

/** Our 2.1 server over Streamable HTTP (loopback). Redirects are refused. */
export async function connectWebDevToolsHttp(url: string): Promise<McpConnection> {
  const client = await createMCPClient({ transport: { type: 'http', url, redirect: 'error' } });
  const tools = (await client.tools()) as ToolSet;
  return { name: 'lab6-webdev-tools(http)', client, tools, close: () => client.close() };
}

export interface BrowserMcpOptions {
  /** Playwright channel: 'msedge' or 'chrome' use the installed browser (no download). */
  browser?: 'msedge' | 'chrome' | 'chromium';
  headless?: boolean;
  outputDir?: string;
}

/**
 * @playwright/mcp: structured accessibility snapshots (browser_snapshot)
 * instead of screenshots. Isolated in-memory profile; vision caps off.
 */
export function connectPlaywright({
  browser = 'msedge',
  headless = true,
  outputDir = path.join(os.tmpdir(), 'lab6-ex2-playwright-mcp'),
}: BrowserMcpOptions = {}): Promise<McpConnection> {
  const args = [bin('@playwright/mcp/cli.js'), '--browser', browser, '--isolated', '--image-responses', 'omit'];
  if (headless) args.push('--headless');
  args.push('--output-dir', outputDir);
  return connect('playwright', process.execPath, args);
}

/** chrome-devtools-mcp: performance traces (LCP/INP), network waterfall, console. Uses installed Chrome stable. */
export function connectChromeDevTools({ headless = true }: { headless?: boolean } = {}): Promise<McpConnection> {
  const args = [bin('chrome-devtools-mcp/out/Default/gen/src/bin/chrome-devtools-mcp.js'), '--isolated', '--categoryEmulation=false', '--categoryInput=false'];
  if (headless) args.push('--headless');
  return connect('chrome-devtools', process.execPath, args);
}

function pickEnv(keys: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of keys) {
    const value = process.env[key];
    if (value !== undefined) out[key] = value;
  }
  return out;
}

export async function closeAll(connections: McpConnection[]): Promise<void> {
  await Promise.allSettled(connections.map((c) => c.close()));
}
