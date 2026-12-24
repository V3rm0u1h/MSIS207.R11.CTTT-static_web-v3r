/** Identity taken from a verified Firebase ID token (never from the request body). */
export interface AuthUser {
  uid: string;
  name: string;
  /** Custom claim `matchOfficial: true`: may publish match results. */
  matchOfficial: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** The subset of the Pusher server SDK the API uses (a fake in tests). */
export interface Broadcaster {
  trigger(channel: string, event: string, data: unknown): Promise<unknown>;
}

export interface Logger {
  info(message: string): void;
  error(message: string): void;
}

export const FEED_CHANNEL = 'posts';
export const POST_INSERTED = 'inserted';
export const MATCH_CHANNEL = 'matches';
export const MATCH_RESULT = 'result';
