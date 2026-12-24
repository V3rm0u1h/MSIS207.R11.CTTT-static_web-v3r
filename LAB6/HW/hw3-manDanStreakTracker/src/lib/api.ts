import { z } from 'zod';
import { LeagueSchema, type League } from '../types/match';
import { PostSchema, type Post } from '../types/post';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const ErrorBody = z.object({ error: z.string() });

async function readJson(res: Response): Promise<unknown> {
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const parsed = ErrorBody.safeParse(body);
    throw new ApiError(res.status, parsed.success ? parsed.data.error : `Request failed (${res.status})`);
  }
  return body;
}

/** Every payload crosses a Zod parse boundary before it reaches React state. */
export async function fetchLeague(signal?: AbortSignal): Promise<League> {
  return LeagueSchema.parse(await readJson(await fetch('/api/v2/league', signal ? { signal } : {})));
}

export async function fetchPosts(signal?: AbortSignal): Promise<Post[]> {
  return PostSchema.array().parse(await readJson(await fetch('/api/v2/posts', signal ? { signal } : {})));
}

export async function createPost(idToken: string, body: { caption: string; mediaUrl: string }): Promise<Post> {
  const res = await fetch('/api/v2/posts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(body),
  });
  return PostSchema.parse(await readJson(res));
}
