import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Strict Origin guard for the Streamable HTTP endpoint (DNS-rebinding defence).
 *
 * Unlike the SDK's port-agnostic localhost guard, this one compares the full
 * origin (scheme + host + port) against an explicit allowlist, so a page on
 * some other local port (http://localhost:6666) is still rejected.
 * Requests without an Origin header come from non-browser MCP clients and pass.
 */
export function parseAllowedOrigins(csv: string): Set<string> {
  const origins = new Set<string>();
  for (const raw of csv.split(',')) {
    const value = raw.trim();
    if (value === '') continue;
    const url = new URL(value);
    if (url.origin !== value.replace(/\/$/, '')) {
      throw new TypeError(`Allowed origin "${value}" must be a bare origin like http://127.0.0.1:4820`);
    }
    origins.add(url.origin);
  }
  if (origins.size === 0) throw new TypeError('At least one allowed origin is required');
  return origins;
}

export function originAllowed(origin: string | undefined, allowed: ReadonlySet<string>): boolean {
  if (origin === undefined) return true;
  if (origin === 'null') return false;
  try {
    return allowed.has(new URL(origin).origin) && new URL(origin).origin === origin;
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
  res.end(
    JSON.stringify({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32000, message: 'Forbidden: Origin not allowed' },
    }),
  );
  return false;
}
