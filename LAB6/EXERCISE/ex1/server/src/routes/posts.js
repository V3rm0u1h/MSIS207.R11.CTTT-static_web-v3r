import { Router } from "express";
import mongoose from "mongoose";
import { Post, toPostDTO } from "../models/Post.js";
import { CreatePostSchema, HttpError, ListQuerySchema, parseOrThrow } from "../lib/validation.js";
import { MAX_MEDIA_BYTES, MEDIA_TYPES, isOwnMediaKey } from "../lib/mediaPolicy.js";
import { FEED_CHANNEL } from "../config/pusher.js";
import { SNIFF_BYTES, sniffImageType } from "../lib/magicBytes.js";

/**
 * @param {{ authenticate: import("express").RequestHandler, broadcaster: { trigger(c: string, e: string, d: unknown): Promise<unknown> } | null, storage: ReturnType<typeof import("../config/storage.js").createStorage>, log?: (m: string) => void }} deps
 */
export function postsRouter({ authenticate, broadcaster, storage, log = () => {} }) {
    const router = Router();

    async function broadcast(event, dto) {
        if (!broadcaster) return;
        try {
            await broadcaster.trigger(FEED_CHANNEL, event, dto);
        } catch (err) {
            log(`pusher ${event} failed: ${err.message}`);
        }
    }

    router.get("/", async (req, res) => {
        const { limit, author } = parseOrThrow(ListQuerySchema, req.query);
        const docs = await Post.find(author ? { authorUid: author } : {}).sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
        res.json({ posts: docs.map(toPostDTO) });
    });

    /** Step 3 (slide 1.1): lightweight JSON metadata referencing the uploaded object. */
    router.post("/", authenticate, async (req, res) => {
        const body = parseOrThrow(CreatePostSchema, req.body ?? {});
        let mediaUrl;
        if (body.mediaKey) {
            if (!storage) throw new HttpError(503, "Media storage is not configured");
            if (!isOwnMediaKey(req.user.uid, body.mediaKey)) throw new HttpError(400, "Validation failed", { mediaKey: "Unknown upload" });
            const head = await storage.head(body.mediaKey);
            if (!head) throw new HttpError(400, "Validation failed", { mediaKey: "Upload not found; upload the file before posting" });
            // The bytes went straight to storage, so Express never saw them:
            // sniff the stored object's magic bytes before accepting it.
            const sniffed = await sniffImageType(await storage.readHead(body.mediaKey, SNIFF_BYTES));
            if (!MEDIA_TYPES[head.contentType] || head.size > MAX_MEDIA_BYTES || sniffed !== head.contentType) {
                await storage.remove(body.mediaKey).catch((err) => log(`cleanup of ${body.mediaKey} failed: ${err.message}`));
                throw new HttpError(400, "Validation failed", { mediaKey: "The uploaded file is not a valid JPEG, PNG or WebP image" });
            }
            mediaUrl = storage.publicUrl(body.mediaKey);
        }
        const doc = await Post.create({
            caption: body.caption,
            sourceUrl: body.sourceUrl,
            mediaKey: body.mediaKey,
            mediaUrl,
            authorUid: req.user.uid,
            authorName: req.user.name
        });
        const dto = toPostDTO(doc);
        await broadcast("post-created", dto);
        res.status(201).json({ post: dto });
    });

    router.param("id", (_req, _res, next, id) => {
        if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Post not found");
        next();
    });

    const REACTIONS = { likes: "likedBy", verifications: "verifiedBy" };
    for (const [path, field] of Object.entries(REACTIONS)) {
        const react = (add) => async (req, res) => {
            const uid = req.user.uid;
            const filter = { _id: req.params.id, [field]: add ? { $ne: uid } : uid };
            if (field === "verifiedBy") filter.authorUid = { $ne: uid };
            const update = add ? { $addToSet: { [field]: uid } } : { $pull: { [field]: uid } };
            const doc = await Post.findOneAndUpdate(filter, { ...update, $inc: { rev: 1 } }, { new: true }).lean();
            if (doc) {
                const dto = toPostDTO(doc);
                await broadcast("post-updated", dto);
                return res.json({ post: dto });
            }
            const current = await Post.findById(req.params.id).lean();
            if (!current) throw new HttpError(404, "Post not found");
            if (field === "verifiedBy" && current.authorUid === uid) throw new HttpError(403, "You cannot verify your own evidence");
            return res.json({ post: toPostDTO(current) });
        };
        router.put(`/:id/${path}`, authenticate, react(true));
        router.delete(`/:id/${path}`, authenticate, react(false));
    }

    return router;
}
