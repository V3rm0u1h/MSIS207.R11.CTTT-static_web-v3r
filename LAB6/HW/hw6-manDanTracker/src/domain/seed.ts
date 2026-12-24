import demo from './demoLeague.json';
import { MatchValidationError, parseMatch, type Match } from './league';

export interface League {
  name: string;
  trackedTeam: string;
  teams: string[];
  matches: Match[];
}

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.trim() !== '');

/** Typeguarded loader: the seed file is treated as untrusted input like any form submission (Project rule 2). */
export function loadLeague(doc: unknown): League {
  if (typeof doc !== 'object' || doc === null) throw new MatchValidationError('league', 'League data must be an object');
  const { league, trackedTeam, teams, matches } = doc as Record<string, unknown>;
  if (typeof league !== 'string' || league.trim() === '') throw new MatchValidationError('league', 'League needs a name');
  if (!isStringArray(teams) || teams.length < 2 || new Set(teams).size !== teams.length) throw new MatchValidationError('teams', 'Teams must be 2+ unique names');
  if (typeof trackedTeam !== 'string' || !teams.includes(trackedTeam)) throw new MatchValidationError('trackedTeam', 'The tracked team must be one of the teams');
  if (!Array.isArray(matches)) throw new MatchValidationError('matches', 'Matches must be a list');
  const parsed = matches.map((m) => parseMatch(m, teams));
  const ids = new Set<string>();
  for (const m of parsed) {
    if (ids.has(m.id)) throw new MatchValidationError('id', `Duplicate match id: ${m.id}`);
    ids.add(m.id);
  }
  return { name: league, trackedTeam, teams: [...teams], matches: parsed };
}

export const DEMO_LEAGUE: League = loadLeague(demo);
