import type { TableRow } from '../domain/standings';

export interface LeagueTableProps {
  rows: readonly TableRow[];
  focusTeamId: string;
  relegationSlots: number;
  matchday: number;
  season: string;
}

export function LeagueTable({ rows, focusTeamId, relegationSlots, matchday, season }: LeagueTableProps) {
  const dropFrom = rows.length - relegationSlots + 1;
  return (
    <section className="card table-card" aria-labelledby="table-heading">
      <h2 id="table-heading">League table</h2>
      <section className="table-scroll" aria-label="League table, scrolls sideways on small screens" tabIndex={0}>
        <table>
          <caption>
            Standings after matchday {matchday}, {season}. The bottom {relegationSlots} are relegated.
          </caption>
          <thead>
            <tr>
              <th scope="col">
                <abbr title="Position">Pos</abbr>
              </th>
              <th scope="col">Team</th>
              <th scope="col">
                <abbr title="Played">P</abbr>
              </th>
              <th scope="col">
                <abbr title="Won">W</abbr>
              </th>
              <th scope="col">
                <abbr title="Drawn">D</abbr>
              </th>
              <th scope="col">
                <abbr title="Lost">L</abbr>
              </th>
              <th scope="col">
                <abbr title="Goal difference">GD</abbr>
              </th>
              <th scope="col">
                <abbr title="Points">Pts</abbr>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const focus = row.team.id === focusTeamId;
              const dropped = row.position >= dropFrom;
              return (
                <tr key={row.team.id} className={[focus ? 'focus' : '', dropped ? 'drop' : ''].join(' ').trim() || undefined} aria-current={focus ? 'true' : undefined}>
                  <td>{row.position}</td>
                  <th scope="row">
                    {row.team.name}
                    {dropped ? <span className="visually-hidden"> (relegation zone)</span> : null}
                  </th>
                  <td>{row.played}</td>
                  <td>{row.won}</td>
                  <td>{row.drawn}</td>
                  <td>{row.lost}</td>
                  <td>{row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}</td>
                  <td>{row.points}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </section>
  );
}
