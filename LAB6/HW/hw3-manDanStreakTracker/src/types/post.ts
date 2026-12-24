import { z } from 'zod';

// Strict Zod v4 Post Schema Contract (Sprint 1). Every post that reaches React
// state, whether from the REST snapshot or a Pusher delta, passes through it.
// z.url() / z.iso.datetime() are the Zod v4 forms of the slide's deprecated
// z.string().url() / z.string().datetime() (same validation).
export const PostSchema = z.object({
  _id: z.string(),
  authorUid: z.string(),
  username: z.string(),
  caption: z.string(),
  mediaUrl: z.url(),
  createdAt: z.iso.datetime(),
});
export type Post = z.infer<typeof PostSchema>;
