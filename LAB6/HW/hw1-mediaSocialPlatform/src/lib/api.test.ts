import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makePost } from "../test/fixtures";

vi.mock("./firebase", () => ({ getIdToken: vi.fn(async () => "id-token-123") }));

import { ApiError, createPost, fetchPosts, signUpload } from "./api";
import { SIGNED } from "../test/signed";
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


describe("step 1: signUpload sends metadata only", () => {
    it("posts {contentType, size} JSON with a Bearer token — never the bytes", async () => {
        fetchMock.mockResolvedValue(json(SIGNED, 201));
        await expect(signUpload(png())).resolves.toEqual(SIGNED);
        const [url, init] = fetchMock.mock.calls[0]!;
        expect(url).toBe("/api/v2/media/sign");
        expect(JSON.parse(String(init?.body))).toEqual({ contentType: "image/png", size: 4 });
        expect(new Headers(init?.headers).get("authorization")).toBe("Bearer id-token-123");
    });

    it("rejects a sign response with a TTL over 300 s, a foreign public_id or extra fields", async () => {
        fetchMock.mockResolvedValueOnce(json({ ...SIGNED, expiresIn: 3600 }, 201));
        await expect(signUpload(png())).rejects.toThrow();
        fetchMock.mockResolvedValueOnce(json({ ...SIGNED, publicId: "../../etc/passwd" }, 201));
        await expect(signUpload(png())).rejects.toThrow();
        fetchMock.mockResolvedValueOnce(json({ ...SIGNED, fields: { ...SIGNED.fields, public_id: "evidence/bob/00000000-0000-4000-8000-000000000000" } }, 201));
        await expect(signUpload(png())).rejects.toThrow("Signed public_id mismatch");
        fetchMock.mockResolvedValueOnce(json({ ...SIGNED, fields: { ...SIGNED.fields, api_secret: "leak" } }, 201));
        await expect(signUpload(png())).rejects.toThrow();
    });

    it("refuses without a signed-in user", async () => {
        vi.mocked(getIdToken).mockResolvedValueOnce(null);
        await expect(signUpload(png())).rejects.toMatchObject({ status: 401 });
        expect(fetchMock).not.toHaveBeenCalled();
    });
});

const CID = "4b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d";

describe("step 3: createPost sends JSON metadata", () => {
    it("posts caption/source/mediaPublicId/clientId as JSON", async () => {
        const post = makePost();
        fetchMock.mockResolvedValue(json({ post }, 201));
        await expect(createPost({ caption: "c", mediaPublicId: SIGNED.publicId, clientId: CID })).resolves.toEqual(post);
        const [url, init] = fetchMock.mock.calls[0]!;
        expect(url).toBe("/api/v2/posts");
        expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
        expect(JSON.parse(String(init?.body))).toEqual({ caption: "c", mediaPublicId: SIGNED.publicId, clientId: CID });
    });

    it("surfaces server validation details as ApiError", async () => {
        fetchMock.mockResolvedValue(json({ error: "Validation failed", details: { mediaPublicId: "Upload not found" } }, 400));
        const err = await createPost({ caption: "c", clientId: CID }).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(ApiError);
        expect(err).toMatchObject({ status: 400, details: { mediaPublicId: "Upload not found" } });
    });

    it("rejects a malformed success body instead of rendering it", async () => {
        fetchMock.mockResolvedValue(json({ post: { ...makePost(), mediaUrl: "javascript:alert(1)" } }, 201));
        await expect(createPost({ caption: "c", clientId: CID })).rejects.toThrow();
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
