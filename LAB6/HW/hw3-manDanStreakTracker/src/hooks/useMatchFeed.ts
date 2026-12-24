import { useEffect, useMemo, useState } from 'react';
import { dedupeMatches, mergeMatch } from '../domain/streak';
import { acquirePusher } from '../lib/realtime';
import { MatchSchema, type Match } from '../types/match';

/**
 * Live results: Pusher `result` deltas on the `matches` channel, parsed with
 * Zod and merged by `rev`, so a duplicate or out-of-order delta can never roll
 * a result back. The streak and table are derived from this list on render.
 */
export function useMatchFeed(initialMatches: Match[]) {
  // Only live deltas live in state; the result list is derived (highest rev wins).
  const [live, setLive] = useState<Match[]>([]);

  useEffect(() => {
    const lease = acquirePusher();
    if (!lease) return undefined;
    const channel = lease.pusher.subscribe('matches');
    channel.bind('result', (raw: unknown) => {
      const parsed = MatchSchema.safeParse(raw);
      if (parsed.success) setLive((prev) => mergeMatch(prev, parsed.data));
    });
    return () => {
      channel.unbind_all();
      lease.pusher.unsubscribe('matches');
      lease.release();
    };
  }, []);

  return useMemo(() => dedupeMatches([...initialMatches, ...live]), [initialMatches, live]);
}
