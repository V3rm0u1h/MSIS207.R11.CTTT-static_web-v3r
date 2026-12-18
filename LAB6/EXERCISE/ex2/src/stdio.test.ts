import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { describe, expect, it } from 'vitest';
import { LintOutput } from './server/createServer.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const entry = path.join(here, 'stdio.ts');
const tsxCli = path.resolve(here, '..', 'node_modules', 'tsx', 'dist', 'cli.mjs');

describe('stdio transport discipline', () => {
  it('stdout carries only JSON-RPC frames; logs land on stderr', async () => {
    const child = spawn(process.execPath, [tsxCli, entry], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c: Buffer) => (stdout += c.toString('utf8')));
    child.stderr.on('data', (c: Buffer) => (stderr += c.toString('utf8')));

    const send = (msg: object) => child.stdin.write(`${JSON.stringify(msg)}\n`);
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'raw', version: '0' } },
    });
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'inspect_component', arguments: { path: 'missing.html' } } });

    const deadline = Date.now() + 15_000;
    while (!stdout.includes('"id":2') && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
    child.stdin.end();
    await new Promise((r) => child.once('exit', r));

    const lines = stdout.split('\n').filter((l) => l !== '');
    expect(lines.length).toBeGreaterThanOrEqual(2);
    for (const line of lines) {
      const frame = JSON.parse(line) as { jsonrpc?: string };
      expect(frame.jsonrpc).toBe('2.0');
    }
    const call = lines.map((l) => JSON.parse(l)).find((f) => f.id === 2);
    expect(call.result.isError).toBe(true);
    expect(stderr).toContain('stdio server ready');
    expect(stderr).toContain('inspect_component failed');
    expect(stdout).not.toContain('stdio server ready');
  });

  it('works end-to-end with the v2 Client over StdioClientTransport', async () => {
    const transport = new StdioClientTransport({ command: process.execPath, args: [tsxCli, entry], stderr: 'pipe' });
    const client = new Client({ name: 'ex2-stdio-test', version: '1.0.0' });
    await client.connect(transport);
    try {
      const result = await client.callTool({ name: 'lint_semantic_markup', arguments: { path: 'index.html' } });
      expect(LintOutput.parse(result.structuredContent).findings[0]?.rule).toBe('clickable-div');
    } finally {
      await client.close();
    }
  });
});
