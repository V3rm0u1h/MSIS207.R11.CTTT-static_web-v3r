import type { RelegationSnapshot } from '../domain/standings';

export interface RelegationPanelProps {
  snapshot: RelegationSnapshot;
}

const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

function movementText(movement: number, matchday: number): string {
  if (movement === 0) return `No change since matchday ${matchday - 1}`;
  const places = Math.abs(movement) === 1 ? 'place' : 'places';
  return movement > 0 ? `Up ${movement} ${places} since matchday ${matchday - 1}` : `Down ${-movement} ${places} since matchday ${matchday - 1}`;
}

function gapText(points: number, rival: string): string {
  if (points === 0) return `Level on points with ${rival}`;
  return `${Math.abs(points)} ${Math.abs(points) === 1 ? 'point' : 'points'} ${points > 0 ? 'above' : 'below'} ${rival}`;
}

export function RelegationPanel({ snapshot }: RelegationPanelProps) {
  const { focus, table, movement, latestMatchday, secondFromBottom, pointsVsSecondFromBottom, safetyLine, pointsFromSafety, inRelegationZone } = snapshot;
  const isSecondFromBottom = secondFromBottom.team.id === focus.team.id;
  return (
    <section className="card relegation" aria-labelledby="relegation-heading">
      <h2 id="relegation-heading">Relegation watch</h2>
      <dl className="stats">
        <dt>Position</dt>
        <dd>
          {ordinal(focus.position)} of {table.length}
          {isSecondFromBottom ? <strong className="badge">2nd from bottom</strong> : null}
        </dd>
        <dt>Movement</dt>
        <dd className={movement < 0 ? 'down' : movement > 0 ? 'up' : undefined}>
          <span aria-hidden="true">{movement < 0 ? '▼ ' : movement > 0 ? '▲ ' : '● '}</span>
          {latestMatchday > 1 ? movementText(movement, latestMatchday) : 'First matchday'}
        </dd>
        <dt>Second from bottom</dt>
        <dd>{isSecondFromBottom ? `${focus.team.name} (${secondFromBottom.points} pts)` : gapText(pointsVsSecondFromBottom, secondFromBottom.team.name)}</dd>
        <dt>Safety</dt>
        <dd>
          {inRelegationZone
            ? `${pointsFromSafety} ${pointsFromSafety === 1 ? 'point' : 'points'} from safety (${safetyLine.team.name}, ${ordinal(safetyLine.position)})`
            : 'Outside the relegation zone'}
        </dd>
      </dl>
    </section>
  );
}
