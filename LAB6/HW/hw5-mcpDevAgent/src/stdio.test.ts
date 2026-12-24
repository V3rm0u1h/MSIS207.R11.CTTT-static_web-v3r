import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { describe, expect, it } from 'vitest';
import { ScanOutput } from './server/createServer.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const entry = path.join(here, 'stdio.ts');
const tsxCli = path.resolve(here, '..', 'node_modules', 'tsx', 'dist', 'cli.mjs');

describe('stdio transport discipline', () => {
  it('stdout carries only JSON-RPC frames; every log line is JSON on stderr', async () => {
    const child = spawn(process.execPath, [tsxCli, entry], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c: Buffer) => (stdout += c.toString('utf8')));
    child.stderr.on('data', (c: Buffer) => (stderr += c.toString('utf8')));
    const send = (msg: object) => child.stdin.write(`${JSON.stringify(msg)}\n`);
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'raw', version: '0' } } });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'propose_a11y_patch', arguments: { path: 'missing.tsx', edit: { kind: 'replace', search: 'a', replace: 'b' }, reason: 'abc', wcag: '4.1.2' } } });

    const deadline = Date.now() + 20_000;
    while (!stdout.includes('"id":2') && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
    child.stdin.end();
    await new Promise((r) => child.once('exit', r));

    const frames = stdout.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as { jsonrpc?: string; id?: number; result?: { isError?: boolean } });
    expect(frames.length).toBeGreaterThanOrEqual(2);
    for (const f of frames) expect(f.jsonrpc).toBe('2.0');
    expect(frames.find((f) => f.id === 2)?.result?.isError).toBe(true);
    const logs = stderr.split('\n').filter((l) => l.trim() !== '');
    expect(logs.some((l) => l.includes('stdio server ready'))).toBe(true);
    expect(logs.some((l) => l.includes('propose_a11y_patch failed'))).toBe(true);
    for (const l of logs) expect(() => JSON.parse(l)).not.toThrow();
    expect(stdout).not.toContain('stdio server ready');
  });

  it('negotiates MCP protocol revision 2026-07-28 with a pinned v2 client', async () => {
    const transport = new StdioClientTransport({ command: process.execPath, args: [tsxCli, entry], stderr: 'pipe' });
    const client = new Client({ name: 'hw2-stdio-test', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
    await client.connect(transport);
    try {
      expect(client.getNegotiatedProtocolVersion()).toBe('2026-07-28');
      const result = await client.callTool({ name: 'scan_env_secrets', arguments: { path: '.' } });
      expect(ScanOutput.parse(result.structuredContent).passed).toBe(true);
    } finally {
      await client.close();
    }
  });
});
