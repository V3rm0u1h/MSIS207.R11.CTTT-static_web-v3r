# AI_AUDIT_FAILURE_6: HW6 GitHub Actions CI & Sentry Observability

Scope:
- `LAB6/HW/hw6-manDanTracker`, a new project.
- The path-scoped workflow `.github/workflows/lab6-hw6-ci.yml` at the repository root, which is the only place GitHub reads workflows from.

No earlier lab or homework was modified. Commits:

- **C1** `df79434`: the tracker app, the typeguarded league domain, `observability.ts`, Vitest.
- **C2** `32db514`: Playwright E2E (streak edges, axe, Sentry envelopes), anchored trace targets, per-vital span attributes.
- **C3**: the Lighthouse gate, the CI workflow and its contract test, README and this file (the commit that adds this file).

Only failures that actually happened while building HW6 are listed, each with its evidence.
- Cases 1–3 are defects in the AI-generated sample code on the HW6 slide (`src/lib/observability.ts`). Each was first implemented as given, then caught by a test.
- Cases 4–6 are defects in Claude's own output during this homework.

Format: **(1) Prompt issued → (2) Faulty AI output → (3) Architectural root cause → (4) Verified manual fix (commit + tests).**

---

## Failure 1: `trackCoreWebVitals` silently dropped every vital that arrives after page load

1. **Prompt issued.** HW6 slide:
   ```ts
   export function trackCoreWebVitals(metric: Metric) {
     Sentry.setMeasurement(metric.name, metric.value, 'millisecond');
   }
   ```
   It is wired to `web-vitals` so that LCP, INP and CLS reach Sentry against the targets LCP < 2.5 s, INP < 200 ms, CLS < 0.1.
2. **Faulty AI output.** C1 first carried the sample as given. The first unit test, which reports INP the way a real interaction does (after the pageload span has finished), failed:
   ```
   × a vital reported after the pageload span has ended (INP on interaction) still reaches Sentry
   AssertionError: expected '[]' to contain '"INP"'
   ```
   No envelope was sent at all. In the SDK source (`@sentry/core`):
   ```js
   function setMeasurement(name, value, unit, activeSpan = getActiveSpan()) {
     const rootSpan = activeSpan && getRootSpan(activeSpan);
     if (rootSpan) { … }            // no active span → nothing, no warning
   }
   ```
   The sample also tags **CLS** as `'millisecond'`, but CLS is a unitless layout-shift score.
3. **Root cause.** `setMeasurement` decorates the *currently active* span; it does not record a metric. INP is reported on the first interaction or on page hide. Final CLS arrives on page hide. Both happen after `browserTracingIntegration`'s pageload span has ended. The two vitals that most need monitoring were therefore the ones always lost, and nothing reported the loss.
4. **Verified fix (C1).**
   - When a span is active, the vital is recorded on it. Otherwise it gets its own short root span (`web-vital INP`), so nothing is dropped.
   - `vitalUnit('CLS') === 'none'`.
   - A vital over budget also raises a warning event.
   - Tests (`observability.test.ts`): INP after pageload is delivered; LCP during pageload lands on the Pageload span; budget edges 2499/2500, 199/200, 0.099/0.1; over-budget warnings.
   - E2E, real Edge (C2): INP arrives on its own `web-vital INP` span when the pageload span is already closed.

## Failure 2: under Sentry 11's default span streaming, `setMeasurement` values never leave the browser

1. **Prompt issued.** Same contract, run on the current SDK (`@sentry/react` 11.29).
2. **Faulty AI output.** After fixing case 1, Claude's next tests expected the vital inside a `transaction` envelope item and found none. The transport showed what Sentry 11 actually sends:
   ```
   ITEMS [{"version":2,"items":[{"name":"web-vital INP", … "attributes":{"sentry.op":{"value":"ui.webvital.inp"}, …
          "sentry.trace_lifecycle":{"value":"stream"} …}}],"type":"span"}]
   ```
   That is a streamed span with **no measurement**: the INP value of 120 was gone. `traceLifecycle` defaults to `'stream'` (`options.d.ts`: `@default 'stream'`), and the SDK converts measurement events (`timedEventsToMeasurements`) only on the static transaction path.
3. **Root cause.** The sample targets the pre-streaming tracing model. Sentry 11 sends spans as they finish, and measurements are not part of the streamed span format. Sentry's own browser instrumentation records vitals as span attributes instead (`browser.web_vital.<name>.value`). A dashboard built on `setMeasurement` alone would stay empty.
4. **Verified fix (C1).**
   - `trackCoreWebVitals` keeps `setMeasurement` (it still works with `traceLifecycle: 'static'`) and also writes `browser.web_vital.<name>.value` plus a budget verdict as span attributes.
   - Tests run in **both** lifecycles (`describe.each(['stream', 'static'])`). Units are verified on the static path: `{ value: 0.04, unit: 'none' }` for CLS and `millisecond` for INP.
   - E2E (C2) reads the attributes from the real streamed envelopes. Measured: LCP 484/496 ms, INP 40/96 ms, CLS 0.

## Failure 3: the contract's `tracePropagationTargets` sent trace headers to look-alike hosts

1. **Prompt issued.** HW6 slide: `tracePropagationTargets: ['localhost', /^https:\/\/api\.s3t-lab6\.uit\.edu\.vn/]`.
2. **Faulty AI output.** Implemented as given in C1. The C2 E2E suite (Edge, real `fetch`, routes intercepted) failed three tests:
   ```
   x never leaks trace headers to the look-alike host https://api.s3t-lab6.uit.edu.vn.attacker.example/collect
     Received: "8e35e90ded864fb8a4de3fa510e1a617-a6abf6453413ec47-1"
   x never leaks trace headers to the look-alike host https://tracker.example/pixel?next=localhost
     Received: "90c897111ec64da3bf5d2a1757669a57-ae81d292af1a732a-1"
   x never leaks trace headers to the look-alike host https://localhost.attacker.example/beacon
     Received: "531945c3f12148918b9dce099e721e54-a991bd48eaadfe54-1"
   ```
   Each of those requests carried `sentry-trace` and `baggage` (trace id, public key, environment, sample rate) to a third party.
3. **Root cause.** Sentry matches a **string** target by substring, so `'localhost'` matches any URL that merely contains "localhost". A RegExp is used as written, and the sample's regex has no end anchor after the host. The allow-list is a security boundary written as a convenience pattern.
4. **Verified fix (C2).**
   - The targets are now `[/^https?:\/\/localhost(?::\d+)?(?:[/?#]|$)/, /^https:\/\/api\.s3t-lab6\.uit\.edu\.vn(?::\d+)?(?:[/?#]|$)/]`.
   - E2E: the lab API and localhost still receive both headers; all three look-alike hosts receive none.
   - Unit: 10 URL cases, including `http://` (downgrade) and a target embedded in a path.

## Failure 4: Claude's fix made LCP, INP and CLS overwrite each other on the pageload span

1. **Prompt issued.** Continuing case 2: put each vital and its budget verdict on the span so dashboards and alerts can use it.
2. **Faulty AI output.** C1 wrote shared keys for every vital:
   ```ts
   const attributes = { 'web_vital.name': metric.name, 'web_vital.rating': metric.rating, 'web_vital.within_budget': withinBudget, … };
   ```
   The E2E check for all three vitals timed out:
   ```
   x Core Web Vitals reach Sentry from a real browser and meet the HW6 targets …
     - Expected  - 2
       -   "LCP",
       -   "INP",
     Timeout 15000ms exceeded while waiting on the predicate
   ```
3. **Root cause.** When the page is hidden while the pageload span is still open, all three vitals go to the *same* root span. Shared keys keep only the last write (CLS). The unit tests had only ever reported one vital per span, so they could not see the collision.
4. **Verified fix (C2).**
   - The keys are namespaced per vital (`web_vital.lcp.within_budget`, `web_vital.inp.rating`, …).
   - New unit test: "LCP, INP and CLS on the same pageload span keep separate verdicts (no overwrite)" expects `[false, true, true]` and values `[3100, 80, 0.02]`.
   - E2E finds all three in the real envelopes.

## Failure 5: the INP check was flaky, missing INP on fast or loaded runs

1. **Prompt issued.** Prove "INP < 200 ms" end to end: interact, hide the page, read INP from Sentry.
2. **Faulty AI output.** C2 test runs at 375 px:
   ```
   Error: vitals seen; spans so far: [… ["Pageload",["browser.web_vital.lcp.value", … "browser.web_vital.cls.value", …]]]
   ```
   No INP, and not even Sentry's own `Click` span. There were two separate problems:
   - `onINP` used web-vitals' default `durationThreshold` of 40 ms, and that click took less.
   - After lowering it to 16 ms, the test still hid the page in the same frame as the click. Even with a two-frame wait, 2 of about 15 full parallel runs failed.
3. **Root cause.** An Event Timing entry is queued only after the next frame is presented, later on a loaded machine. Hiding the page earlier means web-vitals never sees the interaction. A fixed delay only made the race rarer.
4. **Verified fix (C2/C3).**
   - App: `onINP(report, { durationThreshold: 16 })`, so every painted interaction counts.
   - Test: it observes Event Timing itself (same threshold) and hides the page only after an interaction entry exists (`waitForInteractionEntry`).
   - Result: 10 of 10 full parallel runs (36 tests each) passed. The `--repeat-each=8` run of the vitals test passed 16 of 16.

## Failure 6: API drift and a non-existent Playwright option, caught only by the typecheck and lint gates

1. **Prompt issued.** Write the Sentry setup and the E2E assertions for the current libraries (Sentry 11, web-vitals 6, Playwright 1.66, @types/react 19.2).
2. **Faulty AI output.** Claude produced code that `tsc` and ESLint rejected:
   ```
   src/lib/observability.ts: error TS2353: 'sendDefaultPii' does not exist in type 'BrowserOptions'.
   src/lib/observability.test.ts: Property 'navigationId' is missing in type … but required in type 'Metric'.
   e2e/streak.spec.ts(12,62): error TS2353: 'current' does not exist in type '{ checked?: …; pressed?: …; selected?: … }'.
   src/lib/observability.ts: @typescript-eslint/no-deprecated `forceTransaction` is deprecated …
   src/components/ResultForm.tsx: @typescript-eslint/no-deprecated `FormEvent` is deprecated. FormEvent doesn't actually exist.
   ```
   The Playwright one was the dangerous one. At runtime `getByRole('row', { current: true })` silently **ignored** the unknown option and matched every row, so the first E2E run failed for a confusing reason (strict-mode match on 11 rows) rather than the real one. `current` is a Testing Library option, not a Playwright one.
3. **Root cause.** Knowledge of older APIs:
   - `sendDefaultPii` became `dataCollection` in Sentry 11.
   - `forceTransaction` is deprecated under span streaming.
   - web-vitals 6 added `navigationId`.
   - React 19 types replaced `FormEvent` with `SubmitEvent`.
   - The `current` option was borrowed from a different library.
4. **Verified fix (C1/C2).**
   - `dataCollection: { userInfo: false }`, no `forceTransaction` (the span is a root span anyway when none is active), `navigationId` in the test metric, `SubmitEvent<HTMLFormElement>`.
   - The tracked row is located with `tr[aria-current="true"]`, and its row header's accessible name is asserted.
   - This is why the CI pipeline runs `typecheck` and `lint` *before* Playwright: `scripts/ci-contract.test.ts` pins that order.
