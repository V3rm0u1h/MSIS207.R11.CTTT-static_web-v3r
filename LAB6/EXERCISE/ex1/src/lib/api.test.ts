import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makePost } from "../test/fixtures";

vi.mock("./firebase", () => ({ getIdToken: vi.fn(async () => "id-token-123") }));

import { ApiError, createPost, fetchPosts, signUpload, uploadToStorage, type SignedUpload } from "./api";
import { getIdToken } from "./firebase";

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const png = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "frame.png", { type: "image/png" });
const SIGNED: SignedUpload = {
    uploadUrl: "https://bucket.r2.example/evidence/uploads/ana/00000000-0000-4000-8000-000000000000.png?X-Amz-Signature=abc",
    method: "PUT",
    headers: { "Content-Type": "image/png" },
    key: "uploads/ana/00000000-0000-4000-8000-000000000000.png",
    publicUrl: "https://cdn.example/uploads/ana/00000000-0000-4000-8000-000000000000.png",
    expiresIn: 300
};

describe("step 1: signUpload sends metadata only", () => {
    it("posts {contentType, size} JSON with a Bearer token — never the bytes", async () => {
        fetchMock.mockResolvedValue(json(SIGNED, 201));
        await expect(signUpload(png())).resolves.toEqual(SIGNED);
        const [url, init] = fetchMock.mock.calls[0]!;
        expect(url).toBe("/api/v2/media/sign");
        expect(JSON.parse(String(init?.body))).toEqual({ contentType: "image/png", size: 4 });
        expect(new Headers(init?.headers).get("authorization")).toBe("Bearer id-token-123");
    });

    it("rejects a sign response that would exceed the 300 s TTL or points at a foreign key", async () => {
        fetchMock.mockResolvedValueOnce(json({ ...SIGNED, expiresIn: 3600 }, 201));
        await expect(signUpload(png())).rejects.toThrow();
        fetchMock.mockResolvedValueOnce(json({ ...SIGNED, key: "../../etc/passwd" }, 201));
        await expect(signUpload(png())).rejects.toThrow();
    });

    it("refuses without a signed-in user", async () => {
        vi.mocked(getIdToken).mockResolvedValueOnce(null);
        await expect(signUpload(png())).rejects.toMatchObject({ status: 401 });
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

describe("step 2: uploadToStorage", () => {
    it("PUTs the File to the signed URL with exactly the signed Content-Type and no Authorization", async () => {
        fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
        const file = png();
        await uploadToStorage(SIGNED, file);
        const [url, init] = fetchMock.mock.calls[0]!;
        expect(url).toBe(SIGNED.uploadUrl);
        expect(init?.method).toBe("PUT");
        expect(init?.body).toBe(file);
        const headers = new Headers(init?.headers);
        expect(headers.get("content-type")).toBe("image/png");
        expect(headers.has("authorization")).toBe(false); // the ID token never goes to storage
    });

    it("surfaces a storage rejection", async () => {
        fetchMock.mockResolvedValue(new Response("<Error/>", { status: 403 }));
        await expect(uploadToStorage(SIGNED, png())).rejects.toMatchObject({ status: 403 });
    });
});

describe("step 3: createPost sends JSON metadata", () => {
    it("posts caption/source/mediaKey as JSON", async () => {
        const post = makePost();
        fetchMock.mockResolvedValue(json({ post }, 201));
        await expect(createPost({ caption: "c", mediaKey: SIGNED.key })).resolves.toEqual(post);
        const [url, init] = fetchMock.mock.calls[0]!;
        expect(url).toBe("/api/v2/posts");
        expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
        expect(JSON.parse(String(init?.body))).toEqual({ caption: "c", mediaKey: SIGNED.key });
    });

    it("surfaces server validation details as ApiError", async () => {
        fetchMock.mockResolvedValue(json({ error: "Validation failed", details: { mediaKey: "Upload not found" } }, 400));
        const err = await createPost({ caption: "c" }).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(ApiError);
        expect(err).toMatchObject({ status: 400, details: { mediaKey: "Upload not found" } });
    });

    it("rejects a malformed success body instead of rendering it", async () => {
        fetchMock.mockResolvedValue(json({ post: { ...makePost(), mediaUrl: "javascript:alert(1)" } }, 201));
        await expect(createPost({ caption: "c" })).rejects.toThrow();
    });
});

describe("fetchPosts", () => {
    it("parses the v2 posts list", async () => {
        const posts = [makePost(), makePost({ mediaUrl: "https://cdn.example/evidence/uploads/ana/a.png" })];
        fetchMock.mockResolvedValue(json({ posts }));
        await expect(fetchPosts()).resolves.toEqual(posts);
        expect(fetchMock.mock.calls[0]![0]).toBe("/api/v2/posts?limit=20");
    });
});
