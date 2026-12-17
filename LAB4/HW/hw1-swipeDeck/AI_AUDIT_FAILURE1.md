# AI Failure Audit — HW 1

## Project
Full-Stack Interactive Card-Swipe Deck — "Hẹn Hò Nhưng Không Yêu" Edition

`LAB4/HW/hw1-swipeDeck`: Vite + React 19 client, plus `server/`, an Express 5 +
Mongoose 8 API. It continues the LAB3 Situationship Analyzer
(`LAB3/HW/HenHoNhungKhongYeu`). The asymmetric weights ×0.1 / ×50 are copied
from it, and the LAB3 folder itself was not changed.

All code in this homework was written with an AI assistant. The cases below
are **real defects in that AI-generated code or tests**. Each one was found
during the work and is backed by the command that exposed it.

How the evidence was produced:

- **Client unit tests:** `npx vitest run` in jsdom, 90 tests at the end.
- **API tests:** `cd server && npx vitest run`, using supertest and
  mongodb-memory-server against a real `mongod`, 22 tests.
- **Browser tests:** `npx playwright test --repeat-each=3` in Microsoft Edge,
  9 tests × 3 runs. The suite runs the real API on an in-memory MongoDB behind
  the Vite proxy.
- **Mutation checks:** after a fix, the guard was deliberately removed again
  to confirm that a test now fails. A test that still passes against broken
  code is vacuous, and Cases 03 and 04 show this.

| # | Failure | Area | Found by | Status |
| --- | --- | --- | --- | --- |
| 01 | Testing Library cleanup never registered: 13 component tests failed | Test setup | First `vitest run` | Fixed |
| 02 | "Arrow keys do not scroll" e2e test could never fail | Keyboard engine | Review of the test | Removed |
| 03 | API LIFO test passed with the LIFO guard deleted | Persistence (server) | Mutation check | Fixed |
| 04 | Cancelled load still rewrote the session id; its test was vacuous | Persistence (client) | Mutation check | Fixed |
| 05 | Offline e2e blocked the app's own `/src/api/` module | Browser tests | Edge run | Fixed |

---

## 1. Failure Case 01 — Missing Testing Library cleanup

### AI-generated mistake
`src/setupTests.js` only imported `@testing-library/jest-dom/vitest`. Vitest
runs here without `globals: true`, so Testing Library cannot find a global
`afterEach` and never registers its automatic `cleanup()`.

### Why it was incorrect
Each test's rendered deck stayed in `document.body`. The next test found two
or three decks, and every `getByRole` failed:

```
TestingLibraryElementError: Found multiple elements with the role "list" and name "Deck controls"
 Test Files  1 failed | 2 passed (3)
      Tests  13 failed | 47 passed (60)
```

### Fix
```js
// src/setupTests.js
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
afterEach(cleanup);
```
Result: `Tests 60 passed (60)`. The full suite later grew to 90 tests.

---

## 2. Failure Case 02 — A keyboard test that could never fail

### AI-generated mistake
To show that `event.preventDefault()` stops the arrow keys from scrolling, the
AI wrote:

```js
test("the arrow keys do not scroll the page while swiping", async ({ page }) => {
    await page.keyboard.press("ArrowRight");
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
});
```

### Why it was incorrect
The next test in the same file proves the page has **no horizontal overflow**
at 375px. With nothing to scroll sideways, `scrollX` is 0 whether or not
`preventDefault()` runs. The test passed, but it proved nothing.

### Fix
The test was deleted before commit 1 and not replaced with another
scroll-position check. The behaviour that matters, that the key becomes a deck
command and is not also handed to the browser, is covered by unit tests on
`commandForKey()`: auto-repeat, Alt/Meta shortcuts, editable targets and
`defaultPrevented` all return `null`.

---

## 3. Failure Case 03 — Server LIFO test survived its own mutation

### AI-generated mistake
`DELETE /api/sessions/:id/swipes/:seq` must only pop the **top** of the stack.
The test checked only the status code:

```js
await request(app).delete(`${swipesUrl()}/1`).expect(409); // top is seq 2
```

### Why it was incorrect
Mutation check: the guard `if (top.seq !== seq) throw 409` was replaced with
`if (false)`, and the suite still reported `Tests 22 passed (22)`. A second
safety net, `deleteOne({ _id: top._id, seq })`, also produced a 409
("Conflicting undo"), so the test could not tell which guard was working. The
explicit LIFO rule was effectively untested.

### Fix
The test now asserts the specific LIFO error:

```js
const blocked = await request(app).delete(`${swipesUrl()}/1`).expect(409);
expect(blocked.body.error).toBe("Only the top swipe (seq 2) can be undone");
```
Re-running the mutation gives `× only the top swipe can be undone` and
`1 failed | 21 passed`. A second mutation, which removed the POST order check,
fails `rejects an out-of-order seq…`.

---

## 4. Failure Case 04 — Cancelled load had side effects, and its test was vacuous

### AI-generated mistake
`usePersistentDeck` loads in a `useEffect` with an `AbortController`. The first
version checked `signal.aborted` only just before `setLoad(...)`:

```js
const history = await api.fetchSwipes(sessionId, signal);
try {
    initialState = hydrateDeckState(cards, history);
} catch {
    sessionId = api.replaceSessionId();       // writes localStorage
    ...
}
if (signal.aborted) return;                   // too late
setLoad({ status: "online", ... });
```

The Strict Mode test made the first (cancelled) attempt answer last with a
different deck, then checked the card on screen.

### Why it was incorrect
1. **The test was vacuous.** Mutation check: with the guard deleted, the test
   still passed (`Tests 8 passed (8)`). Both Strict Mode attempts carry
   `attempt: 0`, so `<SwipeDeck key={load.attempt}>` was not remounted. The
   deck kept its first `useState` initialiser and hid the stale `setLoad`.
2. **It hid a real bug.** A cancelled attempt that found a mismatching history
   still called `replaceSessionId()`, which overwrites the saved session id in
   `localStorage`. The guard came after that side effect.

### Fix
The guard moved to right after the last `await`, before any side effect:

```js
const history = await api.fetchSwipes(sessionId, signal);
if (signal.aborted) return;
```
There are two new tests, each observing something the remount cannot hide:
the late failure of the cancelled attempt must not show the **Offline**
banner, and the cancelled attempt must **not** call `replaceSessionId`.
Mutation check with both guards removed:
`× … does not switch to offline`, `× … has no side effects` and
`2 failed | 7 passed`.

---

## 5. Failure Case 05 — Offline e2e blocked the app's own source module

### AI-generated mistake
```js
await page.route("**/api/**", (route) => route.abort());
```

### Why it was incorrect
Under the Vite dev server, source files are served by URL. The glob also
matched `/src/api/deckApi.js`, so the app's module graph failed to load and
`<main>` stayed empty. The test failed with
`getByText(/Offline/) … element(s) not found`. The "offline mode" under test
never ran.

### Fix
Match on the path, not a glob:
```js
await page.route((url) => url.pathname.startsWith("/api/"), (route) => route.abort());
```
Result: `27 passed` with `--repeat-each=3`.

---

## Project Rules check (`LAB4/HW/Project_Rule.md`)

| Rule | How it is enforced | Test |
| --- | --- | --- |
| 1 Zero Div-Soup | `article/section/header/menu/dl/ol` only | source has no `<div`, and the rendered tree has no `div` |
| 2 Typeguards | `assertCard/assertDeck/assertDirection`, the reducer rejects unknown actions, API responses are checked in `deckApi.js`, and the server's `parseSwipeBody` rejects extra fields and `$` operators | `deck.test.js`, `api.test.js` "validation" |
| 3 XSS-safe | text nodes only, never `innerHTML` or `dangerouslySetInnerHTML` | `<img onerror>` payload renders as text, no `<img>` created |
| 4 One-direction mounting | one `createRoot` and a top-down tree; the history list is derived from the stack, so DOM order follows data order | controls / history order tests |

## Specification notes (not AI failures)
- The slide asks for "purely derived state". The only stored deck state is
  the queue and the undo stack, and every score figure comes from
  `deriveScore(undoStack)`. The announcement text is UI state and is not
  derived.
- Offline fallback, the resync button and the session reset were added by the
  AI. The slide asks only for "persistence".
