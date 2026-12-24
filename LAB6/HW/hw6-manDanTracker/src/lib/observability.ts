import * as Sentry from '@sentry/react';
import { onCLS, onINP, onLCP, type Metric } from 'web-vitals';

/** HW6 production targets. LCP and INP in milliseconds; CLS is a unitless layout-shift score. */
export const WEB_VITAL_BUDGETS = { LCP: 2500, INP: 200, CLS: 0.1 } as const;
export type BudgetedVital = keyof typeof WEB_VITAL_BUDGETS;

/**
 * Where `sentry-trace` / `baggage` headers may go. Sentry matches a *string*
 * target as a substring and a RegExp as written, so the contract's
 * `['localhost', /^https:\/\/api\.s3t-lab6\.uit\.edu\.vn/]` also matched
 * `https://api.s3t-lab6.uit.edu.vn.attacker.example`, `https://localhost.attacker.example`
 * and any URL containing "localhost" in its query. Both targets are anchored at the
 * end of the host here.
 */
export const TRACE_PROPAGATION_TARGETS: RegExp[] = [/^https?:\/\/localhost(?::\d+)?(?:[/?#]|$)/, /^https:\/\/api\.s3t-lab6\.uit\.edu\.vn(?::\d+)?(?:[/?#]|$)/];

const isBudgeted = (name: string): name is BudgetedVital => name in WEB_VITAL_BUDGETS;

/**
 * Sentry React: exceptions + tracing. With no DSN (local dev, unit tests, forks
 * without the secret) the SDK stays disabled and sends nothing.
 */
export function initObservability(overrides: Partial<Sentry.BrowserOptions> = {}): void {
  const dsn: string | undefined = import.meta.env.VITE_SENTRY_DSN;
  Sentry.init({
    dsn,
    enabled: Boolean(overrides.dsn ?? dsn),
    environment: import.meta.env.MODE,
    integrations: [Sentry.browserTracingIntegration()],
    tracesSampleRate: 1.0,
    tracePropagationTargets: TRACE_PROPAGATION_TARGETS,
    // No accounts in this app; never auto-populate user.* fields.
    dataCollection: { userInfo: false },
    ...overrides,
  });
}

export function vitalUnit(name: Metric['name']): 'millisecond' | 'none' {
  return name === 'CLS' ? 'none' : 'millisecond';
}

export function isWithinBudget(name: BudgetedVital, value: number): boolean {
  return value < WEB_VITAL_BUDGETS[name];
}

/**
 * Records a Core Web Vital in Sentry so that it survives both trace lifecycles.
 *
 * - `Sentry.setMeasurement` (the HW6 contract call) only attaches to the *active*
 *   root span, and only the static (transaction) lifecycle serialises
 *   measurements. Sentry 11 defaults to `traceLifecycle: 'stream'`, which drops
 *   them, so the value is also written as the span attribute
 *   `browser.web_vital.<name>.value`, the same key Sentry's own browser
 *   instrumentation uses for streamed spans.
 * - INP (first interaction) and the final CLS (page hide) usually arrive after
 *   the pageload span has ended. With no active span the vital gets its own short
 *   root span, so it is never silently lost.
 * - A vital over its HW6 budget is also sent as a warning event that can drive an alert.
 */
export function trackCoreWebVitals(metric: Metric): void {
  const unit = vitalUnit(metric.name);
  const budget = isBudgeted(metric.name) ? WEB_VITAL_BUDGETS[metric.name] : undefined;
  const withinBudget = budget === undefined ? undefined : metric.value < budget;
  // Namespaced per vital: LCP, INP and CLS can all land on the same pageload span,
  // and shared keys (web_vital.rating, …) would keep only the last one.
  const key = metric.name.toLowerCase();
  const attributes = {
    [`browser.web_vital.${key}.value`]: metric.value,
    [`web_vital.${key}.rating`]: metric.rating,
    [`web_vital.${key}.id`]: metric.id,
    ...(withinBudget === undefined ? {} : { [`web_vital.${key}.within_budget`]: withinBudget }),
  };

  const record = (span: Sentry.Span) => {
    Sentry.setMeasurement(metric.name, metric.value, unit, span);
    Sentry.getRootSpan(span).setAttributes(attributes);
  };
  const active = Sentry.getActiveSpan();
  if (active) record(active);
  else Sentry.startSpan({ name: `web-vital ${metric.name}`, op: `ui.webvital.${key}`, attributes }, record);

  if (budget !== undefined && withinBudget === false) {
    const shown = unit === 'millisecond' ? `${Math.round(metric.value)} ms` : metric.value.toFixed(3);
    const limit = unit === 'millisecond' ? `${budget} ms` : String(budget);
    Sentry.captureMessage(`Core Web Vital over budget: ${metric.name} ${shown} (target < ${limit})`, {
      level: 'warning',
      tags: { 'web_vital.name': metric.name, 'web_vital.rating': metric.rating },
      extra: { value: metric.value, budget, id: metric.id, navigationType: metric.navigationType },
    });
  }
}

/** Wires the three HW6 Core Web Vitals to Sentry. */
export function startWebVitals(report: (metric: Metric) => void = trackCoreWebVitals): void {
  onLCP(report);
  // web-vitals ignores interactions under 40 ms by default, so a fast app may report no INP
  // at all. 16 ms (the Event Timing minimum) makes every painted interaction count toward INP.
  onINP(report, { durationThreshold: 16 });
  onCLS(report);
}
