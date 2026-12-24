// Streamable HTTP transport: bound to 127.0.0.1 only, Origin validated (403)
// before the request body is read, Host validated against loopback names.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { localhostHostValidation, toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { enforceOrigin, allowedOrigins, LOOPBACK } from './originGuard';
import { createAuditServer, type AuditServerOptions } from './server';

export function createHttpServer(options: AuditServerOptions & { port: number }): { server: Server; listen: () => Promise<AddressInfo> } {
  const handler = createMcpHandler(() => createAuditServer(options), {
    logger: { debug: () => {}, warn: (...a: unknown[]) => console.error('[mcp-audit-server]', ...a) },
    onerror: (error: unknown) => console.error('[mcp-audit-server] handler error', error),
  });
  const nodeHandler = toNodeHandler(handler, { onerror: (error: unknown) => console.error('[mcp-audit-server] adapter error', error) });
  const validateHost = localhostHostValidation();
  let allowed = allowedOrigins(options.port);

  const server = createServer((req, res) => {
    if (new URL(req.url ?? '/', `http://${LOOPBACK}`).pathname !== '/mcp') {
      res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"not found"}');
      return;
    }
    if (!enforceOrigin(req, res, allowed)) {
      console.error(`[mcp-audit-server] 403 origin ${String(req.headers.origin)}`);
      return;
    }
    if (!validateHost(req, res)) return;
    const { method, url } = req;
    if (method === undefined || url === undefined) {
      res.writeHead(400).end();
      return;
    }
    void nodeHandler(Object.assign(req, { method, url }), res);
  });
  const listen = () =>
    new Promise<AddressInfo>((resolve, reject) => {
      server.once('error', reject);
      server.listen(options.port, LOOPBACK, () => {
        const address = server.address() as AddressInfo;
        allowed = allowedOrigins(address.port); // port 0 (tests) resolves here
        resolve(address);
      });
    });
  return { server, listen };
}
