import type { StandingRow } from '../domain/league';

export function StandingsTable({ rows, trackedTeam }: { rows: readonly StandingRow[]; trackedTeam: string }) {
  const secondFromBottom = rows.length >= 2 ? rows.length - 1 : -1;
  return (
    <section className="panel" aria-labelledby="table-heading">
      <h2 id="table-heading">Standings</h2>
      {/* A scrollable region must be keyboard-focusable (WCAG 2.1.1, axe scrollable-region-focusable). */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <section className="table-scroll" aria-label="Standings table, scrolls sideways on small screens" tabIndex={0}>
        <table>
          <caption>
            League table after {rows.reduce((n, r) => Math.max(n, r.played), 0)} matchdays. The bottom two places are marked.
          </caption>
          <thead>
            <tr>
              <th scope="col">
                <abbr title="Position">Pos</abbr>
              </th>
              <th scope="col">Club</th>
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
            {rows.map((r) => {
              const tracked = r.team === trackedTeam;
              const zone = r.position === rows.length ? 'bottom' : r.position === secondFromBottom ? 'second-from-bottom' : undefined;
              return (
                <tr key={r.team} className={[tracked ? 'tracked' : '', zone ?? ''].join(' ').trim() || undefined} aria-current={tracked ? 'true' : undefined} data-team={r.team}>
                  <td>{r.position}</td>
                  <th scope="row">
                    {r.team}
                    {tracked && <span className="visually-hidden"> (tracked club)</span>}
                    {zone === 'second-from-bottom' && <span className="zone"> 2nd from bottom</span>}
                    {zone === 'bottom' && <span className="zone"> bottom</span>}
                  </th>
                  <td>{r.played}</td>
                  <td>{r.won}</td>
                  <td>{r.drawn}</td>
                  <td>{r.lost}</td>
                  <td>{r.goalDifference > 0 ? `+${r.goalDifference}` : r.goalDifference}</td>
                  <td>{r.points}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </section>
  );
}
