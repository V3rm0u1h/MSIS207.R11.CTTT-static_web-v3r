// Development-only Sentry ingest stand-in: accepts envelopes at
// POST /api/<project>/envelope/ (the URL the SDK derives from the DSN) and
// keeps them in memory so e2e tests can assert what the browser SDK sent.
// GET /_envelopes returns every envelope as { header, items: [{ header, payload }] }.
import http from 'node:http';
import { gunzipSync } from 'node:zlib';

export interface EnvelopeItem {
  header: Record<string, unknown>;
  payload: unknown;
}
export interface Envelope {
  header: Record<string, unknown>;
  items: EnvelopeItem[];
}

const parseJson = (line: string): unknown => {
  try {
    return JSON.parse(line);
  } catch {
    return line;
  }
};

/** Parses the newline-delimited envelope format (header line, then item header + payload pairs). */
export function parseEnvelope(text: string): Envelope {
  const lines = text.split('\n');
  const header = parseJson(lines.shift() ?? '{}') as Record<string, unknown>;
  const items: EnvelopeItem[] = [];
  while (lines.length > 0) {
    const raw = lines.shift() ?? '';
    if (raw.trim() === '') continue;
    const itemHeader = parseJson(raw) as Record<string, unknown>;
    items.push({ header: itemHeader, payload: parseJson(lines.shift() ?? '') });
  }
  return { header, items };
}

export function createLocalSentry({ port = 8241, host = '127.0.0.1' } = {}) {
  const envelopes: Envelope[] = [];
  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'content-type, content-encoding, sentry-trace, baggage');
    const path = (req.url ?? '/').split('?')[0] ?? '/';
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'GET' && path === '/_envelopes') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(envelopes));
      return;
    }
    if (req.method === 'DELETE' && path === '/_envelopes') {
      envelopes.length = 0;
      res.writeHead(204).end();
      return;
    }
    if (req.method === 'POST' && /^\/api\/\d+\/envelope\/?$/.test(path)) {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const body = Buffer.concat(chunks);
        const text = (req.headers['content-encoding'] === 'gzip' ? gunzipSync(body) : body).toString('utf8');
        envelopes.push(parseEnvelope(text));
        res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
      });
      return;
    }
    res.writeHead(404).end();
  });
  return {
    envelopes,
    listen: () =>
      new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => resolve());
      }),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
