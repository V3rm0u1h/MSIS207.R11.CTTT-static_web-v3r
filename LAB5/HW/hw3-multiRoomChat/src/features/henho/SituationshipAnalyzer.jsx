import { useEffect, useEffectEvent, useId, useState } from 'react';
import './SituationshipAnalyzer.css';

/* ------------------------------------------------------------------ *
 * Finite State Machine contract
 * ------------------------------------------------------------------ */

/** The four canonical relationship phases. One of them is always current. */
export const PHASES = Object.freeze([
  'FRIENDS',
  'DATING_NO_LOVE',
  'OFFICIAL_LOVE',
  'GHOSTED_EXIT',
]);

/**
 * Explicit transition table: phase -> action -> next phase.
 * Anything not listed here is an unsupported transition.
 */
export const TRANSITIONS = Object.freeze({
  FRIENDS: Object.freeze({ START_DATING: 'DATING_NO_LOVE' }),
  DATING_NO_LOVE: Object.freeze({
    CONFIRM_COMMITMENT: 'OFFICIAL_LOVE',
    END_INTERACTION: 'GHOSTED_EXIT',
    // Fired by the ghosting timer, never by a button.
    GHOSTING_TIMEOUT: 'GHOSTED_EXIT',
  }),
  OFFICIAL_LOVE: Object.freeze({ RETURN_TO_FRIENDS: 'FRIENDS' }),
  GHOSTED_EXIT: Object.freeze({ RESET: 'FRIENDS' }),
});

/** Button text for every user action. */
export const ACTION_LABELS = Object.freeze({
  START_DATING: 'Start dating',
  CONFIRM_COMMITMENT: 'Mutual Response — confirm commitment',
  END_INTERACTION: 'Dừng Lại — Unbind & Free Memory',
  RETURN_TO_FRIENDS: 'Return to friends',
  RESET: 'Reset analyzer',
});

const SYSTEM_ACTIONS = Object.freeze(['GHOSTING_TIMEOUT']);
const ACTIONS = Object.freeze([...Object.keys(ACTION_LABELS), ...SYSTEM_ACTIONS]);
export const ACTORS = Object.freeze(['EM', 'RIVAL', 'SYSTEM']);
export const SIGNAL_TYPES = Object.freeze([...ACTIONS, 'EFFORT_UPDATED']);

/* ------------------------------------------------------------------ *
 * Type guards (Project Rule 2)
 * ------------------------------------------------------------------ */

export function assertPhase(phase) {
  if (typeof phase !== 'string' || !PHASES.includes(phase)) {
    throw new TypeError(`Unknown relationship phase: ${String(phase)}`);
  }
  return phase;
}

function assertAction(action) {
  if (typeof action !== 'string' || !ACTIONS.includes(action)) {
    throw new TypeError(`Unknown FSM action: ${String(action)}`);
  }
  return action;
}

function assertNonNegativeNumber(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new TypeError(`${name} must be a finite, non-negative number`);
  }
  return value;
}

/* ------------------------------------------------------------------ *
 * Pure FSM + signal helpers
 * ------------------------------------------------------------------ */

/**
 * Returns the next phase for `action`, or `null` when the action is not
 * allowed from `phase`. It never guesses, so an unsupported transition
 * cannot silently change the state.
 */
export function transition(phase, action) {
  assertPhase(phase);
  assertAction(action);
  return TRANSITIONS[phase][action] ?? null;
}

/** User actions (buttons) allowed from `phase`, in table order. */
export function availableActions(phase) {
  return Object.keys(TRANSITIONS[assertPhase(phase)]).filter(
    (action) => !SYSTEM_ACTIONS.includes(action),
  );
}

/** Builds one frozen, uniquely identified signal record. */
export function createSignal({ type, actor, steps, multiplier }) {
  if (typeof type !== 'string' || !SIGNAL_TYPES.includes(type)) {
    throw new TypeError(`Unknown signal type: ${String(type)}`);
  }
  if (typeof actor !== 'string' || !ACTORS.includes(actor)) {
    throw new TypeError(`Unknown signal actor: ${String(actor)}`);
  }
  return Object.freeze({
    id: crypto.randomUUID(),
    type,
    actor,
    steps: assertNonNegativeNumber(steps, 'steps'),
    multiplier: assertNonNegativeNumber(multiplier, 'multiplier'),
  });
}

/*
 * "Em có trăm lần (100x weight 0.1) chẳng bằng ai đó một phần (1x weight 50)."
 * Quantity alone never decides the impact: each side's tries carry a weight.
 */
export const MY_WEIGHT = 0.1;
export const RIVAL_WEIGHT = 50.0;
export const DEFAULT_MY_TRIES = 100;
export const DEFAULT_RIVAL_TRIES = 1;

export const RED_FLAG_MESSAGE = 'RED-FLAG: Hẹn hò nhưng không yêu — Giải phóng bộ nhớ!';
export const STABLE_MESSAGE = 'OK: Stable!';

/**
 * Parses raw input text into a non-negative effort count. Returns `null`
 * (reject) for empty, non-numeric, infinite or negative input.
 */
export function parseTries(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/* ------------------------------------------------------------------ *
 * Ghosting timer + abortable response check
 * ------------------------------------------------------------------ */

/** Without a mutual response, DATING_NO_LOVE ends in GHOSTED_EXIT after this. */
export const GHOSTING_TIMEOUT_MS = 5000;
/** How long the local (no backend) mutual-response check takes. */
export const RESPONSE_CHECK_MS = 800;

const abortError = () => new DOMException('Response check aborted', 'AbortError');
export const isAbortError = (error) => error instanceof DOMException && error.name === 'AbortError';

/**
 * Local asynchronous response check. Resolves after `ms`, or rejects with an
 * AbortError as soon as `signal` aborts; its timer is cleared either way, so
 * an aborted check leaves nothing pending behind.
 */
export function checkMutualResponse(signal, ms = RESPONSE_CHECK_MS) {
  if (!(signal instanceof AbortSignal)) {
    throw new TypeError('checkMutualResponse needs an AbortSignal');
  }
  assertNonNegativeNumber(ms, 'ms');
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = () => {
      window.clearTimeout(timerId);
      reject(abortError());
    };
    const timerId = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve('MUTUAL');
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

const scoreFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
/** Display helper: avoids floating-point noise such as 0.30000000000000004. */
export const formatScore = (value) => scoreFormat.format(value);

/* ------------------------------------------------------------------ *
 * Component
 * ------------------------------------------------------------------ */

export function SituationshipAnalyzer({
  initialPhase = 'DATING_NO_LOVE',
  ghostingTimeoutMs = GHOSTING_TIMEOUT_MS,
  responseCheckMs = RESPONSE_CHECK_MS,
} = {}) {
  assertPhase(initialPhase);
  assertNonNegativeNumber(ghostingTimeoutMs, 'ghostingTimeoutMs');
  assertNonNegativeNumber(responseCheckMs, 'responseCheckMs');

  // The single authoritative FSM state; every relationship condition is
  // derived from it, so contradictory Boolean combinations cannot exist.
  const [phase, setPhase] = useState(initialPhase);
  // Immutable, append-only action log.
  const [signals, setSignals] = useState([]);
  // Raw effort inputs. Impacts and the red flag are derived below, never stored.
  const [myTries, setMyTries] = useState(DEFAULT_MY_TRIES);
  const [rivalTries, setRivalTries] = useState(DEFAULT_RIVAL_TRIES);
  // Id of the mutual-response check in flight (null = none). Every phase
  // change clears it, and it only counts while dating, so it cannot
  // contradict the phase.
  const [responseCheckId, setResponseCheckId] = useState(null);
  const isCheckingResponse = phase === 'DATING_NO_LOVE' && responseCheckId !== null;

  // Pure derived state, recalculated on every render.
  const myImpact = myTries * MY_WEIGHT;
  const rivalImpact = rivalTries * RIVAL_WEIGHT;
  const effortDifference = myImpact - rivalImpact;
  const isRedFlag = phase === 'DATING_NO_LOVE' && myImpact < rivalImpact;

  const phaseTitleId = useId();
  const phaseId = useId();
  const logTitleId = useId();
  const effortTitleId = useId();
  const alertTitleId = useId();
  const myTriesId = useId();
  const rivalTriesId = useId();
  const effortHintId = useId();

  function applyTransition(action, actor = 'EM') {
    const next = transition(phase, action);
    if (next === null) return; // unsupported: state stays as it is

    const bySystem = actor === 'SYSTEM';
    const signal = createSignal({
      type: action,
      actor,
      steps: bySystem ? 0 : 1,
      multiplier: bySystem ? 0 : MY_WEIGHT,
    });
    setPhase(next);
    setResponseCheckId(null);
    setSignals((prev) => [...prev, signal]);
  }

  function dispatch(action) {
    if (action === 'CONFIRM_COMMITMENT') {
      // Mutual response: replaces the ghosting timer with an abortable check;
      // the phase only changes once that check confirms.
      if (!isCheckingResponse) setResponseCheckId(crypto.randomUUID());
      return;
    }
    applyTransition(action);
  }

  // Effect Events always see the latest render, so the effect below never
  // acts on a stale phase and does not need to re-run when they change.
  const onGhostingTimeout = useEffectEvent(() => applyTransition('GHOSTING_TIMEOUT', 'SYSTEM'));
  const onMutualResponse = useEffectEvent(() => applyTransition('CONFIRM_COMMITMENT'));

  useEffect(() => {
    if (phase !== 'DATING_NO_LOVE') {
      return undefined;
    }

    if (responseCheckId === null) {
      const timerId = window.setTimeout(() => {
        onGhostingTimeout();
      }, ghostingTimeoutMs);

      return () => {
        window.clearTimeout(timerId);
      };
    }

    // One controller per response check. Cleanup (phase change, exit, a new
    // check, unmount or Strict Mode's re-run) aborts it, so a stale result
    // can never reach the FSM.
    const controller = new AbortController();
    checkMutualResponse(controller.signal, responseCheckMs).then(
      () => {
        if (!controller.signal.aborted) onMutualResponse();
      },
      (error) => {
        if (!isAbortError(error)) console.error(error);
      },
    );

    return () => {
      controller.abort();
    };
  }, [phase, responseCheckId, ghostingTimeoutMs, responseCheckMs]);

  function updateEffort(actor, raw) {
    const tries = parseTries(raw);
    if (tries === null) return; // rejected: keep the last valid value

    const isMine = actor === 'EM';
    const signal = createSignal({
      type: 'EFFORT_UPDATED',
      actor,
      steps: tries,
      multiplier: isMine ? MY_WEIGHT : RIVAL_WEIGHT,
    });
    if (isMine) setMyTries(tries);
    else setRivalTries(tries);
    setSignals((prev) => [...prev, signal]);
  }

  return (
    <article className="situationship" aria-label="Hen Ho Khong Yeu Analyzer">
      <header>
        <h2>Situationship Analyzer</h2>
        <p>Em có trăm lần chẳng bằng ai đó một phần.</p>
      </header>

      {/* Section A — relationship phase */}
      <section className="situationship__card" aria-labelledby={phaseTitleId}>
        <h3 id={phaseTitleId}>Relationship phase</h3>
        <p className="situationship__phase">
          <label htmlFor={phaseId}>Current status</label>
          <output id={phaseId} data-phase={phase}>{phase}</output>
        </p>
        {phase === 'DATING_NO_LOVE' && (
          <p role="status" aria-live="polite" data-timer-status>
            {isCheckingResponse
              ? 'Checking mutual response… ghosting timer cancelled.'
              : `Ghosting timer running: respond within ${ghostingTimeoutMs / 1000} seconds.`}
          </p>
        )}
        <menu className="situationship__actions" aria-label="Phase transitions">
          {availableActions(phase).map((action) => (
            <li key={action}>
              <button
                type="button"
                data-action={action}
                aria-disabled={action === 'CONFIRM_COMMITMENT' && isCheckingResponse ? 'true' : undefined}
                onClick={() => dispatch(action)}
              >
                {ACTION_LABELS[action]}
              </button>
            </li>
          ))}
        </menu>
      </section>

      {/* Section B — asymmetric effort meter */}
      <section className="situationship__card" aria-labelledby={effortTitleId}>
        <h3 id={effortTitleId}>Asymmetric effort meter</h3>
        <form className="situationship__form" onSubmit={(event) => event.preventDefault()}>
          <fieldset>
            <legend>Tries</legend>
            <p>
              <label htmlFor={myTriesId}>My tries (weight {MY_WEIGHT})</label>
              <input
                id={myTriesId}
                type="number"
                inputMode="decimal"
                min="0"
                step="1"
                value={myTries}
                aria-describedby={effortHintId}
                onChange={(event) => updateEffort('EM', event.target.value)}
              />
            </p>
            <p>
              <label htmlFor={rivalTriesId}>Rival tries (weight {RIVAL_WEIGHT})</label>
              <input
                id={rivalTriesId}
                type="number"
                inputMode="decimal"
                min="0"
                step="1"
                value={rivalTries}
                aria-describedby={effortHintId}
                onChange={(event) => updateEffort('RIVAL', event.target.value)}
              />
            </p>
            <p id={effortHintId} className="situationship__hint">
              Non-negative numbers only; invalid values are ignored.
            </p>
          </fieldset>
        </form>

        <dl className="situationship__metrics">
          <dt>My tries</dt>
          <dd data-metric="my-tries">{formatScore(myTries)}</dd>
          <dt>Rival tries</dt>
          <dd data-metric="rival-tries">{formatScore(rivalTries)}</dd>
          <dt>My impact</dt>
          <dd data-metric="my-impact">
            {formatScore(myTries)} × {MY_WEIGHT} = {formatScore(myImpact)}
          </dd>
          <dt>Rival impact</dt>
          <dd data-metric="rival-impact">
            {formatScore(rivalTries)} × {RIVAL_WEIGHT} = {formatScore(rivalImpact)}
          </dd>
          <dt>Effort difference</dt>
          <dd data-metric="difference">{formatScore(effortDifference)}</dd>
        </dl>
      </section>

      {/* Section C — red-flag warning (text + icon, never colour alone) */}
      <section className="situationship__card situationship__flag" aria-labelledby={alertTitleId}>
        <h3 id={alertTitleId}>Red-flag warning</h3>
        <p className="situationship__alert" data-red-flag={isRedFlag}>
          <span aria-hidden="true">{isRedFlag ? '⚠' : '✓'}</span>
          <output role="status" aria-live="polite">
            {isRedFlag ? RED_FLAG_MESSAGE : STABLE_MESSAGE}
          </output>
        </p>
      </section>

      <section className="situationship__card situationship__log" aria-labelledby={logTitleId}>
        <h3 id={logTitleId}>Signal log</h3>
        {signals.length === 0 ? (
          <p>No signals yet.</p>
        ) : (
          <ol>
            {signals.map((signal) => (
              <li key={signal.id} data-signal-id={signal.id}>
                {signal.type} · {signal.actor} · {signal.steps} × {signal.multiplier}
              </li>
            ))}
          </ol>
        )}
      </section>
    </article>
  );
}

export default SituationshipAnalyzer;
