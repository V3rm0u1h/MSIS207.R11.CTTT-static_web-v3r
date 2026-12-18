import { Router } from "express";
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

    return router;
}
