import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makePost } from "../test/fixtures";

vi.mock("./firebase", () => ({ getIdToken: vi.fn(async () => "id-token-123") }));

import { ApiError, createPost, fetchPosts } from "./api";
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

describe("createPost (native FormData)", () => {
    it("sends the FormData object as the body with a Bearer token and NO manual Content-Type", async () => {
        const post = makePost();
        fetchMock.mockResolvedValue(json({ post }, 201));
        const form = new FormData();
        form.set("caption", "Replay");
        form.set("media", new File([new Uint8Array([0x89, 0x50])], "a.png", { type: "image/png" }));

        await expect(createPost(form)).resolves.toEqual(post);
        const [url, init] = fetchMock.mock.calls[0]!;
        expect(url).toBe("/api/posts");
        expect(init?.body).toBe(form);
        const headers = new Headers(init?.headers);
        expect(headers.get("authorization")).toBe("Bearer id-token-123");
        expect(headers.has("content-type")).toBe(false);
    });

    it("the browser serializes it as multipart with a boundary", async () => {
        const form = new FormData();
        form.set("caption", "x");
        const req = new Request("http://localhost/api/posts", { method: "POST", body: form });
        expect(req.headers.get("content-type")).toMatch(/^multipart\/form-data; boundary=/);
    });

    it("refuses to send without a signed-in user", async () => {
        vi.mocked(getIdToken).mockResolvedValueOnce(null);
        await expect(createPost(new FormData())).rejects.toMatchObject({ status: 401 });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("surfaces server validation details as ApiError", async () => {
        fetchMock.mockResolvedValue(json({ error: "Validation failed", details: { caption: "Caption is required" } }, 400));
        const err = await createPost(new FormData()).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(ApiError);
        expect(err).toMatchObject({ status: 400, details: { caption: "Caption is required" } });
    });

    it("rejects a malformed success body instead of rendering it", async () => {
        fetchMock.mockResolvedValue(json({ post: { ...makePost(), _id: 7 } }, 201));
        await expect(createPost(new FormData())).rejects.toThrow();
    });
});

describe("fetchPosts", () => {
    it("parses the posts list", async () => {
        const posts = [makePost(), makePost()];
        fetchMock.mockResolvedValue(json({ posts }));
        await expect(fetchPosts()).resolves.toEqual(posts);
    });
});
