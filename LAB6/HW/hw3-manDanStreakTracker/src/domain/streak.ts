import type { Match } from '../types/match';

export type Outcome = 'W' | 'D' | 'L';

/**
 * Keeps one copy of each match: the highest `rev` wins, so a duplicate or
 * late Pusher delta never replaces a newer (e.g. corrected) result.
 */
export function mergeMatch(matches: readonly Match[], incoming: Match): Match[] {
  const index = matches.findIndex((m) => m._id === incoming._id);
  if (index === -1) return [...matches, incoming];
  const current = matches[index];
  if (current === undefined || incoming.rev <= current.rev) return matches as Match[];
  return matches.map((m, i) => (i === index ? incoming : m));
}

/** De-duplicates a batch by `_id` (highest `rev` wins). */
export function dedupeMatches(matches: readonly Match[]): Match[] {
  return matches.reduce<Match[]>((acc, m) => mergeMatch(acc, m), []);
}

const byKickoff = (a: Match, b: Match) => Date.parse(a.kickoff) - Date.parse(b.kickoff) || (a._id < b._id ? -1 : a._id > b._id ? 1 : 0);

/**
 * The team's finished results in the order they were played. Kickoffs are
 * compared as instants (offsets respected), not as strings, and
 * scheduled/live/postponed/abandoned games do not count.
 */
export function teamOutcomes(matches: readonly Match[], teamId: string): Outcome[] {
  return dedupeMatches(matches)
    .filter((m) => m.status === 'finished' && (m.homeId === teamId || m.awayId === teamId))
    .sort(byKickoff)
    .map((m) => {
      const own = m.homeId === teamId ? m.homeGoals : m.awayGoals;
      const other = m.homeId === teamId ? m.awayGoals : m.homeGoals;
      if (own === null || other === null) throw new TypeError(`finished match ${m._id} has no score`);
      return own > other ? 'W' : own < other ? 'L' : 'D';
    });
}

/** Consecutive defeats ending with the most recent finished match; a draw or win resets it. */
export function currentLosingStreak(matches: readonly Match[], teamId: string): number {
  const outcomes = teamOutcomes(matches, teamId);
  let streak = 0;
  for (let i = outcomes.length - 1; i >= 0 && outcomes[i] === 'L'; i -= 1) streak += 1;
  return streak;
}

export function longestLosingStreak(matches: readonly Match[], teamId: string): number {
  let longest = 0;
  let run = 0;
  for (const outcome of teamOutcomes(matches, teamId)) {
    run = outcome === 'L' ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}

/** The last `n` outcomes, oldest first (for the form guide). */
export function recentForm(matches: readonly Match[], teamId: string, n = 5): Outcome[] {
  return teamOutcomes(matches, teamId).slice(-n);
}
