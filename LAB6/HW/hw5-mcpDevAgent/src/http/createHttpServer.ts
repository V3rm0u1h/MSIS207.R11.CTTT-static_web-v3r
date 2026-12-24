import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { localhostHostValidation, toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createQaServer, type ServerOptions } from '../server/createServer.js';
import type { Logger } from '../server/log.js';
import { enforceOrigin } from './originGuard.js';

/** Loopback only: binding 0.0.0.0 would expose the tools to the LAN. */
export const BIND_HOST = '127.0.0.1';

export interface HttpServerOptions extends Omit<ServerOptions, 'logger'> {
  allowedOrigins: ReadonlySet<string>;
  logger: Logger;
  port: number;
}

export function createHttpServer({ allowedOrigins, logger, port, ...serverOptions }: HttpServerOptions): { server: Server; listen: () => Promise<AddressInfo> } {
  const handler = createMcpHandler(() => createQaServer({ ...serverOptions, logger }), {
    // SDK diagnostics default to the console; keep them on the stderr logger.
    logger: { debug: (...a: unknown[]) => logger.debug(a.map(String).join(' ')), warn: (...a: unknown[]) => logger.warn(a.map(String).join(' ')) },
    onerror: (error: unknown) => logger.warn('mcp handler rejected a request', error),
  });
  const nodeHandler = toNodeHandler(handler, { onerror: (error: unknown) => logger.error('adapter error', error) });
  const validateHost = localhostHostValidation();

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${BIND_HOST}`);
    if (url.pathname !== '/mcp') {
      res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":"not found"}');
      return;
    }
    // Origin first: a browser page on any other origin is refused before the body is read.
    if (!enforceOrigin(req, res, allowedOrigins)) {
      logger.warn('403 origin rejected', { origin: req.headers.origin ?? null });
      return;
    }
    if (!validateHost(req, res)) {
      logger.warn('403 host rejected', { host: req.headers.host ?? null });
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
