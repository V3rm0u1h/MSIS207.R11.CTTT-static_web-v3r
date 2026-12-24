import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { HttpError } from './httpError';
import { createLeagueRouter } from './routes/league';
import { createPostsRouter } from './routes/posts';
import type { Broadcaster, Logger } from './types';

export interface AppDeps {
  verifyFirebaseToken: RequestHandler;
  broadcaster: Broadcaster | null;
  cdnBaseUrl: string;
  /** Mounted at /api/v2/media when object storage is configured (Sprint 2). */
  mediaRouter?: express.Router;
  verifyMedia?: (key: string) => Promise<boolean>;
  log: Logger;
}

export function createApp({ verifyFirebaseToken, broadcaster, cdnBaseUrl, mediaRouter, verifyMedia, log }: AppDeps): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });
  if (mediaRouter) app.use('/api/v2/media', mediaRouter);
  app.use(createPostsRouter({ verifyFirebaseToken, broadcaster, cdnBaseUrl, log, ...(verifyMedia ? { verifyMedia } : {}) }));
  app.use(createLeagueRouter({ verifyFirebaseToken, broadcaster, log }));
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Express 5 forwards rejected promises from async handlers here.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({ error: 'Validation failed', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
      return;
    }
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    const type = typeof err === 'object' && err !== null && 'type' in err ? err.type : undefined;
    if (type === 'entity.parse.failed' || type === 'entity.too.large') {
      res.status(400).json({ error: 'Invalid JSON body' });
      return;
    }
    if (err instanceof Error && (err.name === 'ValidationError' || err.name === 'CastError')) {
      res.status(400).json({ error: 'Validation failed' });
      return;
    }
    log.error(`unhandled: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
    res.status(500).json({ error: 'Internal server error' });
  });
  return app;
}
