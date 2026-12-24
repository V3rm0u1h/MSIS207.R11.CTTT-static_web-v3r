import { request } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/client';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { silentLogger } from '../server/log.js';
import { tempWorkspace } from '../test/helpers.js';
import { BIND_HOST, createHttpServer } from './createHttpServer.js';
import { allowedOrigins, originAllowed } from './originGuard.js';

const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'raw', version: '0' } } };

describe('Origin validation unit', () => {
  const allowed = allowedOrigins(4831);
  it('allows only http://127.0.0.1:<port> and requests without an Origin', () => {
    expect(originAllowed('http://127.0.0.1:4831', allowed)).toBe(true);
    expect(originAllowed(undefined, allowed)).toBe(true);
    for (const bad of ['http://localhost:4831', 'http://127.0.0.1:4832', 'https://127.0.0.1:4831', 'http://evil.example', 'null', 'http://127.0.0.1.evil.example:4831', 'http://127.0.0.1:4831/path']) {
      expect(originAllowed(bad, allowed), bad).toBe(false);
    }
  });
  it('refuses to configure a non-127.0.0.1 extra origin', () => {
    expect(() => allowedOrigins(4831, ['http://localhost:3000'])).toThrow(TypeError);
    expect(() => allowedOrigins(4831, ['http://0.0.0.0:3000'])).toThrow(TypeError);
    expect([...allowedOrigins(4831, ['http://127.0.0.1:3000'])]).toEqual(['http://127.0.0.1:4831', 'http://127.0.0.1:3000']);
  });
});

describe('Streamable HTTP endpoint', () => {
  let ws: Awaited<ReturnType<typeof tempWorkspace>>;
  let url: string;
  let port: number;
  let close: () => Promise<void>;
  beforeAll(async () => {
    ws = await tempWorkspace();
    // Bind first on an ephemeral port, then allow exactly that origin.
    const probe = createHttpServer({ workspaceRoot: ws.root, auditBaseUrl: 'http://127.0.0.1:9', allowedOrigins: new Set(), logger: silentLogger, port: 0 });
    const address = await probe.listen();
    port = address.port;
    await new Promise<void>((r) => probe.server.close(() => r()));
    const real = createHttpServer({ workspaceRoot: ws.root, auditBaseUrl: 'http://127.0.0.1:9', allowedOrigins: allowedOrigins(port), logger: silentLogger, port });
    const bound = await real.listen();
    expect(bound.address).toBe(BIND_HOST);
    url = `http://127.0.0.1:${port}/mcp`;
    close = () => new Promise((r) => real.server.close(() => r()));
  });
  afterAll(async () => {
    await close();
    await ws.dispose();
  });

  const post = (origin?: string) =>
    fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(origin ? { origin } : {}) },
      body: JSON.stringify(init),
    });

  it('a page on another origin is refused with a JSON-RPC 403 (DNS-rebinding defence)', async () => {
    for (const origin of ['http://evil.example', 'http://localhost:' + port, 'null']) {
      const res = await post(origin);
      expect(res.status, origin).toBe(403);
      expect(await res.json()).toMatchObject({ jsonrpc: '2.0', error: { code: -32000, message: 'Forbidden: Origin not allowed' } });
    }
  });

  it('the 127.0.0.1 origin and Origin-less clients are served', async () => {
    expect((await post(`http://127.0.0.1:${port}`)).status).toBe(200);
    expect((await post()).status).toBe(200);
  });

  it('a forged Host header is refused', async () => {
    // fetch() silently drops a custom Host header (forbidden header), so use node:http.
    const status = await new Promise<number>((resolve, reject) => {
      const req = request(url, { method: 'POST', headers: { host: `evil.example:${port}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end(JSON.stringify(init));
    });
    expect(status).toBe(403);
  });

  it('a real MCP client lists the tools over HTTP', async () => {
    const client = new Client({ name: 'hw2-http-test', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(url)));
    try {
      expect((await client.listTools()).tools).toHaveLength(3);
    } finally {
      await client.close();
    }
  });
});
