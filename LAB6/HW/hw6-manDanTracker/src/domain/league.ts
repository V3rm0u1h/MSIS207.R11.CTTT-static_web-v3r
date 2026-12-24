/**
 * League domain: results, losing streaks and standings.
 * Pure functions only; every match entering the system passes `parseMatch` (Project rule 2).
 */

export type Outcome = 'W' | 'D' | 'L';
export type MatchStatus = 'played' | 'postponed';

export interface Match {
  id: string;
  matchday: number;
  /** ISO calendar date, YYYY-MM-DD. */
  date: string;
  home: string;
  away: string;
  status: MatchStatus;
  /** Goals are null exactly when the match was not played. */
  homeGoals: number | null;
  awayGoals: number | null;
}

export interface StandingRow {
  position: number;
  team: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
}

export class MatchValidationError extends Error {
  constructor(readonly field: string, message: string) {
    super(message);
    this.name = 'MatchValidationError';
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isGoalCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 30;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Typeguard + normaliser for untrusted match data (seed file, form input). Throws MatchValidationError. */
export function parseMatch(input: unknown, teams: readonly string[]): Match {
  if (!isRecord(input)) throw new MatchValidationError('match', 'A match must be an object');
  const { id, matchday, date, home, away, status, homeGoals, awayGoals } = input;
  if (typeof id !== 'string' || id.trim() === '') throw new MatchValidationError('id', 'A match needs an id');
  if (typeof matchday !== 'number' || !Number.isInteger(matchday) || matchday < 1 || matchday > 60) throw new MatchValidationError('matchday', 'Matchday must be a whole number from 1 to 60');
  if (!isIsoDate(date)) throw new MatchValidationError('date', 'Date must be a real calendar date (YYYY-MM-DD)');
  if (typeof home !== 'string' || !teams.includes(home)) throw new MatchValidationError('home', `Unknown home team: ${String(home)}`);
  if (typeof away !== 'string' || !teams.includes(away)) throw new MatchValidationError('away', `Unknown away team: ${String(away)}`);
  if (home === away) throw new MatchValidationError('away', 'A team cannot play itself');
  if (status !== 'played' && status !== 'postponed') throw new MatchValidationError('status', 'Status must be "played" or "postponed"');
  if (status === 'played') {
    if (!isGoalCount(homeGoals)) throw new MatchValidationError('homeGoals', 'Home goals must be a whole number from 0 to 30');
    if (!isGoalCount(awayGoals)) throw new MatchValidationError('awayGoals', 'Away goals must be a whole number from 0 to 30');
    return { id, matchday, date, home, away, status, homeGoals, awayGoals };
  }
  if (homeGoals !== null && homeGoals !== undefined) throw new MatchValidationError('homeGoals', 'A postponed match has no score');
  if (awayGoals !== null && awayGoals !== undefined) throw new MatchValidationError('awayGoals', 'A postponed match has no score');
  return { id, matchday, date, home, away, status, homeGoals: null, awayGoals: null };
}

/** The team's result in a match, or null if it did not take part or the match was not played. */
export function outcomeFor(match: Match, team: string): Outcome | null {
  if (match.status !== 'played' || match.homeGoals === null || match.awayGoals === null) return null;
  if (match.home !== team && match.away !== team) return null;
  const [mine, theirs] = match.home === team ? [match.homeGoals, match.awayGoals] : [match.awayGoals, match.homeGoals];
  if (mine > theirs) return 'W';
  if (mine < theirs) return 'L';
  return 'D';
}

/** Chronological order: date, then matchday, then id. Entry order never matters. */
export function compareChronologically(a: Match, b: Match): number {
  return a.date.localeCompare(b.date) || a.matchday - b.matchday || a.id.localeCompare(b.id);
}

/** The team's played results, oldest first. Postponed matches are skipped, so they neither extend nor break a streak. */
export function resultsFor(matches: readonly Match[], team: string): Array<{ match: Match; outcome: Outcome }> {
  return [...matches]
    .sort(compareChronologically)
    .flatMap((match) => {
      const outcome = outcomeFor(match, team);
      return outcome === null ? [] : [{ match, outcome }];
    });
}

/** Consecutive losses counted back from the most recent played match. A draw or a win ends it. */
export function currentLosingStreak(matches: readonly Match[], team: string): number {
  const results = resultsFor(matches, team);
  let streak = 0;
  for (let i = results.length - 1; i >= 0 && results[i]?.outcome === 'L'; i -= 1) streak += 1;
  return streak;
}

export function longestLosingStreak(matches: readonly Match[], team: string): number {
  let longest = 0;
  let run = 0;
  for (const { outcome } of resultsFor(matches, team)) {
    run = outcome === 'L' ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}

/** Last `n` results, oldest first (the usual "form guide" reading order). */
export function formGuide(matches: readonly Match[], team: string, n = 5): Outcome[] {
  return resultsFor(matches, team)
    .slice(-n)
    .map((r) => r.outcome);
}

/** Points 3/1/0; ties broken by goal difference, goals scored, then team name (deterministic). */
export function computeStandings(matches: readonly Match[], teams: readonly string[]): StandingRow[] {
  const rows = new Map<string, Omit<StandingRow, 'position'>>(
    teams.map((team) => [team, { team, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, goalDifference: 0, points: 0 }]),
  );
  for (const match of matches) {
    if (match.status !== 'played' || match.homeGoals === null || match.awayGoals === null) continue;
    for (const [team, scored, conceded] of [
      [match.home, match.homeGoals, match.awayGoals],
      [match.away, match.awayGoals, match.homeGoals],
    ] as const) {
      const row = rows.get(team);
      if (!row) continue;
      row.played += 1;
      row.goalsFor += scored;
      row.goalsAgainst += conceded;
      if (scored > conceded) row.won += 1;
      else if (scored === conceded) row.drawn += 1;
      else row.lost += 1;
    }
  }
  return [...rows.values()]
    .map((r) => ({ ...r, goalDifference: r.goalsFor - r.goalsAgainst, points: r.won * 3 + r.drawn }))
    .sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor || a.team.localeCompare(b.team))
    .map((r, i) => ({ ...r, position: i + 1 }));
}

export type TablePlace = 'bottom' | 'second-from-bottom' | 'above';

export interface TrackerSummary {
  team: string;
  currentStreak: number;
  longestStreak: number;
  form: Outcome[];
  position: number;
  teamCount: number;
  place: TablePlace;
  isSecondFromBottom: boolean;
  points: number;
  /** Points above the bottom club (0 when level or bottom). */
  pointsAboveBottom: number;
  /** Points needed to draw level with the club directly above (0 when top). */
  pointsToClimb: number;
}

export function summarise(matches: readonly Match[], teams: readonly string[], team: string): TrackerSummary {
  const table = computeStandings(matches, teams);
  const row = table.find((r) => r.team === team);
  if (!row) throw new MatchValidationError('team', `Unknown team: ${team}`);
  const bottom = table.at(-1);
  const above = table[row.position - 2];
  const place: TablePlace = row.position === table.length ? 'bottom' : row.position === table.length - 1 && table.length >= 2 ? 'second-from-bottom' : 'above';
  return {
    team,
    currentStreak: currentLosingStreak(matches, team),
    longestStreak: longestLosingStreak(matches, team),
    form: formGuide(matches, team),
    position: row.position,
    teamCount: table.length,
    place,
    isSecondFromBottom: place === 'second-from-bottom',
    points: row.points,
    pointsAboveBottom: bottom && place !== 'bottom' ? Math.max(0, row.points - bottom.points) : 0,
    pointsToClimb: above ? Math.max(0, above.points - row.points) : 0,
  };
}

export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
}
