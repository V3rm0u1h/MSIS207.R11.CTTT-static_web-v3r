import type { IncomingMessage, ServerResponse } from 'node:http';

/** The only host a browser Origin may name: the loopback IP (DNS-rebinding defence). */
export const ALLOWED_ORIGIN_HOST = '127.0.0.1';

/**
 * Origins allowed to call the Streamable HTTP endpoint: exactly
 * http://127.0.0.1:<port> by default. Each extra origin must also be on
 * 127.0.0.1; "localhost" is refused because a rebinding attacker can make any
 * name resolve to loopback, while the IP literal cannot be rebound.
 */
export function allowedOrigins(port: number, extra: readonly string[] = []): ReadonlySet<string> {
  const origins = new Set([`http://${ALLOWED_ORIGIN_HOST}:${port}`]);
  for (const raw of extra) {
    const url = new URL(raw);
    if (url.hostname !== ALLOWED_ORIGIN_HOST || url.origin !== raw.replace(/\/$/, '')) {
      throw new TypeError(`Allowed origin "${raw}" must be a bare http(s)://127.0.0.1:<port> origin`);
    }
    origins.add(url.origin);
  }
  return origins;
}

/** No Origin header = a non-browser MCP client (allowed). "null" or anything not listed = refused. */
export function originAllowed(origin: string | undefined, allowed: ReadonlySet<string>): boolean {
  if (origin === undefined) return true;
  try {
    const url = new URL(origin);
    return url.origin === origin && allowed.has(origin);
  } catch {
    return false;
  }
}

/** Writes a JSON-RPC shaped 403 and returns false when the Origin is not allowed. */
export function enforceOrigin(req: IncomingMessage, res: ServerResponse, allowed: ReadonlySet<string>): boolean {
  const header = req.headers.origin;
  const origin = Array.isArray(header) ? header[0] : header;
  if (originAllowed(origin, allowed)) return true;
  res.writeHead(403, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Forbidden: Origin not allowed' } }));
  return false;
}
