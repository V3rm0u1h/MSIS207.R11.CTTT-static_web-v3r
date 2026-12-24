import { Router, type Request, type RequestHandler, type Response } from 'express';
import type { MediaStorage } from '../config/storage';
import { extensionOf, SignRequestSchema, SIGNED_URL_TTL_SECONDS } from '../lib/mediaPolicy';
import { requireUser } from '../middleware/auth';

/**
 * Sprint 2 (Part B): POST /api/v2/media/sign. The browser sends only file
 * metadata; the answer is a 120-second presigned PUT straight to R2/S3, so no
 * file bytes pass through Express. Invalid metadata is a 400 (the Zod error
 * reaches the Express 5 error handler), not a 500.
 */
export function createMediaRouter({ verifyFirebaseToken, storage }: { verifyFirebaseToken: RequestHandler; storage: MediaStorage }): Router {
  const router = Router();
  router.post('/sign', verifyFirebaseToken, async (req: Request, res: Response) => {
    const user = requireUser(req);
    const { mimeType, size } = SignRequestSchema.parse(req.body);
    const key = `evidence/${user.uid}/${Date.now()}.${extensionOf(mimeType)}`;
    const uploadUrl = await storage.signPut({ key, mimeType, size });
    const publicUrl = storage.publicUrl(key);
    res.set('Cache-Control', 'no-store');
    res.json({ uploadUrl, publicUrl, expiresIn: SIGNED_URL_TTL_SECONDS });
  });
  return router;
}
