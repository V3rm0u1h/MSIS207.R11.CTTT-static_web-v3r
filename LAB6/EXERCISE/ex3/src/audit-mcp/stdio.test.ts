import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { describe, expect, it } from 'vitest';
import { WcagOutput } from './createAuditServer.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, '..', '..');

describe('audit MCP over stdio', () => {
  it('serves the planted-defect audit to a v2 client; stderr carries the logs', async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [path.join(pkg, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(here, 'stdio.ts')],
      env: { ...(process.env as Record<string, string>), AUDIT_ROOT: path.join(pkg, 'fixtures') },
      stderr: 'pipe',
    });
    let stderr = '';
    transport.stderr?.on('data', (c: Buffer) => (stderr += c.toString('utf8')));
    const client = new Client({ name: 'ex3-stdio', version: '1.0.0' });
    await client.connect(transport);
    try {
      const res = await client.callTool({ name: 'audit_wcag_buttons', arguments: { path: 'planted/src' } });
      expect(res.isError).toBe(true);
      expect(WcagOutput.parse(res.structuredContent).findings).toHaveLength(4);
    } finally {
      await client.close();
    }
    expect(stderr).toContain('audit MCP server ready');
  });
});
