// Development-only Cloudinary stand-in: the subset of the Upload, Admin and
// delivery APIs used by the signed direct-upload flow, so it runs locally
// without an account.
//  POST   /v1_1/:cloud/image/upload             signed multipart upload (FormData)
//  GET    /v1_1/:cloud/resources/image/upload/* Admin API (Basic auth)
//  DELETE /v1_1/:cloud/resources/image/upload   Admin API (Basic auth)
//  GET    /:cloud/image/upload/v:version/:id.:fmt delivery (public CDN)
// The signature check below is written from Cloudinary's documented rule, not
// by calling the API's signer, so a signing bug cannot verify itself.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import express from "express";
import multer from "multer";
import { fileTypeFromBuffer } from "file-type";
import { imageSize } from "image-size";

const FORMAT_BY_MIME = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const MIME_BY_FORMAT = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
const SIGNATURE_WINDOW_S = 3600;

function expectedSignature(params, secret, algorithm) {
    const payload = Object.keys(params)
        .filter((k) => !["file", "cloud_name", "resource_type", "api_key", "signature"].includes(k) && params[k] !== "")
        .sort()
        .map((k) => `${k}=${params[k]}`)
        .join("&");
    return createHash(algorithm).update(payload + secret).digest("hex");
}

function cloudinaryError(res, status, message) {
    res.status(status).json({ error: { message } });
}

export function createLocalCloudinary({
    port = 7281,
    host = "127.0.0.1",
    cloud,
    apiKey,
    apiSecret,
    algorithm = "sha1", // Cloudinary's default signature algorithm
    allowedOrigins = [],
    maxBytes = 10 * 1024 * 1024, // Cloudinary free-plan image limit
    now = () => Date.now(),
    log = () => {}
}) {
    const resources = new Map(); // public_id -> resource
    // lastUploadFields: names of the multipart parts of the latest upload (for e2e checks).
    const stats = { uploads: 0, rejected: 0, lastUploadFields: [] };
    const app = express();
    const base = () => `http://${host}:${server.address().port}`;

    app.use((req, res, next) => {
        const origin = req.get("origin");
        if (origin && allowedOrigins.includes(origin)) {
            res.set({ "Access-Control-Allow-Origin": origin, Vary: "Origin" });
            if (req.method === "OPTIONS") {
                res.set({ "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "x-requested-with", "Access-Control-Max-Age": "600" });
                return res.sendStatus(204);
            }
        } else if (req.method === "OPTIONS") {
            return res.sendStatus(403);
        }
        return next();
    });

    app.get("/_stats", (_req, res) => res.json({ ...stats, resources: resources.size }));

    const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxBytes, files: 1, fields: 20 } });
    app.post("/v1_1/:cloud/image/upload", (req, res) => {
        upload.single("file")(req, res, async (err) => {
            const reject = (status, message) => {
                stats.rejected += 1;
                log(`rejected upload: ${message}`);
                cloudinaryError(res, status, message);
            };
            if (err) return reject(400, err.code === "LIMIT_FILE_SIZE" ? `File size too large. Maximum is ${maxBytes}.` : "Invalid multipart body");
            if (req.params.cloud !== cloud) return reject(404, "Unknown cloud name");
            const params = { ...req.body };
            stats.lastUploadFields = [...Object.keys(params), ...(req.file ? [req.file.fieldname] : [])].sort();
            if (params.api_key !== apiKey) return reject(401, "Unknown API key");
            const timestamp = Number(params.timestamp);
            if (!Number.isInteger(timestamp)) return reject(401, "Missing required parameter - timestamp");
            const ageS = now() / 1000 - timestamp;
            if (ageS > SIGNATURE_WINDOW_S) return reject(401, "Stale request - reported time is more than 1 hour ago");
            if (ageS < -SIGNATURE_WINDOW_S) return reject(401, "Stale request - reported time is in the future");
            const given = Buffer.from(String(params.signature ?? ""), "hex");
            const expected = Buffer.from(expectedSignature(params, apiSecret, algorithm), "hex");
            if (given.length !== expected.length || !timingSafeEqual(given, expected)) return reject(401, "Invalid Signature");
            if (!req.file) return reject(400, "Missing required parameter - file");

            const detected = await fileTypeFromBuffer(req.file.buffer);
            const format = detected ? FORMAT_BY_MIME[detected.mime] : undefined;
            if (!format) return reject(400, "Invalid image file");
            const allowed = String(params.allowed_formats ?? "").split(",").filter(Boolean);
            if (allowed.length > 0 && !allowed.includes(format)) return reject(400, `Image format ${format} not allowed`);
            // Fixed-folder mode: the stored id is folder/public_id; without a
            // public_id Cloudinary generates a random one (so an unbound
            // signature can be replayed for any number of new assets).
            const folder = String(params.folder ?? "").replace(/^\/+|\/+$/g, "");
            const leaf = String(params.public_id ?? "") || randomBytes(10).toString("hex");
            const publicId = folder ? `${folder}/${leaf}` : leaf;
            if (!/^[\w/-]{1,200}$/.test(publicId)) return reject(400, "Invalid public_id");
            if (params.overwrite === "false" && resources.has(publicId)) {
                return res.json(resources.get(publicId)); // Cloudinary returns the existing asset
            }
            let dims = {};
            try {
                dims = imageSize(req.file.buffer);
            } catch {
                return reject(400, "Invalid image file");
            }
            const version = Math.floor(now() / 1000);
            const resource = {
                asset_id: createHash("md5").update(publicId + version).digest("hex"),
                public_id: publicId,
                version,
                format,
                resource_type: "image",
                type: "upload",
                bytes: req.file.size,
                width: dims.width,
                height: dims.height,
                created_at: new Date(now()).toISOString(),
                secure_url: `${base()}/${cloud}/image/upload/v${version}/${publicId}.${format}`,
                url: `${base()}/${cloud}/image/upload/v${version}/${publicId}.${format}`
            };
            resources.set(publicId, { ...resource, _body: req.file.buffer });
            stats.uploads += 1;
            log(`stored ${publicId}.${format} (${req.file.size} B)`);
            return res.json(resource);
        });
    });

    function requireAdmin(req, res, next) {
        const expected = `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`;
        const given = req.get("authorization") ?? "";
        if (given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
            return cloudinaryError(res, 401, "Invalid credentials");
        }
        return next();
    }
    const publicView = ({ _body, ...rest }) => rest;

    app.get("/v1_1/:cloud/resources/image/upload/*publicId", requireAdmin, (req, res) => {
        const id = [].concat(req.params.publicId).join("/");
        const resource = resources.get(id);
        if (!resource) return cloudinaryError(res, 404, `Resource not found - ${id}`);
        return res.json(publicView(resource));
    });
    app.delete("/v1_1/:cloud/resources/image/upload", requireAdmin, (req, res) => {
        const ids = [].concat(req.query["public_ids[]"] ?? req.query.public_ids ?? []);
        const deleted = Object.fromEntries(ids.map((id) => [id, resources.delete(String(id)) ? "deleted" : "not_found"]));
        res.json({ deleted });
    });

    app.get("/:cloud/image/upload/v:version/*path", (req, res) => {
        const path = [].concat(req.params.path).join("/");
        const m = /^(.+)\.(jpg|png|webp|gif)$/.exec(path);
        const resource = m && resources.get(m[1]);
        if (!resource || resource.format !== m[2] || String(resource.version) !== req.params.version) return res.sendStatus(404);
        res.set({ "Content-Type": MIME_BY_FORMAT[resource.format], "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "cross-origin" });
        return res.send(resource._body);
    });

    let server;
    return {
        resources,
        stats,
        listen: () =>
            new Promise((resolve, reject) => {
                server = app.listen(port, host);
                server.once("listening", () => resolve({ host, port: server.address().port }));
                server.once("error", reject);
            }),
        url: () => base(),
        close: () => new Promise((resolve) => server.close(() => resolve()))
    };
}
