import { Client } from '@modelcontextprotocol/client';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { InspectOutput } from '../server/createServer.js';
import { silentLogger } from '../test/helpers.js';
import { DEFAULT_WORKSPACE } from '../config.js';
import { BIND_HOST, createHttpServer } from './createHttpServer.js';
import { originAllowed, parseAllowedOrigins } from './originGuard.js';

let base = '';
let close: () => Promise<void>;
let allowed: Set<string>;

beforeAll(async () => {
  allowed = parseAllowedOrigins('http://127.0.0.1:5173');
  const { server, listen } = createHttpServer({
    workspaceRoot: DEFAULT_WORKSPACE,
    allowedOrigins: allowed,
    logger: silentLogger,
    port: 0,
  });
  const address = await listen();
  expect(address.address).toBe(BIND_HOST);
  base = `http://${BIND_HOST}:${address.port}/mcp`;
  close = () => new Promise((r) => server.close(() => r()));
});
afterAll(() => close());

const rpc = (origin?: string) =>
  fetch(base, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(origin === undefined ? {} : { origin }),
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  });

describe('Streamable HTTP security', () => {
  it('binds to 127.0.0.1 only', () => {
    expect(base.startsWith('http://127.0.0.1:')).toBe(true);
  });

  it.each(['https://evil.example', 'http://localhost:6666', 'http://127.0.0.1:5174', 'null'])(
    'rejects Origin %s with 403 before the MCP handler runs',
    async (origin) => {
      const res = await rpc(origin);
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ jsonrpc: '2.0', error: { message: 'Forbidden: Origin not allowed' } });
    },
  );

  it('accepts the exact allowed origin', async () => {
    const res = await rpc('http://127.0.0.1:5173');
    expect(res.status).not.toBe(403);
  });

  it('a non-browser client (no Origin) can call tools over Streamable HTTP', async () => {
    const client = new Client({ name: 'ex2-http-test', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(base)));
    try {
      const { tools } = await client.listTools();
      expect(tools).toHaveLength(3);
      const result = await client.callTool({ name: 'inspect_component', arguments: { path: 'index.html' } });
      expect(InspectOutput.parse(result.structuredContent).path).toBe('index.html');
      const missing = await client.callTool({ name: 'inspect_component', arguments: { path: 'x.html' } });
      expect(missing.isError).toBe(true);
    } finally {
      await client.close();
    }
  });

  it('only /mcp is served', async () => {
    const res = await fetch(base.replace('/mcp', '/admin'));
    expect(res.status).toBe(404);
  });
});

describe('origin allowlist parsing', () => {
  it('rejects paths and empty lists', () => {
    expect(() => parseAllowedOrigins('http://127.0.0.1:4820/mcp')).toThrow(TypeError);
    expect(() => parseAllowedOrigins(' , ')).toThrow(TypeError);
  });
  it('compares the full origin, not just the hostname', () => {
    expect(originAllowed('http://127.0.0.1:5173', allowed)).toBe(true);
    expect(originAllowed('http://127.0.0.1:5173/', allowed)).toBe(false);
    expect(originAllowed('https://127.0.0.1:5173', allowed)).toBe(false);
    expect(originAllowed(undefined, allowed)).toBe(true);
  });
});
