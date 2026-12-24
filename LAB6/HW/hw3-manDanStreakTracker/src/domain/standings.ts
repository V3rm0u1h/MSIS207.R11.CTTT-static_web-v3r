import type { Match, Team } from '../types/match';
import { dedupeMatches } from './streak';

export interface TableRow {
  position: number;
  team: Team;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
}

/**
 * League table from finished matches: 3 points a win, 1 a draw. Ties are
 * broken by goal difference, then goals scored, then team name, so the order
 * is always total and deterministic.
 */
export function computeTable(teams: readonly Team[], matches: readonly Match[], beforeMatchday = Infinity): TableRow[] {
  const rows = new Map(
    teams.map((team) => [team.id, { team, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0 }]),
  );
  for (const m of dedupeMatches(matches)) {
    if (m.status !== 'finished' || m.matchday >= beforeMatchday || m.homeGoals === null || m.awayGoals === null) continue;
    const home = rows.get(m.homeId);
    const away = rows.get(m.awayId);
    if (!home || !away) throw new TypeError(`match ${m._id} names a team that is not in the league`);
    for (const [row, own, other] of [
      [home, m.homeGoals, m.awayGoals],
      [away, m.awayGoals, m.homeGoals],
    ] as const) {
      row.played += 1;
      row.goalsFor += own;
      row.goalsAgainst += other;
      if (own > other) row.won += 1;
      else if (own === other) row.drawn += 1;
      else row.lost += 1;
    }
  }
  return [...rows.values()]
    .map((r) => ({ ...r, goalDifference: r.goalsFor - r.goalsAgainst, points: r.won * 3 + r.drawn }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.goalDifference - a.goalDifference ||
        b.goalsFor - a.goalsFor ||
        a.team.name.localeCompare(b.team.name, 'en'),
    )
    .map((r, i) => ({ position: i + 1, ...r }));
}

export interface RelegationSnapshot {
  table: TableRow[];
  focus: TableRow;
  /** Positions gained since the previous completed matchday (negative = dropped). */
  movement: number;
  latestMatchday: number;
  /** The row second from the bottom of the table. */
  secondFromBottom: TableRow;
  /** focus points minus the second-from-bottom team's points. */
  pointsVsSecondFromBottom: number;
  /** The lowest position that is safe from relegation. */
  safetyLine: TableRow;
  /** Points the focus team needs to draw level with the safety line (0 when safe). */
  pointsFromSafety: number;
  inRelegationZone: boolean;
}

export function relegationSnapshot(
  teams: readonly Team[],
  matches: readonly Match[],
  focusTeamId: string,
  relegationSlots: number,
): RelegationSnapshot {
  if (teams.length < relegationSlots + 2) throw new TypeError('league is too small for the relegation slots');
  const table = computeTable(teams, matches);
  const focus = table.find((r) => r.team.id === focusTeamId);
  if (!focus) throw new TypeError(`focus team ${focusTeamId} is not in the league`);

  const latestMatchday = Math.max(0, ...dedupeMatches(matches).filter((m) => m.status === 'finished').map((m) => m.matchday));
  const previous = latestMatchday > 1 ? computeTable(teams, matches, latestMatchday) : table;
  const before = previous.find((r) => r.team.id === focusTeamId) ?? focus;

  const secondFromBottom = table[table.length - 2];
  const safetyLine = table[table.length - relegationSlots - 1];
  if (!secondFromBottom || !safetyLine) throw new TypeError('table is too short');
  const inRelegationZone = focus.position > table.length - relegationSlots;
  return {
    table,
    focus,
    movement: before.position - focus.position,
    latestMatchday,
    secondFromBottom,
    pointsVsSecondFromBottom: focus.points - secondFromBottom.points,
    safetyLine,
    pointsFromSafety: inRelegationZone ? safetyLine.points - focus.points : 0,
    inRelegationZone,
  };
}
