import { useId, useRef, useState, type SubmitEvent } from 'react';
import { compareChronologically, MatchValidationError, parseMatch, type Match } from '../domain/league';
import type { League } from '../domain/seed';

type Field = 'opponent' | 'date' | 'teamGoals' | 'opponentGoals';
type Errors = Partial<Record<Field, string>>;

const nextDay = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);

/** Form values are strings; '' means "left empty". Typed conversion happens here, validation in parseMatch. */
const toGoals = (raw: string): number | null => (raw.trim() === '' ? null : Number(raw));

export function ResultForm({ league, matches, onAdd, onReset }: { league: League; matches: readonly Match[]; onAdd: (m: Match) => void; onReset: () => void }) {
  const uid = useId();
  const opponents = league.teams.filter((t) => t !== league.trackedTeam);
  const latest = [...matches].sort(compareChronologically).at(-1);
  const [opponent, setOpponent] = useState(opponents[0] ?? '');
  const [venue, setVenue] = useState<'home' | 'away'>('home');
  const [date, setDate] = useState(latest ? nextDay(latest.date) : '2026-08-15');
  const [status, setStatus] = useState<'played' | 'postponed'>('played');
  const [teamGoals, setTeamGoals] = useState('0');
  const [opponentGoals, setOpponentGoals] = useState('1');
  const [errors, setErrors] = useState<Errors>({});
  const opponentRef = useRef<HTMLSelectElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const teamGoalsRef = useRef<HTMLInputElement>(null);
  const opponentGoalsRef = useRef<HTMLInputElement>(null);
  const counter = useRef(0);

  const fieldFor = (e: MatchValidationError): Field => {
    if (e.field === 'date') return 'date';
    if (e.field === 'homeGoals') return venue === 'home' ? 'teamGoals' : 'opponentGoals';
    if (e.field === 'awayGoals') return venue === 'home' ? 'opponentGoals' : 'teamGoals';
    return 'opponent';
  };

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const played = status === 'played';
    const ours = played ? toGoals(teamGoals) : null;
    const theirs = played ? toGoals(opponentGoals) : null;
    counter.current += 1;
    const raw = {
      id: `entry-${Date.now().toString(36)}-${counter.current}`,
      matchday: Math.min(60, matches.reduce((n, m) => Math.max(n, m.matchday), 0) + 1),
      date,
      home: venue === 'home' ? league.trackedTeam : opponent,
      away: venue === 'home' ? opponent : league.trackedTeam,
      status,
      homeGoals: venue === 'home' ? ours : theirs,
      awayGoals: venue === 'home' ? theirs : ours,
    };
    try {
      const match = parseMatch(raw, league.teams);
      setErrors({});
      onAdd(match);
      setDate(nextDay(match.date));
    } catch (error) {
      if (!(error instanceof MatchValidationError)) throw error;
      const field = fieldFor(error);
      setErrors({ [field]: error.message });
      const target = { opponent: opponentRef, date: dateRef, teamGoals: teamGoalsRef, opponentGoals: opponentGoalsRef }[field];
      target.current?.focus();
    }
  }

  const describe = (f: Field) => (errors[f] ? `${uid}-${f}-error` : undefined);
  const errorText = (f: Field) =>
    errors[f] ? (
      <p className="field-error" id={`${uid}-${f}-error`}>
        {errors[f]}
      </p>
    ) : null;

  return (
    <section className="panel" aria-labelledby={`${uid}-heading`}>
      <h2 id={`${uid}-heading`}>Record a Man Dan FC result</h2>
      <form onSubmit={submit} noValidate aria-describedby={`${uid}-hint`}>
        <p id={`${uid}-hint`} className="hint">
          The streak and the table update straight away. Results stay in this browser tab only.
        </p>
        <p className="field">
          <label htmlFor={`${uid}-opponent`}>Opponent</label>
          <select id={`${uid}-opponent`} ref={opponentRef} value={opponent} onChange={(e) => setOpponent(e.target.value)} aria-invalid={errors.opponent ? true : undefined} aria-describedby={describe('opponent')}>
            {opponents.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </p>
        {errorText('opponent')}
        <fieldset className="choice">
          <legend>Venue</legend>
          <label>
            <input type="radio" name={`${uid}-venue`} value="home" checked={venue === 'home'} onChange={() => setVenue('home')} /> Home
          </label>
          <label>
            <input type="radio" name={`${uid}-venue`} value="away" checked={venue === 'away'} onChange={() => setVenue('away')} /> Away
          </label>
        </fieldset>
        <p className="field">
          <label htmlFor={`${uid}-date`}>Match date</label>
          <input id={`${uid}-date`} ref={dateRef} type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-invalid={errors.date ? true : undefined} aria-describedby={describe('date')} />
        </p>
        {errorText('date')}
        <fieldset className="choice">
          <legend>Status</legend>
          <label>
            <input type="radio" name={`${uid}-status`} value="played" checked={status === 'played'} onChange={() => setStatus('played')} /> Played
          </label>
          <label>
            <input type="radio" name={`${uid}-status`} value="postponed" checked={status === 'postponed'} onChange={() => setStatus('postponed')} /> Postponed
          </label>
        </fieldset>
        <fieldset className="score" disabled={status === 'postponed'}>
          <legend>Score</legend>
          <p className="field">
            <label htmlFor={`${uid}-team-goals`}>{league.trackedTeam} goals</label>
            <input id={`${uid}-team-goals`} ref={teamGoalsRef} type="number" inputMode="numeric" min={0} max={30} step={1} value={teamGoals} onChange={(e) => setTeamGoals(e.target.value)} aria-invalid={errors.teamGoals ? true : undefined} aria-describedby={describe('teamGoals')} />
          </p>
          {errorText('teamGoals')}
          <p className="field">
            <label htmlFor={`${uid}-opponent-goals`}>Opponent goals</label>
            <input id={`${uid}-opponent-goals`} ref={opponentGoalsRef} type="number" inputMode="numeric" min={0} max={30} step={1} value={opponentGoals} onChange={(e) => setOpponentGoals(e.target.value)} aria-invalid={errors.opponentGoals ? true : undefined} aria-describedby={describe('opponentGoals')} />
          </p>
          {errorText('opponentGoals')}
        </fieldset>
        <p className="actions">
          <button type="submit">Add result</button>
          <button type="button" className="secondary" onClick={() => { setErrors({}); onReset(); }}>
            Reset to demo data
          </button>
        </p>
      </form>
    </section>
  );
}
