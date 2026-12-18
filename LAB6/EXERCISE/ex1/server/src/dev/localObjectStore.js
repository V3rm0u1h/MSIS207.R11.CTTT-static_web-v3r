// Development-only S3/R2-compatible object store: the subset needed for the
// presigned direct-upload flow, so it runs locally without cloud keys.
//  - PUT with a presigned URL (SigV4 query auth) or SigV4 Authorization header
//  - GET/HEAD objects publicly (CDN stand-in), GET with Range, DELETE (signed)
//  - CORS preflight for the browser origin (the bucket CORS policy on R2/S3)
// SigV4 is verified by an independent implementation of the AWS spec (not the
// SDK that signs), so a signing bug in the API cannot verify itself.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import http from "node:http";
import { crc32 } from "node:zlib";

const ALGORITHM = "AWS4-HMAC-SHA256";
const MAX_OBJECT_BYTES = 10 * 1024 * 1024;

const sha256hex = (data) => createHash("sha256").update(data).digest("hex");
const hmac = (key, data) => createHmac("sha256", key).update(data).digest();

/** RFC 3986 encoding as SigV4 requires (encodeURIComponent misses !'()*). */
export function uriEncode(value, keepSlash = false) {
    const encoded = encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    return keepSlash ? encoded.replace(/%2F/g, "/") : encoded;
}

function parseAmzDate(value) {
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(value ?? "");
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : NaN;
}

/**
 * Verifies a SigV4-signed request. Returns null when valid, else a reason.
 * `rawPath` is the request path exactly as received (already URI-encoded).
 */
export function verifySigV4({ method, rawPath, searchParams, headers, credentials, now = Date.now() }) {
    let credential, amzDate, signedHeaders, signature, expires, payloadHash;
    const query = new URLSearchParams(searchParams);
    const auth = headers.authorization;
    if (query.get("X-Amz-Algorithm")) {
        if (query.get("X-Amz-Algorithm") !== ALGORITHM) return "Unsupported algorithm";
        credential = query.get("X-Amz-Credential");
        amzDate = query.get("X-Amz-Date");
        signedHeaders = query.get("X-Amz-SignedHeaders");
        signature = query.get("X-Amz-Signature");
        expires = Number(query.get("X-Amz-Expires"));
        payloadHash = query.get("X-Amz-Content-Sha256") ?? headers["x-amz-content-sha256"] ?? "UNSIGNED-PAYLOAD";
        query.delete("X-Amz-Signature");
        if (!Number.isInteger(expires) || expires < 1 || expires > 604800) return "Invalid X-Amz-Expires";
    } else if (auth?.startsWith(`${ALGORITHM} `)) {
        const parts = Object.fromEntries(
            auth.slice(ALGORITHM.length + 1).split(/,\s*/).map((p) => p.split("=", 2))
        );
        credential = parts.Credential;
        signedHeaders = parts.SignedHeaders;
        signature = parts.Signature;
        amzDate = headers["x-amz-date"];
        payloadHash = headers["x-amz-content-sha256"];
        expires = 15 * 60; // header-signed requests: allowed clock skew window
        if (!payloadHash) return "Missing x-amz-content-sha256";
    } else {
        return "Missing authentication";
    }
    if (!credential || !amzDate || !signedHeaders || !/^[0-9a-f]{64}$/.test(signature ?? "")) return "Malformed authentication";

    const [accessKeyId, date, region, service, terminator] = credential.split("/");
    if (accessKeyId !== credentials.accessKeyId) return "Unknown access key";
    if (terminator !== "aws4_request" || service !== "s3" || !amzDate.startsWith(date)) return "Bad credential scope";
    const signedAt = parseAmzDate(amzDate);
    if (Number.isNaN(signedAt)) return "Bad X-Amz-Date";
    if (now > signedAt + expires * 1000) return "Request has expired";
    if (signedAt - now > 15 * 60 * 1000) return "Request is from the future";

    const headerNames = signedHeaders.split(";");
    if (!headerNames.includes("host")) return "host must be signed";
    for (const name of headerNames) if (headers[name] === undefined) return `Signed header ${name} missing`;

    const canonicalQuery = [...query.entries()]
        .map(([k, v]) => [uriEncode(k), uriEncode(v)])
        .sort(([a, av], [b, bv]) => (a < b ? -1 : a > b ? 1 : av < bv ? -1 : av > bv ? 1 : 0))
        .map(([k, v]) => `${k}=${v}`)
        .join("&");
    const canonicalHeaders = headerNames.map((n) => `${n}:${String(headers[n]).trim().replace(/\s+/g, " ")}\n`).join("");
    const canonicalRequest = [method, rawPath, canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join("\n");
    const scope = `${date}/${region}/${service}/aws4_request`;
    const stringToSign = [ALGORITHM, amzDate, scope, sha256hex(canonicalRequest)].join("\n");
    const key = hmac(hmac(hmac(hmac(`AWS4${credentials.secretAccessKey}`, date), region), service), "aws4_request");
    const expected = createHmac("sha256", key).update(stringToSign).digest();
    const given = Buffer.from(signature, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected) ? null : "SignatureDoesNotMatch";
}

export function createLocalObjectStore({ port = 7211, host = "127.0.0.1", bucket, credentials, allowedOrigins = [], log = () => {} }) {
    const objects = new Map(); // key -> { body, contentType, etag }
    const stats = { puts: 0, rejected: 0 };

    function cors(req, res) {
        const origin = req.headers.origin;
        if (origin && allowedOrigins.includes(origin)) {
            res.setHeader("Access-Control-Allow-Origin", origin);
            res.setHeader("Vary", "Origin");
            res.setHeader("Access-Control-Expose-Headers", "ETag");
        }
    }
    function fail(res, status, code, message) {
        stats.rejected += status === 403 ? 1 : 0;
        res.writeHead(status, { "Content-Type": "application/xml" });
        res.end(`<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>${message.replace(/[<&>]/g, "")}</Message></Error>`);
    }

    const server = http.createServer((req, res) => {
        const url = new URL(req.url, `http://${req.headers.host}`);
        const rawPath = req.url.split("?")[0];
        const prefix = `/${bucket}/`;
        cors(req, res);

        if (req.method === "GET" && url.pathname === "/_stats") {
            res.writeHead(200, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ ...stats, objects: objects.size }));
        }
        if (req.method === "OPTIONS") {
            const origin = req.headers.origin;
            if (!origin || !allowedOrigins.includes(origin)) return fail(res, 403, "CORSForbidden", "Origin not allowed");
            res.writeHead(204, {
                "Access-Control-Allow-Methods": "PUT, GET, HEAD",
                "Access-Control-Allow-Headers": "content-type",
                "Access-Control-Max-Age": "600"
            });
            return res.end();
        }
        if (!rawPath.startsWith(prefix)) return fail(res, 404, "NoSuchBucket", "Unknown bucket");
        const key = decodeURIComponent(rawPath.slice(prefix.length));
        if (!key) return fail(res, 400, "InvalidKey", "Missing key");

        if (req.method === "GET" || req.method === "HEAD") {
            const obj = objects.get(key);
            if (!obj) return fail(res, 404, "NoSuchKey", "The specified key does not exist.");
            const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? "");
            const body = range ? obj.body.subarray(+range[1], +range[2] + 1) : obj.body;
            res.writeHead(range ? 206 : 200, {
                "Content-Type": obj.contentType,
                "Content-Length": body.length,
                ETag: obj.etag,
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "public, max-age=31536000, immutable",
                ...(range ? { "Content-Range": `bytes ${range[1]}-${+range[1] + body.length - 1}/${obj.body.length}` } : {})
            });
            return res.end(req.method === "HEAD" ? undefined : body);
        }

        if (req.method !== "PUT" && req.method !== "DELETE") return fail(res, 405, "MethodNotAllowed", "Method not allowed");
        const reason = verifySigV4({ method: req.method, rawPath, searchParams: url.searchParams, headers: req.headers, credentials });
        if (reason) {
            log(`rejected ${req.method} ${key}: ${reason}`);
            return fail(res, 403, reason === "Request has expired" ? "AccessDenied" : "SignatureDoesNotMatch", reason);
        }
        if (req.method === "DELETE") {
            objects.delete(key);
            res.writeHead(204);
            return res.end();
        }

        const chunks = [];
        let size = 0;
        req.on("data", (c) => {
            size += c.length;
            if (size > MAX_OBJECT_BYTES) req.destroy();
            else chunks.push(c);
        });
        req.on("end", () => {
            const body = Buffer.concat(chunks);
            const declared = Number(req.headers["content-length"]);
            if (declared !== body.length) return fail(res, 400, "IncompleteBody", "Content-Length mismatch");
            const checksum = url.searchParams.get("x-amz-checksum-crc32") ?? req.headers["x-amz-checksum-crc32"];
            if (checksum) {
                const actual = Buffer.alloc(4);
                actual.writeUInt32BE(crc32(body));
                if (actual.toString("base64") !== checksum) return fail(res, 400, "BadDigest", "CRC32 checksum mismatch");
            }
            const etag = `"${createHash("md5").update(body).digest("hex")}"`;
            objects.set(key, { body, contentType: req.headers["content-type"] ?? "application/octet-stream", etag });
            stats.puts += 1;
            log(`stored ${key} (${body.length} B)`);
            res.writeHead(200, { ETag: etag });
            res.end();
        });
        return undefined;
    });

    return {
        objects,
        stats,
        url: `http://${host}:${port}`,
        listen: () =>
            new Promise((resolve, reject) => {
                server.once("error", reject);
                server.listen(port, host, () => resolve({ host, port: server.address().port }));
            }),
        address: () => server.address(),
        close: () => new Promise((resolve) => server.close(() => resolve()))
    };
}
