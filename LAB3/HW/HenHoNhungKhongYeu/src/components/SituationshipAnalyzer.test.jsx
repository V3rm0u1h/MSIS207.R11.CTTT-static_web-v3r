import { StrictMode } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App.jsx';
import {
  MY_WEIGHT,
  PHASES,
  RED_FLAG_MESSAGE,
  RIVAL_WEIGHT,
  STABLE_MESSAGE,
  checkMutualResponse,
  isAbortError,
  parseTries,
  SituationshipAnalyzer,
  availableActions,
  createSignal,
  transition,
} from './SituationshipAnalyzer.jsx';

const SOURCE = readFileSync(resolve(process.cwd(), 'src/components/SituationshipAnalyzer.jsx'), 'utf8');

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const CONFIRM = 'Mutual Response — confirm commitment';
const EXIT = 'Dừng Lại — Unbind & Free Memory';
/** Fast response check so real-timer tests stay quick. */
const Fast = (props) => <SituationshipAnalyzer responseCheckMs={0} {...props} />;

const phaseOutput = () => screen.getByLabelText('Current status');
const logItems = () => {
  const log = screen.getByRole('region', { name: 'Signal log' });
  return within(log).queryAllByRole('listitem');
};

describe('FSM model (pure)', () => {
  it('supports exactly the four canonical phases', () => {
    expect(PHASES).toEqual(['FRIENDS', 'DATING_NO_LOVE', 'OFFICIAL_LOVE', 'GHOSTED_EXIT']);
  });

  it.each([
    ['FRIENDS', 'START_DATING', 'DATING_NO_LOVE'],
    ['DATING_NO_LOVE', 'CONFIRM_COMMITMENT', 'OFFICIAL_LOVE'],
    ['DATING_NO_LOVE', 'END_INTERACTION', 'GHOSTED_EXIT'],
    ['OFFICIAL_LOVE', 'RETURN_TO_FRIENDS', 'FRIENDS'],
    ['GHOSTED_EXIT', 'RESET', 'FRIENDS'],
  ])('%s --%s--> %s', (from, action, to) => {
    expect(transition(from, action)).toBe(to);
  });

  it('returns null for unsupported transitions instead of changing phase', () => {
    expect(transition('FRIENDS', 'CONFIRM_COMMITMENT')).toBeNull();
    expect(transition('GHOSTED_EXIT', 'START_DATING')).toBeNull();
    expect(transition('OFFICIAL_LOVE', 'END_INTERACTION')).toBeNull();
  });

  it('rejects unknown phases and actions with TypeError (Rule 2)', () => {
    expect(() => transition('SITUATIONSHIP', 'RESET')).toThrow(TypeError);
    expect(() => transition('FRIENDS', 'GHOST')).toThrow(TypeError);
    expect(() => transition(undefined, undefined)).toThrow(TypeError);
    expect(() => availableActions(null)).toThrow(TypeError);
  });
});

describe('signal records', () => {
  it('creates frozen records with unique ids and the contract shape', () => {
    const a = createSignal({ type: 'START_DATING', actor: 'EM', steps: 100, multiplier: 0.1 });
    const b = createSignal({ type: 'START_DATING', actor: 'EM', steps: 100, multiplier: 0.1 });
    expect(Object.keys(a)).toEqual(['id', 'type', 'actor', 'steps', 'multiplier']);
    expect(a.id).not.toBe(b.id);
    expect(Object.isFrozen(a)).toBe(true);
  });

  it('rejects invalid record input with TypeError (Rule 2, Rule 3)', () => {
    expect(() => createSignal({ type: '<img src=x onerror=alert(1)>', actor: 'EM', steps: 1, multiplier: 0.1 })).toThrow(TypeError);
    expect(() => createSignal({ type: 'RESET', actor: 'HACKER', steps: 1, multiplier: 0.1 })).toThrow(TypeError);
    expect(() => createSignal({ type: 'RESET', actor: 'EM', steps: -1, multiplier: 0.1 })).toThrow(TypeError);
    expect(() => createSignal({ type: 'RESET', actor: 'EM', steps: 1, multiplier: Number.NaN })).toThrow(TypeError);
  });
});

describe('<SituationshipAnalyzer />', () => {
  it('renders from App and starts in DATING_NO_LOVE', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Situationship Analyzer' })).toBeTruthy();
    expect(phaseOutput().textContent).toBe('DATING_NO_LOVE');
  });

  it('throws TypeError for an invalid initial phase (Rule 2)', () => {
    expect(() => SituationshipAnalyzer({ initialPhase: 'COMPLICATED' })).toThrow(TypeError);
  });

  it('only offers the valid transitions for the current phase', () => {
    render(<SituationshipAnalyzer />);
    const menu = screen.getByRole('list', { name: 'Phase transitions' });
    const labels = within(menu).getAllByRole('button').map((b) => b.textContent);
    expect(labels).toEqual([CONFIRM, EXIT]);
    expect(labels).not.toContain('GHOSTING_TIMEOUT');
  });

  it('walks the full cycle through explicit actions', async () => {
    const user = userEvent.setup();
    render(<Fast />);

    await user.click(screen.getByRole('button', { name: CONFIRM }));
    await waitFor(() => expect(phaseOutput().textContent).toBe('OFFICIAL_LOVE'));
    await user.click(screen.getByRole('button', { name: 'Return to friends' }));
    expect(phaseOutput().textContent).toBe('FRIENDS');
    await user.click(screen.getByRole('button', { name: 'Start dating' }));
    expect(phaseOutput().textContent).toBe('DATING_NO_LOVE');
    await user.click(screen.getByRole('button', { name: EXIT }));
    expect(phaseOutput().textContent).toBe('GHOSTED_EXIT');
    await user.click(screen.getByRole('button', { name: 'Reset analyzer' }));
    expect(phaseOutput().textContent).toBe('FRIENDS');
  });

  it('appends one unique signal per interaction, in order (Rule 4)', async () => {
    const user = userEvent.setup();
    render(<Fast />);
    expect(logItems()).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: CONFIRM }));
    await user.click(screen.getByRole('button', { name: 'Return to friends' }));
    await user.click(screen.getByRole('button', { name: 'Start dating' }));

    const items = logItems();
    expect(items.map((li) => li.textContent.split(' · ')[0])).toEqual([
      'CONFIRM_COMMITMENT',
      'RETURN_TO_FRIENDS',
      'START_DATING',
    ]);
    const ids = items.map((li) => li.dataset.signalId);
    expect(new Set(ids).size).toBe(3);
  });
});

const myInput = () => screen.getByLabelText(/^My tries/);
const rivalInput = () => screen.getByLabelText(/^Rival tries/);
const metric = (name) => document.querySelector(`[data-metric="${name}"]`).textContent;
const status = () => screen.getByText(/^(RED-FLAG|OK):/);

describe('asymmetric effort scoring', () => {
  it('parses only non-negative numbers', () => {
    expect(parseTries('100')).toBe(100);
    expect(parseTries('0')).toBe(0);
    expect(parseTries('2.5')).toBe(2.5);
    expect(parseTries('')).toBeNull();
    expect(parseTries('  ')).toBeNull();
    expect(parseTries('-1')).toBeNull();
    expect(parseTries('abc')).toBeNull();
    expect(parseTries('Infinity')).toBeNull();
    expect(parseTries(5)).toBeNull();
  });

  it('uses weights 0.1 and 50', () => {
    expect(MY_WEIGHT).toBe(0.1);
    expect(RIVAL_WEIGHT).toBe(50);
  });

  it('starts at 100 vs 1 tries: impact 10 vs 50, red flag while dating', () => {
    render(<SituationshipAnalyzer />);
    expect(myInput().value).toBe('100');
    expect(rivalInput().value).toBe('1');
    expect(metric('my-impact')).toBe('100 × 0.1 = 10');
    expect(metric('rival-impact')).toBe('1 × 50 = 50');
    expect(metric('difference')).toBe('-40');
    expect(status().textContent).toBe(RED_FLAG_MESSAGE);
  });

  it('updates scores and clears the red flag immediately on input', () => {
    render(<SituationshipAnalyzer />);
    fireEvent.change(myInput(), { target: { value: '600' } });
    expect(metric('my-impact')).toBe('600 × 0.1 = 60');
    expect(status().textContent).toBe(STABLE_MESSAGE);

    fireEvent.change(rivalInput(), { target: { value: '2' } });
    expect(metric('rival-impact')).toBe('2 × 50 = 100');
    expect(status().textContent).toBe(RED_FLAG_MESSAGE);

    fireEvent.change(myInput(), { target: { value: '3' } });
    expect(metric('my-impact')).toBe('3 × 0.1 = 0.3');
  });

  it('rejects negative or empty input and keeps the last valid value', () => {
    render(<SituationshipAnalyzer />);
    fireEvent.change(myInput(), { target: { value: '-5' } });
    fireEvent.change(rivalInput(), { target: { value: '' } });
    expect(myInput().value).toBe('100');
    expect(rivalInput().value).toBe('1');
    expect(metric('my-impact')).toBe('100 × 0.1 = 10');
    expect(logItems()).toHaveLength(0);
  });

  it('only raises the red flag in DATING_NO_LOVE', async () => {
    const user = userEvent.setup();
    render(<Fast />);
    await user.click(screen.getByRole('button', { name: CONFIRM }));
    await waitFor(() => expect(screen.getByLabelText('Current status').textContent).toBe('OFFICIAL_LOVE'));
    expect(status().textContent).toBe(STABLE_MESSAGE);
  });

  it('logs each valid effort change as an immutable EFFORT_UPDATED signal', async () => {
    const user = userEvent.setup();
    render(<SituationshipAnalyzer />);
    fireEvent.change(myInput(), { target: { value: '120' } });
    fireEvent.change(rivalInput(), { target: { value: '3' } });
    await user.click(screen.getByRole('button', { name: EXIT }));
    expect(logItems().map((li) => li.textContent)).toEqual([
      'EFFORT_UPDATED · EM · 120 × 0.1',
      'EFFORT_UPDATED · RIVAL · 3 × 50',
      'END_INTERACTION · EM · 1 × 0.1',
    ]);
  });
});

describe('source rules', () => {
  it('derives scores without extra state or effects', () => {
    expect(SOURCE).toMatch(/const myImpact = myTries \* MY_WEIGHT;/);
    expect(SOURCE).toMatch(/const rivalImpact = rivalTries \* RIVAL_WEIGHT;/);
    expect(SOURCE).not.toMatch(/useState\([^)]*Impact/);
    expect(SOURCE).not.toMatch(/\[\s*(isRedFlag|myImpact|rivalImpact)\s*,/);
  });

  it('has a single phase state and no relationship Booleans', () => {
    expect(SOURCE.match(/useState\(initialPhase\)/g)).toHaveLength(1);
    expect(SOURCE).not.toMatch(/\[\s*is[A-Z]\w*\s*,\s*setIs/);
  });

  it('updates the log immutably', () => {
    expect(SOURCE).toMatch(/setSignals\(\(prev\) => \[\.\.\.prev, /);
    expect(SOURCE).not.toMatch(/\.(push|splice|unshift|pop|shift)\(/);
  });

  it('uses no div, innerHTML or dangerouslySetInnerHTML (Rules 1 and 3)', () => {
    expect(SOURCE).not.toMatch(/<div\b/);
    expect(SOURCE).not.toMatch(/innerHTML|dangerouslySetInnerHTML/);
  });

  it('uses a single effect (the ghosting timer) and no unmanaged timers', () => {
    expect(SOURCE.match(/useEffect\(/g)).toHaveLength(1);
    expect(SOURCE.match(/setTimeout\(/g)).toHaveLength(2);
    expect(SOURCE.match(/clearTimeout\(/g)).toHaveLength(2);
    expect(SOURCE).not.toMatch(/setInterval/);
  });
});

describe('abortable response check', () => {
  it('resolves after the delay', async () => {
    await expect(checkMutualResponse(new AbortController().signal, 0)).resolves.toBe('MUTUAL');
  });

  it('rejects with AbortError and clears its timer when aborted', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const pending = checkMutualResponse(controller.signal, 1000);
    expect(vi.getTimerCount()).toBe(1);
    controller.abort();
    await expect(pending).rejects.toSatisfy(isAbortError);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects immediately for an already aborted signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(checkMutualResponse(controller.signal)).rejects.toSatisfy(isAbortError);
  });

  it('validates its arguments (Rule 2)', () => {
    expect(() => checkMutualResponse({}, 10)).toThrow(TypeError);
    expect(() => checkMutualResponse(new AbortController().signal, -1)).toThrow(TypeError);
    expect(() => SituationshipAnalyzer({ ghostingTimeoutMs: 'soon' })).toThrow(TypeError);
  });
});

describe('ghosting timeout', () => {
  // Async act also flushes the promise callbacks of the response check.
  const advance = (ms) => act(async () => { vi.advanceTimersByTime(ms); });

  it('moves DATING_NO_LOVE to GHOSTED_EXIT after 5 seconds', async () => {
    vi.useFakeTimers();
    render(<SituationshipAnalyzer />);
    await advance(4999);
    expect(phaseOutput().textContent).toBe('DATING_NO_LOVE');
    await advance(1);
    expect(phaseOutput().textContent).toBe('GHOSTED_EXIT');
    expect(logItems().map((li) => li.textContent)).toEqual(['GHOSTING_TIMEOUT · SYSTEM · 0 × 0']);
    expect(status().textContent).toBe(STABLE_MESSAGE);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts no timer outside DATING_NO_LOVE', async () => {
    vi.useFakeTimers();
    render(<SituationshipAnalyzer initialPhase="FRIENDS" />);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('mutual response cancels the timer and confirms commitment', async () => {
    vi.useFakeTimers();
    render(<SituationshipAnalyzer />);
    await advance(4000);
    fireEvent.click(screen.getByRole('button', { name: CONFIRM }));
    expect(screen.getByRole('button', { name: CONFIRM }).getAttribute('aria-disabled')).toBe('true');
    expect(vi.getTimerCount()).toBe(1); // only the response check is left
    await advance(800);
    expect(phaseOutput().textContent).toBe('OFFICIAL_LOVE');
    await advance(10000);
    expect(phaseOutput().textContent).toBe('OFFICIAL_LOVE');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a second click during the check does not start another check', async () => {
    vi.useFakeTimers();
    render(<SituationshipAnalyzer />);
    fireEvent.click(screen.getByRole('button', { name: CONFIRM }));
    await advance(400);
    fireEvent.click(screen.getByRole('button', { name: CONFIRM }));
    await advance(400);
    expect(phaseOutput().textContent).toBe('OFFICIAL_LOVE');
    expect(logItems()).toHaveLength(1);
  });

  it('exit aborts a pending response check so it cannot overwrite the phase', async () => {
    vi.useFakeTimers();
    render(<SituationshipAnalyzer />);
    fireEvent.click(screen.getByRole('button', { name: CONFIRM }));
    await advance(300);
    fireEvent.click(screen.getByRole('button', { name: EXIT }));
    expect(phaseOutput().textContent).toBe('GHOSTED_EXIT');
    expect(vi.getTimerCount()).toBe(0);

    // Re-entering DATING_NO_LOVE starts a fresh ghosting timer, not the old check.
    fireEvent.click(screen.getByRole('button', { name: 'Reset analyzer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start dating' }));
    await advance(5000);
    expect(phaseOutput().textContent).toBe('GHOSTED_EXIT');
    expect(logItems().map((li) => li.textContent.split(' · ')[0])).toEqual([
      'END_INTERACTION', 'RESET', 'START_DATING', 'GHOSTING_TIMEOUT',
    ]);
  });

  it('switching phase clears the previous timer', async () => {
    vi.useFakeTimers();
    render(<SituationshipAnalyzer />);
    fireEvent.click(screen.getByRole('button', { name: EXIT }));
    expect(vi.getTimerCount()).toBe(0);
    await advance(10000);
    expect(logItems()).toHaveLength(1);
  });

  it('unmount clears the timer and aborts a pending check', async () => {
    vi.useFakeTimers();
    const errors = vi.spyOn(console, 'error');
    const first = render(<SituationshipAnalyzer />);
    first.unmount();
    expect(vi.getTimerCount()).toBe(0);

    const second = render(<SituationshipAnalyzer />);
    fireEvent.click(screen.getByRole('button', { name: CONFIRM }));
    second.unmount();
    expect(vi.getTimerCount()).toBe(0);
    await advance(10000);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('is safe under Strict Mode effect re-runs', async () => {
    vi.useFakeTimers();
    const errors = vi.spyOn(console, 'error');
    render(<StrictMode><SituationshipAnalyzer /></StrictMode>);
    expect(vi.getTimerCount()).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: CONFIRM }));
    expect(vi.getTimerCount()).toBe(1);
    await advance(800);
    expect(phaseOutput().textContent).toBe('OFFICIAL_LOVE');
    expect(logItems()).toHaveLength(1);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it('keeps effort scoring and the red flag working while the timer runs', async () => {
    vi.useFakeTimers();
    render(<SituationshipAnalyzer />);
    await advance(2000);
    fireEvent.change(myInput(), { target: { value: '1000' } });
    expect(status().textContent).toBe(STABLE_MESSAGE);
    fireEvent.change(myInput(), { target: { value: '10' } });
    expect(status().textContent).toBe(RED_FLAG_MESSAGE);
  });
});

describe('accessible interface', () => {
  it('is an article named "Hen Ho Khong Yeu Analyzer" with sections A, B and C', () => {
    render(<SituationshipAnalyzer />);
    const article = screen.getByRole('article', { name: 'Hen Ho Khong Yeu Analyzer' });
    const regions = within(article).getAllByRole('region').map((r) => r.getAttribute('aria-labelledby'));
    const names = regions.map((id) => document.getElementById(id).textContent);
    expect(names).toEqual(['Relationship phase', 'Asymmetric effort meter', 'Red-flag warning', 'Signal log']);
  });

  it('announces the red flag through a polite status output, with text not colour alone', () => {
    render(<SituationshipAnalyzer />);
    const alert = within(screen.getByRole('region', { name: 'Red-flag warning' })).getByRole('status');
    expect(alert.tagName).toBe('OUTPUT');
    expect(alert.getAttribute('aria-live')).toBe('polite');
    expect(alert.textContent).toBe(RED_FLAG_MESSAGE);
    fireEvent.change(myInput(), { target: { value: '500' } });
    expect(alert.textContent).toBe(STABLE_MESSAGE);
  });

  it('labels every input through a useId-generated id', () => {
    render(<SituationshipAnalyzer />);
    for (const input of document.querySelectorAll('input')) {
      expect(input.id).toMatch(/^_r_|^:r/);
      expect(document.querySelector(`label[for="${CSS.escape(input.id)}"]`)).not.toBeNull();
      expect(input.getAttribute('aria-describedby')).toBeTruthy();
    }
  });

  it('renders all buttons as native, keyboard-operable buttons with descriptive text', () => {
    render(<SituationshipAnalyzer />);
    for (const button of screen.getAllByRole('button')) {
      expect(button.tagName).toBe('BUTTON');
      expect(button.getAttribute('type')).toBe('button');
      expect(button.textContent.length).toBeGreaterThan(5);
    }
  });

  it('operates the FSM and the inputs from the keyboard', async () => {
    const user = userEvent.setup();
    render(<Fast />);
    await user.tab();
    expect(document.activeElement.textContent).toBe(CONFIRM);
    await user.tab();
    expect(document.activeElement.textContent).toBe(EXIT);
    await user.tab();
    expect(document.activeElement).toBe(myInput());
    await user.keyboard('5');
    expect(myInput().value).toBe('5'); // Tab selects the value, so typing replaces it
    expect(metric('my-impact')).toBe('5 × 0.1 = 0.5');

    screen.getByRole('button', { name: EXIT }).focus();
    await user.keyboard('{Enter}');
    expect(phaseOutput().textContent).toBe('GHOSTED_EXIT');
    screen.getByRole('button', { name: 'Reset analyzer' }).focus();
    await user.keyboard(' ');
    expect(phaseOutput().textContent).toBe('FRIENDS');
  });
});
