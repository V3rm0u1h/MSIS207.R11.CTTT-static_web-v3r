import { Router } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { Post, toPostDTO } from "../models/Post.js";
import { ALLOWED_MIME, MAX_UPLOAD_BYTES, removeMedia, saveMedia } from "../lib/media.js";
import { CreatePostSchema, HttpError, ListQuerySchema, parseOrThrow } from "../lib/validation.js";
import { FEED_CHANNEL } from "../config/pusher.js";

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 4, fieldSize: 2048 },
    fileFilter(_req, file, cb) {
        if (ALLOWED_MIME[file.mimetype]) return cb(null, true);
        return cb(new HttpError(415, "Only JPEG, PNG or WebP images are accepted"));
    }
});

/**
 * @param {{ authenticate: import("express").RequestHandler, broadcaster: { trigger(channel: string, event: string, data: unknown): Promise<unknown> } | null, mediaDir: string, log?: (msg: string) => void }} deps
 */
export function postsRouter({ authenticate, broadcaster, mediaDir, log = () => {} }) {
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
        const { limit } = parseOrThrow(ListQuerySchema, req.query);
        const docs = await Post.find().sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
        res.json({ posts: docs.map(toPostDTO) });
    });

    router.post("/", authenticate, upload.single("media"), async (req, res) => {
        const body = parseOrThrow(CreatePostSchema, { ...req.body });
        const mediaPath = req.file ? await saveMedia(mediaDir, req.file) : undefined;
        let doc;
        try {
            doc = await Post.create({ ...body, mediaPath, authorUid: req.user.uid, authorName: req.user.name });
        } catch (err) {
            if (mediaPath) await removeMedia(mediaDir, mediaPath);
            throw err;
        }
        const dto = toPostDTO(doc);
        await broadcast("post-created", dto);
        res.status(201).json({ post: dto });
    });

    router.param("id", (_req, _res, next, id) => {
        if (!mongoose.isValidObjectId(id)) throw new HttpError(404, "Post not found");
        next();
    });

    /**
     * Idempotent reaction set/unset: PUT adds the caller, DELETE removes them.
     * $addToSet/$pull are atomic, so concurrent likes never lose an update.
     */
    const REACTIONS = { likes: "likedBy", verifications: "verifiedBy" };
    for (const [path, field] of Object.entries(REACTIONS)) {
        const react = (add) => async (req, res) => {
            const uid = req.user.uid;
            const filter = { _id: req.params.id, [field]: add ? { $ne: uid } : uid };
            if (field === "verifiedBy") filter.authorUid = { $ne: uid };
            const update = add ? { $addToSet: { [field]: uid } } : { $pull: { [field]: uid } };
            // The membership test is part of the atomic update: a repeated or
            // concurrent duplicate request matches nothing and changes nothing.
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
