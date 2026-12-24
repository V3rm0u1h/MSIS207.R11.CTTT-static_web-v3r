// Ported from LAB6/EXERCISE/ex1/server/src/dev/localObjectStore.js (ex1 unchanged).
// Development-only S3/R2-compatible object store: the subset needed for the
// presigned direct-upload flow, so it runs locally and in CI without cloud keys.
//  - PUT with a presigned URL (SigV4 query auth) or a SigV4 Authorization header
//  - GET/HEAD objects publicly (CDN stand-in), GET with Range, DELETE (signed)
//  - CORS preflight for the browser origin (the bucket CORS policy on R2/S3)
// SigV4 is verified by an independent implementation of the AWS spec (not the
// SDK that signs), so a signing bug in the API cannot verify itself.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import http, { type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';

const ALGORITHM = 'AWS4-HMAC-SHA256';
const MAX_OBJECT_BYTES = 10 * 1024 * 1024;
const sha256hex = (data: string) => createHash('sha256').update(data).digest('hex');
const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest();

/** RFC 3986 encoding as SigV4 requires (encodeURIComponent misses !'()*). */
export function uriEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function parseAmzDate(value: string): number {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(value);
  return m ? Date.UTC(+(m[1] ?? 0), +(m[2] ?? 1) - 1, +(m[3] ?? 0), +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)) : NaN;
}

export interface Credentials {
  accessKeyId: string;
  secretAccessKey: string;
}

const header = (headers: IncomingHttpHeaders, name: string): string | undefined => {
  const v = headers[name];
  return Array.isArray(v) ? v.join(',') : v;
};

/** Verifies a SigV4-signed request. Returns null when valid, else the reason. */
export function verifySigV4(input: { method: string; rawPath: string; searchParams: URLSearchParams; headers: IncomingHttpHeaders; credentials: Credentials; now?: number }): string | null {
  const { method, rawPath, headers, credentials, now = Date.now() } = input;
  const query = new URLSearchParams(input.searchParams);
  let credential: string | null | undefined, amzDate: string | null | undefined, signedHeaders: string | null | undefined, signature: string | null | undefined;
  let expires: number;
  let payloadHash: string | null | undefined;
  const auth = header(headers, 'authorization');
  if (query.get('X-Amz-Algorithm')) {
    if (query.get('X-Amz-Algorithm') !== ALGORITHM) return 'Unsupported algorithm';
    credential = query.get('X-Amz-Credential');
    amzDate = query.get('X-Amz-Date');
    signedHeaders = query.get('X-Amz-SignedHeaders');
    signature = query.get('X-Amz-Signature');
    expires = Number(query.get('X-Amz-Expires'));
    payloadHash = query.get('X-Amz-Content-Sha256') ?? header(headers, 'x-amz-content-sha256') ?? 'UNSIGNED-PAYLOAD';
    query.delete('X-Amz-Signature');
    if (!Number.isInteger(expires) || expires < 1 || expires > 604800) return 'Invalid X-Amz-Expires';
  } else if (auth?.startsWith(`${ALGORITHM} `)) {
    const parts = Object.fromEntries(
      auth
        .slice(ALGORITHM.length + 1)
        .split(/,\s*/)
        .map((p) => {
          const i = p.indexOf('=');
          return [p.slice(0, i), p.slice(i + 1)];
        }),
    ) as Record<string, string | undefined>;
    credential = parts['Credential'];
    signedHeaders = parts['SignedHeaders'];
    signature = parts['Signature'];
    amzDate = header(headers, 'x-amz-date');
    payloadHash = header(headers, 'x-amz-content-sha256');
    expires = 15 * 60;
    if (!payloadHash) return 'Missing x-amz-content-sha256';
  } else {
    return 'Missing authentication';
  }
  if (!credential || !amzDate || !signedHeaders || !signature || !/^[0-9a-f]{64}$/.test(signature)) return 'Malformed authentication';

  const [accessKeyId, date = '', region = '', service = '', terminator] = credential.split('/');
  if (accessKeyId !== credentials.accessKeyId) return 'Unknown access key';
  if (terminator !== 'aws4_request' || service !== 's3' || !amzDate.startsWith(date)) return 'Bad credential scope';
  const signedAt = parseAmzDate(amzDate);
  if (Number.isNaN(signedAt)) return 'Bad X-Amz-Date';
  if (now > signedAt + expires * 1000) return 'Request has expired';
  if (signedAt - now > 15 * 60 * 1000) return 'Request is from the future';

  const headerNames = signedHeaders.split(';');
  if (!headerNames.includes('host')) return 'host must be signed';
  for (const name of headerNames) if (header(headers, name) === undefined) return `Signed header ${name} missing`;

  const canonicalQuery = [...query.entries()]
    .map(([k, v]) => [uriEncode(k), uriEncode(v)] as const)
    .sort(([a, av], [b, bv]) => (a < b ? -1 : a > b ? 1 : av < bv ? -1 : av > bv ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  const canonicalHeaders = headerNames.map((n) => `${n}:${(header(headers, n) ?? '').trim().replace(/\s+/g, ' ')}\n`).join('');
  const canonicalRequest = [method, rawPath, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = `${date}/${region}/${service}/aws4_request`;
  const stringToSign = [ALGORITHM, amzDate, scope, sha256hex(canonicalRequest)].join('\n');
  const key = hmac(hmac(hmac(hmac(`AWS4${credentials.secretAccessKey}`, date), region), service), 'aws4_request');
  const expected = createHmac('sha256', key).update(stringToSign).digest();
  const given = Buffer.from(signature, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected) ? null : 'SignatureDoesNotMatch';
}

interface StoredObject {
  body: Buffer;
  contentType: string;
  etag: string;
}

export function createLocalObjectStore(options: { port?: number; host?: string; bucket: string; credentials: Credentials; allowedOrigins?: readonly string[]; log?: (m: string) => void }) {
  const { port = 7241, host = '127.0.0.1', bucket, credentials, allowedOrigins = [], log } = options;
  const objects = new Map<string, StoredObject>();
  const stats = { puts: 0, rejected: 0 };

  const fail = (res: http.ServerResponse, status: number, code: string, message: string) => {
    if (status === 403) stats.rejected += 1;
    res.writeHead(status, { 'Content-Type': 'application/xml' });
    res.end(`<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>${message.replace(/[<&>]/g, '')}</Message></Error>`);
  };

  const server = http.createServer((req, res) => {
    const rawUrl = req.url ?? '/';
    const url = new URL(rawUrl, `http://${req.headers.host ?? host}`);
    const rawPath = rawUrl.split('?')[0] ?? '/';
    const prefix = `/${bucket}/`;
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Expose-Headers', 'ETag');
    }
    const method = req.method ?? 'GET';
    if (method === 'GET' && url.pathname === '/_stats') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ...stats, objects: objects.size, keys: [...objects.keys()] }));
      return;
    }
    if (method === 'OPTIONS') {
      if (!origin || !allowedOrigins.includes(origin)) {
        fail(res, 403, 'CORSForbidden', 'Origin not allowed');
        return;
      }
      res.writeHead(204, { 'Access-Control-Allow-Methods': 'PUT, GET, HEAD', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Max-Age': '600' });
      res.end();
      return;
    }
    if (!rawPath.startsWith(prefix)) {
      fail(res, 404, 'NoSuchBucket', 'Unknown bucket');
      return;
    }
    const key = decodeURIComponent(rawPath.slice(prefix.length));
    if (method === 'GET' || method === 'HEAD') {
      const obj = objects.get(key);
      if (!obj) {
        fail(res, 404, 'NoSuchKey', 'The specified key does not exist.');
        return;
      }
      const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '');
      const start = range ? Number(range[1]) : 0;
      const body = range ? obj.body.subarray(start, Number(range[2]) + 1) : obj.body;
      res.writeHead(range ? 206 : 200, {
        'Content-Type': obj.contentType,
        'Content-Length': body.length,
        ETag: obj.etag,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
        ...(range ? { 'Content-Range': `bytes ${start}-${start + body.length - 1}/${obj.body.length}` } : {}),
      });
      res.end(method === 'HEAD' ? undefined : body);
      return;
    }
    if (method !== 'PUT' && method !== 'DELETE') {
      fail(res, 405, 'MethodNotAllowed', 'Method not allowed');
      return;
    }
    const reason = verifySigV4({ method, rawPath, searchParams: url.searchParams, headers: req.headers, credentials });
    if (reason) {
      log?.(`rejected ${method} ${key}: ${reason}`);
      fail(res, 403, reason === 'Request has expired' ? 'AccessDenied' : 'SignatureDoesNotMatch', reason);
      return;
    }
    if (method === 'DELETE') {
      objects.delete(key);
      res.writeHead(204).end();
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_OBJECT_BYTES) req.destroy();
      else chunks.push(c);
    });
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      if (Number(req.headers['content-length']) !== body.length) {
        fail(res, 400, 'IncompleteBody', 'Content-Length mismatch');
        return;
      }
      const etag = `"${createHash('md5').update(body).digest('hex')}"`;
      objects.set(key, { body, contentType: req.headers['content-type'] ?? 'application/octet-stream', etag });
      stats.puts += 1;
      log?.(`stored ${key} (${body.length} B)`);
      res.writeHead(200, { ETag: etag }).end();
    });
  });

  return {
    objects,
    stats,
    listen: () =>
      new Promise<AddressInfo>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => resolve(server.address() as AddressInfo));
      }),
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
