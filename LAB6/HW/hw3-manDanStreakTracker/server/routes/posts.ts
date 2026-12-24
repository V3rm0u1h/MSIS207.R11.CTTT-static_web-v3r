import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { HttpError } from '../httpError';
import { requireUser } from '../middleware/auth';
import { Post } from '../models/Post';
import { FEED_CHANNEL, POST_INSERTED, type Broadcaster, type Logger } from '../types';

export interface PostsDeps {
  verifyFirebaseToken: RequestHandler;
  broadcaster: Broadcaster | null;
  /** CDN base URL that every stored mediaUrl must start with. */
  cdnBaseUrl: string;
  /** Confirms the uploaded object exists and obeys the media policy (Sprint 2). */
  verifyMedia?: (key: string) => Promise<boolean>;
  log: Logger;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const NewPostSchema = z.strictObject({
  caption: z.string().trim().min(1, { error: 'Write a caption' }).max(280, { error: 'Keep it under 280 characters' }),
  mediaUrl: z.url({ protocol: /^https?$/ }).max(2048),
});

interface PostRecord {
  _id: { toString(): string };
  authorUid: string;
  username: string;
  caption: string;
  mediaUrl: string;
  createdAt: Date;
}

const toDto = (p: PostRecord) => ({
  _id: p._id.toString(),
  authorUid: p.authorUid,
  username: p.username,
  caption: p.caption,
  mediaUrl: p.mediaUrl,
  createdAt: p.createdAt.toISOString(),
});

export function createPostsRouter({ verifyFirebaseToken, broadcaster, cdnBaseUrl, verifyMedia, log }: PostsDeps): Router {
  // Express 5 Native Async Router
  const postsRouter = Router();
  postsRouter.get('/api/v2/posts', async (_req, res) => {
    const posts = await Post.find().sort({ createdAt: -1 }).limit(20).lean<PostRecord[]>();
    res.json(posts.map(toDto));
  });

  postsRouter.post('/api/v2/posts', verifyFirebaseToken, async (req, res) => {
    const user = requireUser(req);
    const { caption, mediaUrl } = NewPostSchema.parse(req.body);
    // Lightweight CDN pointer: only URLs under this user's upload prefix are accepted.
    const prefix = `${cdnBaseUrl.replace(/\/+$/, '')}/`;
    const key = mediaUrl.startsWith(prefix) ? mediaUrl.slice(prefix.length) : '';
    if (!new RegExp(`^evidence/${escapeRegExp(user.uid)}/\\d{13}\\.(?:jpeg|png|webp)$`).test(key)) {
      throw new HttpError(400, 'mediaUrl must be an upload signed for this account');
    }
    if (verifyMedia && !(await verifyMedia(key))) throw new HttpError(400, 'Uploaded media was not found or breaks the media policy');
    const created = await Post.create({ authorUid: user.uid, username: user.name, caption, mediaUrl });
    const dto = toDto(created);
    await broadcaster?.trigger(FEED_CHANNEL, POST_INSERTED, dto).catch((err: unknown) => {
      // The post is saved; a failed delta only delays other viewers until reload.
      log.error(`pusher trigger failed: ${err instanceof Error ? err.message : String(err)}`);
    });
    res.status(201).json(dto);
  });
  return postsRouter;
}
