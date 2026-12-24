import { spawn } from 'node:child_process';
import path from 'node:path';
import { Client, InMemoryTransport, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHttpServer } from './http';
import { allowedOrigins, LOOPBACK, originAllowed } from './originGuard';
import { createAuditServer, TOOL_NAMES } from './server';
import { plantLeaks, PROJECT_ROOT, tempWorkspace } from './testkit';

const entry = path.join(PROJECT_ROOT, 'mcp-audit-server', 'src', 'index.ts');
const tsxCli = path.join(PROJECT_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const textOf = (result: { content?: unknown }) => ((result.content as Array<{ text?: string }> | undefined) ?? []).map((c) => c.text ?? '').join('\n');

let ws: Awaited<ReturnType<typeof tempWorkspace>>;
beforeAll(async () => {
  ws = await tempWorkspace();
});
afterAll(async () => ws.dispose());

async function inMemory() {
  const server = createAuditServer({ workspaceRoot: ws.root, auditBaseUrl: 'http://127.0.0.1:9' });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: 'hw3-test', version: '1.0.0' });
  await client.connect(clientSide);
  return { client, close: async () => { await client.close(); await server.close(); } };
}

describe('registered tools (registerTool, v2)', () => {
  it('exposes exactly the three tools; only apply_patch is marked mutating/destructive', async () => {
    const { client, close } = await inMemory();
    try {
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name).sort()).toEqual([...TOOL_NAMES].sort());
      const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
      expect(byName['check_env_leaks']?.annotations?.readOnlyHint).toBe(true);
      expect(byName['audit_wcag']?.annotations?.readOnlyHint).toBe(true);
      expect(byName['apply_patch']?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
      expect(byName['apply_patch']?.description).toMatch(/^MUTATING/);
    } finally {
      await close();
    }
  });

  it('a recoverable failure is an isError result (not a protocol error) the model can read', async () => {
    const { client, close } = await inMemory();
    try {
      const outside = await client.callTool({ name: 'check_env_leaks', arguments: { dir: '../..' } });
      expect(outside.isError).toBe(true);
      expect(textOf(outside)).toMatch(/^Scan failed: OUTSIDE_WORKSPACE/);
      const unreachable = await client.callTool({ name: 'audit_wcag', arguments: { route: '/' } });
      expect(unreachable.isError).toBe(true);
      const clean = await client.callTool({ name: 'check_env_leaks', arguments: { dir: 'src' } });
      expect(clean.isError).toBeFalsy();
      expect(textOf(clean)).toMatch(/^Clean: Zero leaked credentials detected/);
    } finally {
      await close();
    }
  });
});

describe('stdio transport (MCP 2026-07-28)', () => {
  it('stdout carries only JSON-RPC frames; diagnostics go to stderr', async () => {
    const leaky = await tempWorkspace();
    await plantLeaks(leaky.root);
    const child = spawn(process.execPath, [tsxCli, entry], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, MCP_WORKSPACE_ROOT: leaky.root } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c: Buffer) => (stdout += c.toString('utf8')));
    child.stderr.on('data', (c: Buffer) => (stderr += c.toString('utf8')));
    const send = (msg: object) => child.stdin.write(`${JSON.stringify(msg)}\n`);
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'raw', version: '0' } } });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'check_env_leaks', arguments: { dir: 'src' } } });
    const deadline = Date.now() + 20_000;
    while (!stdout.includes('"id":2') && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
    child.stdin.end();
    await new Promise((r) => child.once('exit', r));
    await leaky.dispose();

    const frames = stdout.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as { jsonrpc?: string; id?: number; result?: { content?: unknown } });
    for (const f of frames) expect(f.jsonrpc).toBe('2.0');
    expect(textOf(frames.find((f) => f.id === 2)?.result ?? {})).toMatch(/4 leak\(s\) in src/);
    expect(stderr).toContain('[INFO] Scanning directory src for leaks...');
    expect(stderr).toContain('stdio ready');
    expect(stdout).not.toContain('Scanning directory');
  });

  it('negotiates protocol revision 2026-07-28 with a pinned v2 client', async () => {
    const transport = new StdioClientTransport({ command: process.execPath, args: [tsxCli, entry], env: { ...process.env, MCP_WORKSPACE_ROOT: ws.root }, stderr: 'pipe' });
    const client = new Client({ name: 'hw3-stdio', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
    await client.connect(transport);
    try {
      expect(client.getNegotiatedProtocolVersion()).toBe('2026-07-28');
    } finally {
      await client.close();
    }
  });
});

describe('Streamable HTTP security', () => {
  it('Origin unit: only http://127.0.0.1:<port>, or no Origin (non-browser client)', () => {
    const allowed = allowedOrigins(4841);
    expect(originAllowed('http://127.0.0.1:4841', allowed)).toBe(true);
    expect(originAllowed(undefined, allowed)).toBe(true);
    for (const bad of ['http://localhost:4841', 'http://127.0.0.1:4842', 'https://127.0.0.1:4841', 'http://evil.example', 'null', 'http://127.0.0.1.evil.example:4841']) {
      expect(originAllowed(bad, allowed), bad).toBe(false);
    }
  });

  it('binds 127.0.0.1, answers foreign Origins with 403 and serves a real client', async () => {
    const http = createHttpServer({ workspaceRoot: ws.root, auditBaseUrl: 'http://127.0.0.1:9', port: 0 });
    const address = await http.listen();
    try {
      expect(address.address).toBe(LOOPBACK);
      const url = `http://127.0.0.1:${address.port}/mcp`;
      const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'raw', version: '0' } } };
      const post = (origin?: string) =>
        fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(origin ? { origin } : {}) }, body: JSON.stringify(init) });
      for (const origin of ['http://evil.example', `http://localhost:${address.port}`, 'null']) {
        const res = await post(origin);
        expect(res.status, origin).toBe(403);
      }
      expect((await post(`http://127.0.0.1:${address.port}`)).status).toBe(200);

      const client = new Client({ name: 'hw3-http', version: '1.0.0' });
      await client.connect(new StreamableHTTPClientTransport(new URL(url)));
      expect((await client.listTools()).tools).toHaveLength(3);
      await client.close();
    } finally {
      await new Promise<void>((r) => http.server.close(() => r()));
    }
  });
});
