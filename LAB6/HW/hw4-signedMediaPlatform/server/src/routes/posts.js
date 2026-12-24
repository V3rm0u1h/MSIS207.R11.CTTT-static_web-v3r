import { Router } from "express";
import mongoose from "mongoose";
import { Post, toPostDTO } from "../models/Post.js";
import { CreatePostSchema, HttpError, ListQuerySchema, parseOrThrow } from "../lib/validation.js";
import { ALLOWED_FORMATS, MAX_MEDIA_BYTES, isOwnPublicId } from "../lib/mediaPolicy.js";
import { FEED_CHANNEL } from "../config/pusher.js";

/**
 * @param {{ authenticate: import("express").RequestHandler, broadcaster: { trigger(c: string, e: string, d: unknown): Promise<unknown> } | null, media: ReturnType<typeof import("../config/cloudinary.js").createCloudinary>, log?: (m: string) => void }} deps
 */
export function postsRouter({ authenticate, broadcaster, media, log = () => {} }) {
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
        const uid = req.user.uid;
        if (body.clientId) {
            const existing = await Post.findOne({ authorUid: uid, clientId: body.clientId }).lean();
            if (existing) return res.status(200).json({ post: toPostDTO(existing) });
        }
        let mediaUrl;
        if (body.mediaPublicId) {
            if (!media) throw new HttpError(503, "Media storage is not configured");
            if (!isOwnPublicId(req.user.uid, body.mediaPublicId)) throw new HttpError(400, "Validation failed", { mediaPublicId: "Unknown upload" });
            // The bytes went browser → Cloudinary; confirm what was stored.
            const resource = await media.getResource(body.mediaPublicId);
            if (!resource) throw new HttpError(400, "Validation failed", { mediaPublicId: "Upload not found; upload the image before posting" });
            const url = String(resource.secure_url ?? "");
            if (!ALLOWED_FORMATS.includes(resource.format) || !(resource.bytes > 0 && resource.bytes <= MAX_MEDIA_BYTES) || !url.startsWith(media.deliveryPrefix)) {
                await media.deleteResource(body.mediaPublicId);
                throw new HttpError(400, "Validation failed", { mediaPublicId: "The uploaded file must be a JPEG, PNG or WebP image of 5 MB or less" });
            }
            mediaUrl = url;
        }
        let doc;
        try {
            doc = await Post.create({
                caption: body.caption,
                sourceUrl: body.sourceUrl,
                mediaPublicId: body.mediaPublicId,
                mediaUrl,
                clientId: body.clientId,
                authorUid: uid,
                authorName: req.user.name
            });
        } catch (err) {
            // Two concurrent submits with the same clientId: the unique index lets
            // exactly one insert win; the loser answers with the winner's post.
            if (err?.code !== 11000 || !body.clientId) throw err;
            const winner = await Post.findOne({ authorUid: uid, clientId: body.clientId }).lean();
            if (!winner) throw err;
            return res.status(200).json({ post: toPostDTO(winner) });
        }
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
