# AI_AUDIT_FAILURE_3 — LAB6 Exercise 3 (AGENTS.md, CI gates, Sprint 3 audit agent)

Real failures from the AI agent (Claude) while building `LAB6/EXERCISE/ex3`. Every one was caught by a gate this exercise adds (Vitest, ESLint, Playwright) or by a live run. Every case uses the 4-part post-mortem from the slides.

Commits: `feat(lab6-ex3): AGENTS.md contract and CI verification gates (3.1)`, `feat(lab6-ex3): Sprint 3 audit MCP server …`, and `feat(lab6-ex3): Playwright MCP snapshot audit of the Sprint 1 feed …` (the commit that adds this file).

---

## Case 1: Planted "secrets" that no detector could ever match

1. **Prompt issued.** Sprint 3: "Intentional Defect Detection: successfully detect a deliberately planted secret … returning structured JSON-RPC errors with isError: true."
2. **Faulty AI output.**
   ```ts
   aws: ['AKIA', 'Q3EXAMPLEZ7K4PL2M'].join(''),               // 4 + 17 chars
   google: ['AIza', 'SyD-planted-0123456789abcdefghijklmn'].join(''), // 4 + 36 chars
   ```
   Vitest: `expected [] to deeply equal [['aws-access-key-id', 1], ['google-api-key', 2]]`, and the MCP test `planted secret -> isError: true` got `isError: false`.
3. **Root cause.** The model hand-typed "realistic" keys without counting characters. AWS key ids are exactly `AKIA` + 16 and Google keys are `AIza` + 35. The detector was right and the planted data was wrong. Without the test, the demo would have "passed" by finding nothing. The same run also exposed two wrong expectations in my own test: a `sk_live_` literal is reported as `stripe-live-key` (the provider rule wins over the generic one), and findings on the same line sort by severity.
4. **Verified fix.** The lengths were corrected, and `node -e` confirms 20 and 35 characters. Expectations now match the detector's documented precedence. `envLeaks.test.ts` and `server.test.ts` are green, and `server.test.ts` also checks that no raw planted value ever appears on the wire. The fixture secrets stay runtime-assembled, so no key literal is committed (Sprint 3 commit).

## Case 2: Static WCAG rule disproved by the live accessibility tree

1. **Prompt issued.** Sprint 3: "`audit_wcag_buttons`: scans frontend component code to ensure all interactive elements use semantic `<button>` with proper aria attributes", then "execute a Playwright MCP snapshot audit … to verify live DOM accessibility."
2. **Faulty AI output.**
   ```ts
   if (tag === 'input' && ['button', 'submit', 'reset'].includes(type) && !value && !ariaLabel)
     push('button-missing-accessible-name', ...);
   ```
   The planted fixture's `<input type="submit" />` was reported as a defect. The Playwright negative control showed the live tree exposes it as `- button "Submit" [ref=e5]`: browsers give submit/reset inputs a default name, so the static tool had a false positive.
3. **Root cause.** The model applied a generic "no value means no name" heuristic from memory instead of the HTML-AAM rule, where only `type="button"` has no default label. Static analysis was trusted over the runtime tree.
4. **Verified fix.** In `wcagButtons.ts`, only `<input type="button">` without value or aria-label is flagged. A bug-reproduction test came first, per AGENTS.md: `regression: <input type="submit"> without value is not flagged` asserts that only the `type="button"` input in `<form><input type="submit"><input type="reset"><input type="button"></form>` is reported (at 1:48; my first expectation said 1:46, a miscount the test caught). The planted fixture now uses a truly nameless `<input type="button" />` (commit adding this file).

## Case 3: Assuming `locator.ariaSnapshot()` equals the MCP `browser_snapshot` format

1. **Prompt issued.** Sprint 3 / Exercise 2.2: "extract structured accessibility trees via browser_snapshot". My sub-step: add a negative control that proves the snapshot auditor fails on a broken page.
2. **Faulty AI output.**
   ```ts
   const findings = auditSnapshot(await page.locator('body').ariaSnapshot(), ...);
   ```
   Playwright: `Expected - 2 / Received + 0`. The `possible-clickable-generic` finding for the planted `<div onclick>Like</div>` was missing.
3. **Root cause.** The default `ariaSnapshot()` format collapses `generic` nodes and omits refs. Playwright MCP returns the AI format (`- generic [ref=e6]: Like`). The model assumed the two formats were identical, so the negative control would have under-reported real defects.
4. **Verified fix.** `ariaSnapshot({ mode: 'ai' })` now matches the MCP output, which I confirmed against the error-context snapshot. The control asserts the exact list: two unnamed buttons, the clickable generic "Like", and the h1→h3 skip. `npx playwright test` reports 2 passed (commit adding this file).

## Case 4: Sentinel values and void one-liners rejected by the lint gate

1. **Prompt issued.** Exercise 3.1: "Linting: enforce formatting and security boundaries via ESLint", with `--max-warnings=0` and strictTypeChecked.
2. **Faulty AI output.**
   ```ts
   return { info: (m, d) => emit('info', m, d), ... };          // log.ts
   let consoleCounts = { errors: -1, warnings: -1 };           // runFeedAudit.ts
   ```
   `npm run lint` failed with 5× `@typescript-eslint/no-confusing-void-expression` and `no-useless-assignment`. The "fix" (`let consoleCounts … | undefined` plus a later `if (!consoleCounts)`) then failed with `no-unnecessary-condition`.
3. **Root cause.** The model reached for a sentinel (`-1`) to mean "never inspected". That value could leak into a report as a fake count. The second attempt guarded a state that control flow already ruled out. Both are plausible-looking AI patterns that a strict linter rejects.
4. **Verified fix.** The logger uses block-bodied arrows (`eslint --fix`). The browser walk is now `walkFeed()`, which **returns** the console counts, assigned inside `try/finally` that always closes the MCP client. No sentinel is left. `npm run lint` passes with 0 problems, and the e2e asserts `console` equals `{ errors: 0, warnings: 0 }` (commit adding this file).

## Case 5: Non-UTF-8 write truncated a tracked file

1. **Prompt issued.** "Save the working log / update documentation." My sub-step: append the Sprint 3 section to `ex3/README.md` with a small Python edit.
2. **Faulty AI output.** `open(p, 'w', newline='').write(s)` with the platform default encoding (cp1252) raised `UnicodeEncodeError: 'charmap' codec can't encode character '\u2192'` *after* `open(..., 'w')` had already truncated the file. `git diff --stat` showed `README.md | 28 ----`, a 0-byte README.
3. **Root cause.** The model assumed UTF-8 is the default everywhere. On this Windows machine Python's default is cp1252, and the file opens for writing (truncating it) before encoding fails.
4. **Verified fix.** I restored the file from Git (`git checkout -- README.md`) and redid the edit with `encoding='utf8'` / `PYTHONUTF8=1`. Then I grepped every ex2/ex3 source and doc for mojibake (`â€`, `Ã`): no matches, and `→` is intact in `ex2/src/agent/report.ts`. No broken file was committed.

## Case 6: Race that only the CI runner exposed (auth not settled)

1. **Prompt issued.** Exercise 3.1, "Playwright E2E Suite: automated headless browser verification across core application user flows", which runs in GitHub Actions.
2. **Faulty AI output.**
   ```ts
   await call('browser_wait_for', { text: 'Audit Poster', time: 20 });
   const signedOut = await capture('1. signed out: feed + stories');
   await call('browser_click', { target: findRef(signedOut, 'button', 'Sign in'), ... });
   ```
   It passed locally 3 times. GitHub Actions run 50256624831 (commit 255b5fe, job `e2e`) failed with `TypeError: No button named Sign in in the snapshot` at `snapshotAudit.ts:110`.
3. **Root cause.** The model waited for the wrong signal. The seeded post arrives from the API and can render while ex0 still shows `<p role="status">Checking session…</p>`. The Sign in button only exists once Firebase auth resolves, and on the slower runner the snapshot landed in that window. The local machine always resolved auth first, so the race stayed hidden. The CI gate exists for exactly this kind of failure.
4. **Verified fix.** New `authSettled(yaml)` in `snapshotAudit.ts`: false while "Checking session…" is shown, true once Sign in or Sign out exists. The runner polls `browser_snapshot` until it settles, waiting at most 30 s and then failing with a clear message. Regression tests in `snapshotAudit.test.ts › auth settle (CI race regression)` use the captured loading shape and assert that `findRef('Sign in')` throws on it. Local results: `npx playwright test` 2 passed, vitest 33 passed. The workflow actions were also bumped to their current majors (checkout v7, setup-node v7, setup-java v6, upload-artifact v7) after the Node 20 deprecation annotations on the same run (commit `72471f0`). GitHub Actions run 50257176842 on `72471f0`: job `verify` passed, job `e2e` passed (`2 passed (46.8s)`), with no deprecation annotations.
