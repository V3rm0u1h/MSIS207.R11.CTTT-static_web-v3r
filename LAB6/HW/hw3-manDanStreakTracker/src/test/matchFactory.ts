import type { Match } from '../types/match';

let seq = 0;
/** A finished match by default; override anything. Kickoffs default to one per day. */
export function match(over: Partial<Match> & Pick<Match, 'homeId' | 'awayId'>): Match {
  seq += 1;
  return {
    _id: `m${seq}`,
    matchday: seq,
    kickoff: new Date(Date.UTC(2026, 7, 1) + seq * 86_400_000).toISOString(),
    status: 'finished',
    homeGoals: 0,
    awayGoals: 0,
    rev: 1,
    ...over,
  };
}

/** Man Dan result vs `opp`, home by default: 'L' = 0-1, 'D' = 1-1, 'W' = 2-0. */
export function md(outcome: 'W' | 'D' | 'L', over: Partial<Match> = {}): Match {
  const [own, other] = outcome === 'W' ? [2, 0] : outcome === 'D' ? [1, 1] : [0, 1];
  return match({ homeId: 'man-dan', awayId: 'opp', homeGoals: own, awayGoals: other, ...over });
}
