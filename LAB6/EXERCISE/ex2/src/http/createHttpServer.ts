import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { localhostHostValidation, toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createWebDevServer } from '../server/createServer.js';
import type { Logger } from '../server/log.js';
import { enforceOrigin } from './originGuard.js';

/** Loopback only. Binding 0.0.0.0 would expose the file tools to the LAN. */
export const BIND_HOST = '127.0.0.1';

export interface HttpServerOptions {
  workspaceRoot: string;
  allowedOrigins: ReadonlySet<string>;
  logger: Logger;
  port: number;
}

export function createHttpServer({ workspaceRoot, allowedOrigins, logger, port }: HttpServerOptions): {
  server: Server;
  listen: () => Promise<AddressInfo>;
} {
  const handler = createMcpHandler(() => createWebDevServer({ workspaceRoot, logger }), {
    // SDK diagnostics default to console (stdout); keep them on the stderr logger.
    logger: { debug: (...a) => logger.debug(a.map(String).join(' ')), warn: (...a) => logger.warn(a.map(String).join(' ')) },
    onerror: (error) => logger.warn('mcp handler rejected a request', error),
  });
  const nodeHandler = toNodeHandler(handler, { onerror: (error) => logger.error('adapter error', error) });
  const validateHost = localhostHostValidation();

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${BIND_HOST}`);
    if (url.pathname !== '/mcp') {
      res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"not found"}');
      return;
    }
    if (!enforceOrigin(req, res, allowedOrigins)) {
      logger.warn('403 origin mismatch', { origin: req.headers.origin ?? null });
      return;
    }
    if (!validateHost(req, res)) {
      logger.warn('403 host mismatch', { host: req.headers.host ?? null });
      return;
    }
    const { method, url: rawUrl } = req;
    if (method === undefined || rawUrl === undefined) {
      res.writeHead(400).end();
      return;
    }
    void nodeHandler(Object.assign(req, { method, url: rawUrl }), res);
  });

  const listen = () =>
    new Promise<AddressInfo>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, BIND_HOST, () => resolve(server.address() as AddressInfo));
    });

  return { server, listen };
}
