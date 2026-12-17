# AI Failure Audit — HW: Hẹn Hò Nhưng Không Yêu (Situationship Analyzer)

This audit lists the defects found in the AI-assisted work on the Situationship
Analyzer, PRD 1 to PRD 4: the deterministic FSM, asymmetric effort scoring with
a derived red flag, the ghosting timeout with `AbortController` cleanup, and the
accessible responsive UI.

The evidence comes from the Vitest runs (jsdom), the Playwright runs (Microsoft
Edge at 375, 768 and 1280 px, plus axe), screenshots at 375 px and 1280 px, and a
mutation check of the async-cleanup tests run after PRD 4.

Commits: `923a74f` (PRD 1), `bc6b070` (PRD 2), `9aaefad` (PRD 3), `ede2390` (PRD 4).

| # | Failure | Type | Where we met it | Status |
| --- | --- | --- | --- | --- |
| 1 | `new URL(..., import.meta.url)` failed under Vitest, so the PRD 1 suite ran 0 tests | Faulty test setup | PRD 1, Vitest | Fixed |
| 2 | Fake-timer tests advanced timers with synchronous `act`, which does not run pending promise callbacks | Faulty async test | PRD 3, Vitest | Fixed |
| 3 | The AI wrote a keyboard unit test that checked nearly nothing, then based two fixes on wrong jsdom assumptions | Weak test, wrong assumptions | PRD 4, Vitest | Rewritten |
| 4 | A browser keyboard test passed for the wrong reason: the focus landed on a different button than the comment said | Faulty browser test | PRD 4, Playwright | Fixed |
| 5 | The red-flag card left an empty grid cell at desktop width | Layout bug no test caught | PRD 4, screenshot | Fixed |
| 6 | The "stale result" guard in the response check is unreachable: a mutation that removed it survived | Defensive code no test can observe | Mutation check | Documented |
| 7 | Leftover code and a temp file: an unused `useId`, and a stray `/tmp` file from a shell command | Code hygiene | PRD 4, self-review | Removed |
| 8 | The PRD text conflicts with itself in five places (see the spec issues section) | Spec issues | PRD 1 to PRD 4 | Deviations documented |
| 9 | A controlled numeric input that rejects `""` cannot be cleared with Backspace | Known UX limitation | PRD 2, design | Open |

---

## Failure 1 — `import.meta.url` Was Not a File URL in Vitest

### Description

The PRD 1 source-rule tests read the component's source code to check four
things: no `<div>`, no `innerHTML`, no `push`/`splice`, and exactly one
`useState(initialPhase)`. The AI loaded the file this way:

```js
const SOURCE = readFileSync(new URL('./SituationshipAnalyzer.jsx', import.meta.url), 'utf8');
```

That works in plain Node. Vitest transforms the module, so `import.meta.url` is
not a `file:` URL there. The whole suite stopped before any test ran.

### Where we met it

This was the first `npx vitest run` of PRD 1:

```
FAIL  src/components/SituationshipAnalyzer.test.jsx
TypeError: The URL must be of scheme file
Test Files  1 failed (1)
     Tests  no tests
```

### Solution

```js
const SOURCE = readFileSync(resolve(process.cwd(), 'src/components/SituationshipAnalyzer.jsx'), 'utf8');
```

The rerun passed 19 of 19 tests.

**Lesson:** a suite that reports "no tests" has not passed. Check the test count,
not just the absence of red.

---

## Failure 2 — Synchronous `act` Did Not Run the Response Check's Promise

### Description

PRD 3's mutual response runs `checkMutualResponse(signal)`. That promise
resolves from a `setTimeout`, and its `.then` moves the FSM to `OFFICIAL_LOVE`.
The AI's fake-timer helper was:

```js
const advance = (ms) => act(() => { vi.advanceTimersByTime(ms); });
```

Advancing the timers settled the promise, but its `.then` callback is a
microtask. A synchronous `act` returns before that microtask runs, so the
phase never changed while the test was looking.

### Where we met it

PRD 3, the first run of the new suite:

```
× mutual response cancels the timer and confirms commitment
× a second click during the check does not start another check
AssertionError: expected 'DATING_NO_LOVE' to be 'OFFICIAL_LOVE'
Tests  2 failed | 37 passed (39)
```

The code was correct. The real browser confirmed it later: the Playwright flow
reached `OFFICIAL_LOVE` after the click.

### Solution

The helper now uses an async `act`, and every call site awaits it:

```js
// Async act also flushes the promise callbacks of the response check.
const advance = (ms) => act(async () => { vi.advanceTimersByTime(ms); });
```

The run went to 39 of 39.

**Lesson:** when a timer feeds a promise, the test has to flush both the timer
queue and the microtask queue.

---

## Failure 3 — A Keyboard Test That Checked Nearly Nothing, Then Wrong jsdom Assumptions

### Description

The AI's first PRD 4 keyboard unit test pressed Tab three times. It left
guesses in the comments (`// first transition button?`), and then gave up on
the tab order by calling `.focus()` directly:

```js
await user.tab(); // My tries
await user.tab(); // Rival tries
await user.tab(); // first transition button? (order follows DOM)
// Phase controls come before the form in the DOM, so restart and walk to them.
screen.getByRole('button', { name: EXIT }).focus();
...
expect(document.activeElement).not.toBe(document.body);
```

The test passed, but it checked neither the focus order nor any keyboard input.
The comments on the first two lines were also wrong, because the buttons come
first in the DOM.

The rewrite asserts the real order: Confirm, Exit, My tries. Two more wrong
assumptions surfaced along the way:

1. `{ArrowUp}` does not step a number input in jsdom:
   `expected '100' to be '101'`.
2. user-event's Tab selects the input's text, so typing replaces the value
   instead of appending: `expected '5' to be '1005'`.

### Solution

The final test asserts the focus order, types into the focused input, checks
the derived impact (`5 × 0.1 = 0.5`), and drives Exit with Enter and Reset with
Space. Visible focus and arrow keys are checked in Edge, where they actually
work (Failure 4).

**Lesson:** a test that passes but asserts nothing is worse than no test,
because it looks like coverage. And before writing an expectation, check what
the test environment really does.

---

## Failure 4 — A Browser Test That Passed for the Wrong Reason

### Description

The Playwright focus test tabs four times (Confirm, Exit, My tries, Rival
tries) and checks a 3 px outline on each element. Then it was meant to go back
to the Exit button:

```js
await page.keyboard.press("Shift+Tab");
await page.keyboard.press("Shift+Tab");
await page.keyboard.press("Shift+Tab");
await page.keyboard.press("Enter"); // Exit (second button)
await expect(page.getByLabel("Current status")).not.toHaveText("DATING_NO_LOVE");
```

Three Shift+Tabs from Rival tries land on Confirm, not Exit. Enter therefore
started the mutual response, which moved the phase to `OFFICIAL_LOVE`. The
negative assertion (`not.toHaveText`) accepted that, and it would also have
accepted the ghosting timeout. So the test passed while the comment and the
behaviour disagreed.

### Where we met it

PRD 4, self-review of the passing test, by counting the focus order by hand.

### Solution

The test now presses Shift+Tab twice, asserts which button has focus, and
checks the exact result:

```js
await expect(page.getByRole("button", { name: EXIT })).toBeFocused();
await page.keyboard.press("Enter");
await expect(page.getByLabel("Current status")).toHaveText("GHOSTED_EXIT");
```

**Lesson:** negative assertions such as "is not X" can be satisfied by the
wrong path. Assert the exact state you expect.

---

## Failure 5 — Empty Grid Cell at Desktop Width

### Description

At 48 rem and wider, the analyzer switches to a 2-column grid. The header and
the signal log spanned both columns. Section C (the red-flag warning) took one
cell and left an empty cell next to it, at the most prominent place on the page.
At the same time the phase card stretched to the height of the effort card.
Every unit test, the axe scans and the "no horizontal overflow" checks passed.
None of them look at the layout.

### Where we met it

PRD 4, the 1280 px screenshot taken before the commit. The 375 px screenshot
was fine because the layout is one column there.

### Solution

Section C got a `situationship__flag` class and now spans both columns:

```css
@media (min-width: 48rem) {
  .situationship > header,
  .situationship__flag,
  .situationship__log { grid-column: 1 / -1; }
}
```

All 6 Edge tests and 45 unit tests passed again.

**Lesson:** automated checks prove the layout does not break. Only looking at
it shows whether it looks right.

---

## Failure 6 — The Stale-Result Guard Cannot Be Observed (Mutation Check)

### Description

After PRD 4, the AI broke the component on purpose in five ways and checked
whether the test suite noticed:

| Mutation | Tests that failed |
| --- | --- |
| M1: remove `controller.abort()` from the effect cleanup | 2 (exit aborts a pending check; unmount aborts a pending check) |
| M2: remove `clearTimeout` from the ghosting-timer cleanup | 5 (mutual response, exit, phase switch, unmount, Strict Mode) |
| M3: remove the `if (!controller.signal.aborted)` guard before `onMutualResponse()` | **0: survived** |
| M4: stop resetting `responseCheckId` on a transition | 3 (full cycle, signal order, re-entering `DATING_NO_LOVE` after exit) |
| M5: replace the spread with `prev.push(signal); return prev;` | 2 (source rule; Strict Mode, where the updater runs twice and logs a duplicate signal) |

M3 survived for a structural reason. `checkMutualResponse` already **rejects**
with an `AbortError` when its signal aborts, and it clears its own timer.
A promise that has been aborted therefore never reaches `.then(...)`, and the
guard can never run. It is still in the code as defence in depth: if someone
later swaps in an operation that ignores `signal`, a stale result still cannot
overwrite the FSM. No test can prove that today.

M4 matters for the spec. `responseCheckId` lives next to `phase`. If it were
not cleared on every transition, re-entering `DATING_NO_LOVE` after
"Dừng Lại" would start an old response check instead of a fresh ghosting
timer. The AI spotted this risk while designing PRD 3, before any test failed.
The test "exit aborts a pending response check…" now covers it.

**Lesson:** a mutation that survives either reveals a missing test or code that
cannot be reached. In this case it is the second; the guard is kept and labelled
as unobservable.

---

## Failure 7 — Leftover Code and a Stray Temp File

1. **Unused `useId`.** The PRD 4 rewrite added `timerStatusId = useId()` and set
   it as the id of the timer status line, but nothing referenced it. It was
   removed before the commit.
2. **Stray `/tmp` file.** One shell command during PRD 4 began with
   `head -n 294 … > /tmp/hh_head.jsx`, left over from an abandoned approach.
   The real edit was done with a Python script. The file sat in Git Bash's
   `/tmp`, outside the repository and outside the session scratchpad. It was
   found and deleted while writing this audit. It never reached a commit.

**Lesson:** read the full diff (and every command you run) before you commit.
Leftovers from abandoned approaches are easy to miss.

---

## Spec Issues (Failure 8) — Where the PRDs Disagree with Themselves

| # | PRD text | Problem | What was implemented |
| --- | --- | --- | --- |
| S1 | Each PRD says `git add src/components/SituationshipAnalyzer.jsx` only | The project did not exist yet, so the first commit needed `package.json`, Vite/Playwright config, `index.html`, `main.jsx` and `App.jsx`. Tests and CSS also need committing. | Commit 1 includes the scaffold. Every commit includes its tests; PRD 4 adds `SituationshipAnalyzer.css` and `e2e/analyzer.spec.js`. Same commit messages as the PRDs. |
| S2 | PRD 3 sample: `setTimeout(() => setPhase('GHOSTED_EXIT'))`, deps `[phase]` | Calling `setPhase` directly skips the FSM table and the immutable log from PRD 1. The deps also leave out the response-check state that PRD 3 itself requires. | A system action `GHOSTING_TIMEOUT` was added to the table (hidden from the buttons). It is logged with actor `SYSTEM`. The deps are `[phase, responseCheckId, ghostingTimeoutMs, responseCheckMs]`, and `useEffectEvent` reads the latest render without stale closures. |
| S3 | PRD 1 "Confirm mutual commitment" and PRD 3 "Respond / Mutual Response" | Two buttons for the same transition. | One button: "Mutual Response — confirm commitment". It cancels the ghosting timer, runs the abortable check (800 ms) and then confirms. "End interaction" became "Dừng Lại — Unbind & Free Memory". |
| S4 | Initial phase `DATING_NO_LOVE` plus a 5 s ghost timer | The PRD 2 red flag is visible for only 5 s after load before the app ghosts itself. | Kept as specified. A visible (and polite live) line explains: "Ghosting timer running: respond within 5 seconds." |
| S5 | PRD 3.3 asks to "pass its signal to supported asynchronous operations" with no backend | There is nothing to fetch. | A local `checkMutualResponse(signal, ms)` that rejects with `AbortError` and clears its timer when aborted, as PRD 3 allows ("a local asynchronous operation is sufficient"). |

---

## Known Limitation (Failure 9) — The Effort Inputs Cannot Be Emptied

PRD 2 says invalid input must be rejected and the score must stay on the
latest valid value. The inputs are controlled numbers, so an empty string is
rejected too. In practice, deleting the last digit with Backspace snaps the
field back to its previous value. Selecting the text and typing over it works,
and so do the browser's spin buttons and arrow keys. Fixing this properly needs
a separate draft-text state for each input plus an inline error message. That
was left out to keep PRD 2's rule of no extra state. It is still **open**.

---

## Final Verification (after PRD 4)

- `npm test`: 45 of 45 Vitest tests pass.
- `npm run test:e2e`: 6 of 6 Edge tests pass. These cover axe with 0
  violations and no horizontal overflow at 375, 768 and 1280 px; the full flow
  (red flag, 5 s ghosting, reset, mutual response, and that the cancelled timer
  never fires); exit aborting a pending check; and a visible 3 px focus outline
  plus keyboard operation. No console errors or warnings.
- `npm run build`: succeeds.
- Mutation check: 4 of 5 mutations are caught. The survivor (M3) is explained
  in Failure 6.
