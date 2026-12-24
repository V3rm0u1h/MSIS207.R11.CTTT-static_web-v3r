# LAB6 · HW6: GitHub Actions CI & Sentry Observability

This homework builds the **Man Dan FC Losing-Streak Tracker (2nd-from-Bottom)**, a React 19 + Vite 8 + TypeScript app, and puts production quality gates around it:

- a GitHub Actions pipeline (typecheck, lint, Vitest, Playwright, Lighthouse);
- Sentry React for exceptions and Core Web Vitals.

> **Fictional demo data.** "Demo League", its ten clubs (Man Dan FC included), every score and every date are invented for this coursework ([`src/domain/demoLeague.json`](src/domain/demoLeague.json)). Nothing here describes a real league or real results.

## HW6 requirements → implementation → proof

| Requirement | Implementation | Proven by |
|---|---|---|
| `.github/workflows/ci.yml` "Full-Stack CI Quality Pipeline", `on: [push, pull_request]`, job `quality-gate` on `ubuntu-latest`: checkout, setup-node with npm cache, `npm ci`, typecheck, lint, test, `npx playwright install --with-deps`, `npx playwright test` | [`.github/workflows/lab6-hw6-ci.yml`](../../../.github/workflows/lab6-hw6-ci.yml), at the repository root because GitHub only reads workflows there. It is path-scoped to this folder and runs the slide's steps in order, then `npm run build` and the Lighthouse gate. Reports are uploaded as an artifact. | `scripts/ci-contract.test.ts` pins the name, triggers, job, runner, permissions and exact step order. GitHub Actions run 51649142625 (commit 7940a8e) passed every step on `ubuntu-latest` with Playwright's Chromium. |
| `src/lib/observability.ts`: `Sentry.init({ dsn: VITE_SENTRY_DSN, integrations: [browserTracingIntegration()], tracesSampleRate: 1.0, tracePropagationTargets })` | Done as specified. Sentry stays **disabled without a DSN** (dev, unit tests, forks). React 19 root hooks (`onUncaughtError` / `onCaughtError` / `onRecoverableError` → `Sentry.reactErrorHandler()`) and `Sentry.ErrorBoundary` report crashes. `dataCollection: { userInfo: false }`. | Unit tests: disabled without a DSN; exceptions captured; the boundary fallback is reported. E2E: an uncaught error in the production build arrives at the (intercepted) Sentry ingest host. |
| `trackCoreWebVitals(metric)` → `Sentry.setMeasurement(name, value, 'millisecond')`; targets LCP < 2.5 s, INP < 200 ms, CLS < 0.1 | Keeps the `setMeasurement` call, and fixes three defects in the sample (see [`AI_AUDIT_FAILURE_6.md`](AI_AUDIT_FAILURE_6.md)): vitals arriving after pageload were dropped, Sentry 11's default span streaming drops measurements, and CLS was tagged as milliseconds. Each vital is also written as `browser.web_vital.<name>.value` with a budget verdict, and an over-budget vital raises a warning event. `onLCP` / `onINP` / `onCLS` from `web-vitals` 6. | Unit tests cover both trace lifecycles, budget edges (2499/2500 ms, 199/200 ms, 0.099/0.1) and no overwrite on a shared span. E2E: LCP, INP and CLS reach Sentry from Edge and meet the targets. |
| Losing streak + 2nd-from-bottom standings tracker | Pure, typeguarded domain ([`src/domain/league.ts`](src/domain/league.ts)): current and longest losing streak, form guide, standings (3/1/0, then GD, goals, name), place (bottom / 2nd from bottom / above). A result form validates through the same typeguards. | 29 domain tests and 8 component tests |
| Playwright E2E streak-edge assertions | [`e2e/streak.spec.ts`](e2e/streak.spec.ts) at 375 px and 1280 px: loss extends, postponed keeps, draw ends, 0-0 is a draw, "1 match" singular, an older win entered late does not reset, tying then breaking the record, level on points stays 2nd from bottom on GD, a third win climbs out, invalid input, keyboard-only flow | 36 E2E tests (18 × 2 viewports) |
| Lighthouse accessibility ≥ 95 | [`scripts/lighthouse-gate.mjs`](scripts/lighthouse-gate.mjs) audits the production build (mobile + desktop) and exits 1 below 95 | Measured **100 / 100**. A mutation run (no `lang`, low-contrast text) scored 93 and exited 1. |

### Project rules (LAB6/HW/Project_Rule.md)

1. **No div soup.** ESLint forbids `<div>`, the mount point is `<app-root>`, and tests assert zero `<div>` in both the rendered DOM and the live page.
2. **Strict typeguards.** `strict` + `exactOptionalPropertyTypes` + `noUncheckedIndexedAccess`; `typescript-eslint` strict type-checked. `parseMatch` / `loadLeague` validate seed data and form input alike. Invalid dates, unknown teams, fractional or negative goals, and a score on a postponed match are all refused.
3. **XSS-safe rendering.** ESLint bans `dangerouslySetInnerHTML`, `innerHTML` and `outerHTML`. All text is rendered as React text nodes.
4. **Single-direction mounting.** One React root, data flows down from a single reducer, stable keys; the order of the table, the form guide and the results list comes from the sorted domain output.

## Measured results

Local run, Microsoft Edge headless, production build:

| Check | Mobile (375 px) | Desktop (1280 px) |
|---|---|---|
| Lighthouse accessibility | 100 | 100 |
| Lighthouse performance / best practices | 100 / 100 | 100 / 100 |
| LCP reported to Sentry (E2E) | 496 ms | 484 ms |
| INP reported to Sentry (E2E) | 96 ms | 40 ms |
| CLS reported to Sentry (E2E) | 0 | 0 |

## Run

```bash
npm ci
npm run dev          # http://127.0.0.1:5261 (Sentry off unless VITE_SENTRY_DSN is set)
npm run typecheck && npm run lint && npm test
npm run test:e2e     # builds with a fictional DSN, serves on :5262, intercepts all Sentry traffic
npm run build && npm run lighthouse   # reports/lighthouse-summary.json + HTML reports
```

To enable Sentry in a real deployment, set `VITE_SENTRY_DSN` at build time (for example from a GitHub Actions secret in a deploy job). The DSN is public by design, but keep it out of the repository. With no DSN, nothing is sent.

## Notes and deviations from the slide

- **Node 22**, not 20: Node 20 reached end of life in April 2026, and Vite 8 needs ≥ 20.19 / 22.12. CI installs only Chromium (`--with-deps chromium`); locally the installed Edge is used.
- **Trace propagation targets are anchored.** The slide's `'localhost'` string and unanchored API regex sent `sentry-trace`/`baggage` headers to `https://api.s3t-lab6.uit.edu.vn.attacker.example` and `https://localhost.attacker.example`. The E2E suite proves both the allowed and the refused hosts.
- **"Before PR merges"**: the workflow runs on every pull request touching this folder. Making it a *required* check is a branch-protection setting in the GitHub repository, not something a file can enforce.
- **E2E timing**: the Web Vitals test once hid the page before Chromium had recorded the click's Event Timing entry, so no INP existed (2 misses in about 15 full parallel runs, even with a two-frame wait). The test now observes Event Timing itself (`durationThreshold: 16`, as the app does) and hides the page only after the interaction entry exists. After that change, 10 of 10 full runs passed. CI keeps `retries: 1` as a safety net.
