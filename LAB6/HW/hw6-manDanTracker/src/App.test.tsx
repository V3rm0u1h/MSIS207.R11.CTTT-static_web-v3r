import * as Sentry from '@sentry/react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { ErrorFallback } from './components/ErrorFallback';

async function addResult(user: ReturnType<typeof userEvent.setup>, opts: { ours?: number | string; theirs?: number | string; status?: 'Played' | 'Postponed'; venue?: 'Home' | 'Away'; date?: string } = {}) {
  if (opts.venue) await user.click(screen.getByRole('radio', { name: opts.venue }));
  await user.click(screen.getByRole('radio', { name: opts.status ?? 'Played' }));
  if (opts.date !== undefined) {
    const date = screen.getByLabelText('Match date');
    await user.clear(date);
    if (opts.date !== '') await user.type(date, opts.date);
  }
  if ((opts.status ?? 'Played') === 'Played') {
    const ours = screen.getByLabelText('Man Dan FC goals');
    const theirs = screen.getByLabelText('Opponent goals');
    await user.clear(ours);
    if (String(opts.ours ?? 0) !== '') await user.type(ours, String(opts.ours ?? 0));
    await user.clear(theirs);
    if (String(opts.theirs ?? 1) !== '') await user.type(theirs, String(opts.theirs ?? 1));
  }
  await user.click(screen.getByRole('button', { name: 'Add result' }));
}

const streak = () => screen.getByTestId('current-streak').textContent;
const place = () => screen.getByTestId('table-place').getAttribute('data-place');

describe('tracker UI', () => {
  it('starts from the fictional demo data: 3-match streak, 2nd from bottom, labelled as fictional', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'Man Dan FC Losing-Streak Tracker' })).toBeInTheDocument();
    expect(screen.getByText(/Fictional demo data/)).toBeInTheDocument();
    expect(streak()).toBe('3');
    expect(place()).toBe('second-from-bottom');
    expect(screen.getByRole('status')).toHaveTextContent('Man Dan FC has lost 3 matches in a row. 2nd from bottom (9th of 10), 2 points above the bottom club.');
    expect(screen.getByTestId('longest-streak')).toHaveTextContent('5 matches');
  });

  it('streak edges: loss extends, postponed keeps, draw resets, then a single loss reads "1 match"', async () => {
    const user = userEvent.setup();
    render(<App />);
    await addResult(user, { ours: 0, theirs: 2 });
    expect(streak()).toBe('4');
    await addResult(user, { status: 'Postponed' });
    expect(streak()).toBe('4');
    await addResult(user, { ours: 1, theirs: 1 });
    expect(streak()).toBe('0');
    expect(screen.getByRole('status')).toHaveTextContent('Man Dan FC is not on a losing streak.');
    await addResult(user, { ours: 0, theirs: 1, venue: 'Away' });
    expect(streak()).toBe('1');
    expect(screen.getByRole('status')).toHaveTextContent('has lost 1 match in a row.');
    expect(screen.getByTestId('longest-streak')).toHaveTextContent('5 matches');
  });

  it('an older win entered late does not reset the current streak', async () => {
    const user = userEvent.setup();
    render(<App />);
    await addResult(user, { ours: 3, theirs: 0, date: '2026-07-01' });
    expect(streak()).toBe('3');
  });

  it('level on points is not enough (goal difference); a third win lifts Man Dan FC out of the bottom two', async () => {
    const user = userEvent.setup();
    render(<App />);
    await addResult(user, { ours: 2, theirs: 0 });
    await addResult(user, { ours: 4, theirs: 0 });
    expect(screen.getByTestId('table-place')).toHaveTextContent('2nd from bottom (9th of 10, 9 pts)'); // level with Saltmarsh Albion, worse GD
    await addResult(user, { ours: 1, theirs: 0 });
    expect(place()).toBe('above');
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows.at(-2)).toHaveTextContent(/2nd from bottom/);
    expect(rows.at(-2)).not.toHaveAttribute('aria-current');
    expect(within(screen.getByRole('table')).getByRole('row', { current: true })).toHaveTextContent('Man Dan FC');
  });

  it('invalid input is refused with a linked, focused error; nothing is added', async () => {
    const user = userEvent.setup();
    render(<App />);
    await addResult(user, { ours: '', theirs: 1 });
    const goals = screen.getByLabelText('Man Dan FC goals');
    expect(goals).toHaveAttribute('aria-invalid', 'true');
    expect(goals).toHaveAccessibleDescription('Home goals must be a whole number from 0 to 30');
    expect(goals).toHaveFocus();
    expect(streak()).toBe('3');
    await addResult(user, { date: '' });
    expect(screen.getByLabelText('Match date')).toHaveAccessibleDescription(/real calendar date/);
  });

  it('reset restores the demo data', async () => {
    const user = userEvent.setup();
    render(<App />);
    await addResult(user, { ours: 0, theirs: 5 });
    expect(streak()).toBe('4');
    await user.click(screen.getByRole('button', { name: 'Reset to demo data' }));
    expect(streak()).toBe('3');
  });

  it('Project rule 1 + 3: the rendered app has no <div> and nothing is injected as HTML', () => {
    const { container } = render(<App monitoring />);
    expect(container.querySelectorAll('div')).toHaveLength(0);
    expect(screen.getByText('on (Sentry)')).toBeInTheDocument();
  });
});

describe('Sentry error boundary', () => {
  afterEach(async () => {
    await Sentry.close();
  });

  it('a render crash shows the fallback and is reported to Sentry', async () => {
    const sent: string[] = [];
    Sentry.init({
      dsn: 'https://publickey@o0.ingest.example.invalid/1',
      integrations: [],
      transport: () => ({ send: async (e: unknown) => { sent.push(JSON.stringify(e)); return { statusCode: 200 }; }, flush: async () => true }),
    });
    function Boom(): never {
      throw new Error('standings exploded');
    }
    const quiet = console.error;
    console.error = () => undefined; // React logs the caught error; keep test output clean
    try {
      render(
        <Sentry.ErrorBoundary fallback={({ resetError }) => <ErrorFallback onRetry={resetError} />}>
          <Boom />
        </Sentry.ErrorBoundary>,
      );
    } finally {
      console.error = quiet;
    }
    expect(screen.getByRole('alert')).toHaveTextContent('It has been reported.');
    await Sentry.flush(2000);
    expect(sent.join('\n')).toContain('standings exploded');
  });
});
