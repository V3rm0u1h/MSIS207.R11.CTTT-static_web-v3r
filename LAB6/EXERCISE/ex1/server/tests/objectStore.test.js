import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PNG_1PX, STORE_CREDENTIALS, startStore } from "./helpers.js";
import { createStorage } from "../src/config/storage.js";

let env;
beforeAll(async () => {
    env = await startStore();
});
afterAll(async () => {
    await env.store.close();
});

const KEY = "uploads/ana/00000000-0000-4000-8000-000000000000.png";

function sign(overrides = {}) {
    return env.storage.signPut({ key: KEY, contentType: "image/png", size: PNG_1PX.length, expiresIn: 300, ...overrides });
}

describe("local R2 stand-in verifies SDK presigned URLs independently", () => {
    it("binds Content-Type and Content-Length in SignedHeaders, no empty-body checksum", async () => {
        const url = new URL(await sign());
        expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host");
        expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
        expect(url.searchParams.has("x-amz-checksum-crc32")).toBe(false);
    });

    it("accepts the exact signed upload", async () => {
        const res = await fetch(await sign(), { method: "PUT", body: PNG_1PX, headers: { "Content-Type": "image/png" } });
        expect(res.status).toBe(200);
    });

    it("rejects a different Content-Type than the one signed", async () => {
        const res = await fetch(await sign(), { method: "PUT", body: PNG_1PX, headers: { "Content-Type": "text/html" } });
        expect(res.status).toBe(403);
        expect(await res.text()).toContain("SignatureDoesNotMatch");
    });

    it("rejects a body of a different size than signed", async () => {
        const res = await fetch(await sign(), { method: "PUT", body: Buffer.concat([PNG_1PX, Buffer.alloc(10)]), headers: { "Content-Type": "image/png" } });
        expect(res.status).toBe(403);
    });

    it("rejects a tampered key or signature", async () => {
        const url = new URL(await sign());
        const other = new URL(url);
        other.pathname = url.pathname.replace("ana", "bob");
        expect((await fetch(other, { method: "PUT", body: PNG_1PX, headers: { "Content-Type": "image/png" } })).status).toBe(403);
        url.searchParams.set("X-Amz-Signature", "0".repeat(64));
        expect((await fetch(url, { method: "PUT", body: PNG_1PX, headers: { "Content-Type": "image/png" } })).status).toBe(403);
    });

    it("rejects an expired URL", async () => {
        const url = await sign({ expiresIn: 1 });
        await new Promise((r) => setTimeout(r, 1100));
        const res = await fetch(url, { method: "PUT", body: PNG_1PX, headers: { "Content-Type": "image/png" } });
        expect(res.status).toBe(403);
        expect(await res.text()).toContain("Request has expired");
    });

    it("rejects URLs signed with the wrong secret", async () => {
        const forged = createStorage({
            S3_ENDPOINT: env.endpoint,
            S3_BUCKET: "evidence",
            S3_ACCESS_KEY_ID: STORE_CREDENTIALS.accessKeyId,
            S3_SECRET_ACCESS_KEY: "wrong-secret",
            MEDIA_PUBLIC_BASE_URL: `${env.endpoint}/evidence`
        });
        const url = await forged.signPut({ key: KEY, contentType: "image/png", size: PNG_1PX.length, expiresIn: 300 });
        expect((await fetch(url, { method: "PUT", body: PNG_1PX, headers: { "Content-Type": "image/png" } })).status).toBe(403);
    });

    it("answers CORS preflight only for the allowed browser origin", async () => {
        const ok = await fetch(`${env.endpoint}/evidence/${KEY}`, {
            method: "OPTIONS",
            headers: { Origin: "http://localhost:5211", "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type" }
        });
        expect(ok.status).toBe(204);
        expect(ok.headers.get("access-control-allow-origin")).toBe("http://localhost:5211");
        const evil = await fetch(`${env.endpoint}/evidence/${KEY}`, { method: "OPTIONS", headers: { Origin: "https://evil.example" } });
        expect(evil.status).toBe(403);
    });

    it("SDK header-signed operations (HEAD/GET range/DELETE) are verified too", async () => {
        await fetch(await sign(), { method: "PUT", body: PNG_1PX, headers: { "Content-Type": "image/png" } });
        expect(await env.storage.head(KEY)).toEqual({ size: PNG_1PX.length, contentType: "image/png" });
        expect((await env.storage.readHead(KEY, 8)).equals(PNG_1PX.subarray(0, 8))).toBe(true);
        await env.storage.remove(KEY);
        expect(await env.storage.head(KEY)).toBeNull();
    });
});
