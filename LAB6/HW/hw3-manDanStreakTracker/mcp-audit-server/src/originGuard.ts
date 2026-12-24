import type { IncomingMessage, ServerResponse } from 'node:http';

/** Local dev listeners bind here, and a browser Origin may only name this host. */
export const LOOPBACK = '127.0.0.1';

/** Exactly http://127.0.0.1:<port>. "localhost" is refused: a rebinding attacker controls what a name resolves to. */
export const allowedOrigins = (port: number): ReadonlySet<string> => new Set([`http://${LOOPBACK}:${port}`]);

/** No Origin header = a non-browser MCP client (allowed). Anything else must be listed. */
export function originAllowed(origin: string | undefined, allowed: ReadonlySet<string>): boolean {
  if (origin === undefined) return true;
  try {
    return new URL(origin).origin === origin && allowed.has(origin);
  } catch {
    return false;
  }
}

/** Writes 403 Forbidden (JSON-RPC shaped) and returns false when the Origin is not allowed. */
export function enforceOrigin(req: IncomingMessage, res: ServerResponse, allowed: ReadonlySet<string>): boolean {
  if (originAllowed(req.headers.origin, allowed)) return true;
  res.writeHead(403, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Forbidden: Origin not allowed' } }));
  return false;
}
