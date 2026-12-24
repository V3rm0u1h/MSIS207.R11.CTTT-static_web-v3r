import type { League, Match, Team } from '../types/match';

/**
 * FICTIONAL demo season. Man Dan FC and every opponent are invented, and so
 * is every score; nothing here describes a real club or a real result. The
 * generator is deterministic (seeded PRNG), so tests, the seed script and the
 * static build all show the same table.
 */
export const FOCUS_TEAM_ID = 'man-dan';
export const RELEGATION_SLOTS = 3;
export const SEASON_LABEL = '2026/27 (fictional demo season)';
export const PLAYED_MATCHDAYS = 24;

const TEAMS: ReadonlyArray<readonly [id: string, name: string, short: string, strength: number]> = [
  ['man-dan', 'Man Dan FC', 'MDN', 0.62],
  ['riverside-rovers', 'Riverside Rovers', 'RIV', 1.55],
  ['northgate-athletic', 'Northgate Athletic', 'NGA', 1.5],
  ['harbour-city', 'Harbour City', 'HBC', 1.45],
  ['kestrel-town', 'Kestrel Town', 'KES', 1.35],
  ['oakfield-united', 'Oakfield United', 'OAK', 1.3],
  ['ironbridge-wanderers', 'Ironbridge Wanderers', 'IRW', 1.25],
  ['saltmarsh-albion', 'Saltmarsh Albion', 'SAL', 1.2],
  ['copperleaf', 'Copperleaf FC', 'CPL', 1.15],
  ['westmoor-rangers', 'Westmoor Rangers', 'WMR', 1.1],
  ['fernhill-forest', 'Fernhill Forest', 'FRN', 1.05],
  ['bramblegate', 'Bramblegate', 'BRG', 1.0],
  ['lowfield-county', 'Lowfield County', 'LWC', 0.98],
  ['thornbury-town', 'Thornbury Town', 'THB', 0.95],
  ['ashcombe-city', 'Ashcombe City', 'ASH', 0.92],
  ['millbrook-athletic', 'Millbrook Athletic', 'MLB', 0.9],
  ['redcliff-rovers', 'Redcliff Rovers', 'RDC', 0.86],
  ['stonehaven-united', 'Stonehaven United', 'STN', 0.82],
  ['greywater', 'Greywater FC', 'GRW', 0.78],
  ['pinecrest-borough', 'Pinecrest Borough', 'PIN', 0.45],
];

export const SEASON_TEAMS: readonly Team[] = TEAMS.map(([id, name, short]) => ({ id, name, short }));

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Knuth's Poisson sampler: goals for an expected value `lambda`. */
function poisson(random: () => number, lambda: number): number {
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k += 1;
    p *= random();
  } while (p > limit && k < 10);
  return k - 1;
}

/** Double round robin by the circle method: every pair meets home and away. */
function roundRobin(ids: readonly string[]): Array<Array<[string, string]>> {
  const rotating = [...ids];
  const rounds: Array<Array<[string, string]>> = [];
  const n = rotating.length;
  for (let round = 0; round < n - 1; round += 1) {
    const pairs: Array<[string, string]> = [];
    for (let i = 0; i < n / 2; i += 1) {
      const a = rotating[i];
      const b = rotating[n - 1 - i];
      if (a === undefined || b === undefined) throw new TypeError('round robin needs an even team count');
      pairs.push(round % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    const last = rotating.pop();
    if (last !== undefined) rotating.splice(1, 0, last);
  }
  return [...rounds, ...rounds.map((r) => r.map(([h, a]): [string, string] => [a, h]))];
}

const SEASON_START = Date.UTC(2026, 7, 15, 14, 0, 0); // Sat 15 Aug 2026, 14:00 UTC
const WEEK = 7 * 24 * 60 * 60 * 1000;
/** Man Dan's last six played games are defeats: the streak the dashboard tracks. */
const FORCED_LOSSES_FROM = PLAYED_MATCHDAYS - 5;

export function buildSeason(seed = 2026): League {
  const random = mulberry32(seed);
  const strength = new Map(TEAMS.map(([id, , , s]) => [id, s]));
  const matches: Match[] = [];
  roundRobin(TEAMS.map(([id]) => id)).forEach((pairs, round) => {
    const matchday = round + 1;
    pairs.forEach(([homeId, awayId], slot) => {
      const kickoff = new Date(SEASON_START + round * WEEK + (slot % 3) * 2.5 * 60 * 60 * 1000).toISOString();
      const base = { _id: `md${String(matchday).padStart(2, '0')}-${homeId}-${awayId}`, matchday, kickoff, homeId, awayId, rev: 0 };
      if (matchday > PLAYED_MATCHDAYS) {
        matches.push({ ...base, status: 'scheduled', homeGoals: null, awayGoals: null });
        return;
      }
      let homeGoals = poisson(random, 1.1 * (strength.get(homeId) ?? 1) + 0.25);
      let awayGoals = poisson(random, 1.1 * (strength.get(awayId) ?? 1));
      const manDanHome = homeId === FOCUS_TEAM_ID;
      if ((manDanHome || awayId === FOCUS_TEAM_ID) && matchday >= FORCED_LOSSES_FROM) {
        const own = manDanHome ? homeGoals : awayGoals;
        const other = Math.max(manDanHome ? awayGoals : homeGoals, own + 1);
        [homeGoals, awayGoals] = manDanHome ? [own, other] : [other, own];
      }
      matches.push({ ...base, status: 'finished', homeGoals, awayGoals, rev: 1 });
    });
  });
  return { season: SEASON_LABEL, focusTeamId: FOCUS_TEAM_ID, relegationSlots: RELEGATION_SLOTS, teams: [...SEASON_TEAMS], matches };
}
