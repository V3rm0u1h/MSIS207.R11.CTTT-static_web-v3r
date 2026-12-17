# AI Failure Audit — HW 2

## Project
Full-Stack Esports Fair-Play Appeal Tribunal — Himass & TanVuu Case Study

`LAB4/HW/hw2-appealTribunal`: Vite + React 19 + React Router v7 client, plus
`server/`, an Express 5 REST API. It continues three earlier pieces of work,
none of which was modified:

- `LAB4/EXERCISE/1.2`: nested router layout and `useParams` detail. Here it
  becomes `/dossier/:playerID`.
- `LAB4/EXERCISE/1.3`: context form engine and validators. Here it becomes
  the appeal form, with errors now derived during render.
- `LAB3/HW/pubgArena` `usePubgAirdropTimer`: the zero-drift timer. Here it
  becomes `useAppealSlaTimer()`.

The slide asks for "AI_FAILURE_AUDIT.md". This file is named
`AI_AUDIT_FAILURE2.md`, as the user requested for this homework series.

All code was written with an AI assistant. Each case below is a **real defect
in that AI-generated code or its tests**, found during the work and backed by
the command that exposed it. Problems in the slide contracts themselves are
listed separately under "Specification issues".

How the evidence was produced:

- **Client unit tests:** `npx vitest run` in jsdom, 75 tests at the end.
- **API tests:** `cd server && npm test`, using `node:test` and supertest,
  14 tests.
- **Browser tests:** `npx playwright test --repeat-each=2` in Microsoft
  Edge, 14 tests × 2 runs. The suite runs the real API behind the Vite proxy
  and includes axe WCAG 2.2 AA checks.
- **Mutation checks:** a guard was removed on purpose to confirm that a test
  fails.

| # | Failure | Area | Found by | Status |
| --- | --- | --- | --- | --- |
| 01 | One corrupt dossier crashed the whole layout; per-route error boundary unreachable | Routing / error boundaries | Unit test | Fixed |
| 02 | SLA countdown showed a second that was a full second stale | `useAppealSlaTimer` | Invariant test | Fixed |
| 03 | Timer tests used `setSystemTime` to "advance" time, so no timer ever fired | Timer tests | Test run | Fixed |
| 04 | Stale forum request could end the new forum's loading state; test did not cover it | `useForumMessages` | Mutation check | Fixed |
| 05 | Two smaller test defects: wrong "no alert" assumption; rule tests matched comments | Form tests | Test run | Fixed |

---

## 1. Failure Case 01 — One corrupt record took down the whole tribunal

### AI-generated mistake
`DossierLayout` ran the full record validator over every dossier before
rendering the sidebar:

```jsx
export default function DossierLayout({ dossiers }) {
    const records = assertDossiers(dossiers); // validates EVERY field of EVERY record
```

The `:playerID` route had its own `errorElement`, which was meant to keep the
sidebar on screen when a single dossier fails.

### Why it was incorrect
If one record had a bad `filedAt`, the **layout** threw first. The error went
up to the root boundary, so the sidebar and every healthy dossier
disappeared, and the per-dossier `errorElement` could never be reached. The
test for that boundary failed:

```
× a render error in a dossier hits the route error boundary, not a blank page
TestingLibraryElementError: Unable to find an accessible element with the role "navigation" and name "Player dossiers"
```

### Fix
Validation is now split by responsibility. The layout runs
`assertNavEntries()`, which checks only the `playerID` and `handle` that the
sidebar renders. `DossierDetail` runs `assertDossier()` on its own record
before rendering it, so a bad record throws inside its own route. A second
test still covers a dataset that is invalid as a whole: it goes to the root
boundary.

---

## 2. Failure Case 02 — Countdown display stale by a full second

### AI-generated mistake
`useAppealSlaTimer` was changed from the LAB3 hook's fixed 200 ms polling to
one wake-up per second boundary, `setTimeout(tick, remainingMs % 1000)`. The
display maths was copied unchanged from LAB3, which rounds down:

```js
const total = Math.max(0, Math.floor(ms / SECOND)) * SECOND;
```

### Why it was incorrect
The wake-ups land exactly on multiples of 1000 ms. A value rounded down only
changes 1 ms **after** each multiple, so every wake-up redrew the old second.
At 1500 ms left the clock showed "1s", woke at 1000 ms and showed "1s" again,
then woke at 0. The display lagged a whole second, and showed "1s" while the
true remaining time was under a second. An invariant test caught it: "the
shown second is always ceil(true remaining), and 0s only when expired".

```
× shows 0 seconds only when expired, and the shown second is always ceil(true remaining)
AssertionError: expected 2 to be 3
× formats days/hours/minutes/seconds, rounding a partial second UP
AssertionError: expected 1 to be 2
```

### Fix
`splitDuration` now uses `Math.ceil`, which is normal countdown behaviour.
"1s" shows while 0 < remaining ≤ 1000 ms, and "0s" appears at exactly the
moment `expired` becomes true. The shown second now changes on the boundaries
where the timer wakes. Result: `Tests 10 passed (10)`.

---

## 3. Failure Case 03 — Fake-clock tests that never fired a timer

### AI-generated mistake
The first timer tests "moved time" like this:

```js
act(() => vi.setSystemTime(T0 + t));   // move the wall clock…
act(() => vi.advanceTimersByTime(0));   // …and run only timers due now
```

### Why it was incorrect
`vi.setSystemTime` changes `Date.now()` but **not** the fake-timer queue. A
timer scheduled for "+1000 ms" is still 1000 ms away, so no tick ever ran.
The drift test failed with `expected 60000 to be 50000`. The timer was not
wrong; the test never let it run.

### Fix
The tests now use `vi.advanceTimersByTime(ms)`, which moves both the clock
and the timer queue. The drift test now models a blocked main thread on
purpose: `setSystemTime(+10 s)` (the clock jumps, no timer runs), then one
late tick. The hook reads the clock and shows 49 s. A counter that
decremented once per tick would show 59 s.

---

## 4. Failure Case 04 — Stale forum request could end the current loading state

### AI-generated mistake
`useForumMessages` follows slide 26: `signal.aborted` guards in `try`,
`catch` and `finally`. The only race test switched forums from `himass` to
`tanvuu` and let the **stale** `himass` answer arrive **last**.

### Why it was incorrect
Mutation check: deleting the guard in `finally`
(`if (!controller.signal.aborted) setLoading(false)`) still passed 13/13. In
that ordering `loading` is already false when the stale answer lands, so the
guard is never exercised. In real use the stale answer can arrive **first**.
Without the guard it would end the loading state while the new forum's
request is still in flight, and the panel would show "No messages yet" for a
forum that has not loaded.

### Fix
A new test covers the opposite order: the stale answer arrives first, and
`loading` must stay `true` with `data` still `[]`. With the mutation it fails
(`× a stale answer arriving FIRST…`, `1 failed | 14 passed`), and with the
guard restored all pass. The other mutation, removing the guard before
`setData`, was already caught by the original test.

---

## 5. Failure Case 05 — Smaller test defects

1. **Wrong assumption in the live-validation test.** The test checked "no
   alert anywhere" after correcting the email. But `user.tab()` had moved
   focus through the empty Match ID field, which correctly marked it touched
   and showed "Match ID is required". The test now checks the email field's
   own `aria-invalid` and `aria-describedby`.
2. **Rule tests matched comments.** The "zero `useEffect`" and "no `<div`"
   source checks failed on correct code, because doc comments mention
   "zero-useEffect" and the contract's `<div>`. Comments are now stripped
   before matching, so the checks apply to code only.

---

## Specification issues (slide contracts — not AI failures)

| Slide | Issue | What was done |
| --- | --- | --- |
| 26 vs 27 | The hook fetches `/api/forums/${forumId}/messages`, but the server serves `/api/messages/:forum` | Used the server's real route; noted in the hook's header comment |
| 27 | `{ id: crypto.randomUUID(), ...req.body, timestamp }` spreads the body **after** `id`, so a client can overwrite `id` and add any fields (mass assignment) | Whitelisted `author` and `text`; server fields are set last. Test: "the client cannot choose the id or timestamp, or add fields" |
| 27 | `if (!req.body.text \|\| !req.body.author)` accepts objects and numbers (`{ "$ne": "" }` is truthy) | Kept the 400 but require non-blank strings with length limits; 7 rejection tests |
| 23, 25 | The contracts wrap content in `<div>` (`people-frame`, `field-group`, `data-row`), which conflicts with Project Rule 1 | Uses `<section>` for the frame, `<p>` for the field group and bare `<dt>/<dd>` pairs |
| 24 | The `SimpleForm` half passes `setValues` in the context, while the `FormContext.js` half passes `handleChange` | Exposes a type-checked `handleChange`, never the raw setter |
| 24 | `errors = validateForm(values)` with no touched state shows "required" on a pristine form | Errors are still derived during render, but shown only once a field was left or after a submit attempt |
| 26 | `postMessage` is only a comment ("integrated POST helper → trigger refetch") | Implemented: POST, response check, version bump that triggers the refetch |

## Project Rules check (`LAB4/HW/Project_Rule.md`)

| Rule | Enforcement | Test |
| --- | --- | --- |
| 1 Zero Div-Soup | no `<div>` in any component (contract divs replaced) | source checks in `routes.test.jsx` and `form.test.jsx` (comments stripped) |
| 2 Typeguards | `assertDossier`, `assertNavEntries`, `findDossier` (pattern), `handleChange` field and type checks, response checks in `useForumMessages`, `measureOffset`, server `parseForum` and `parseMessageBody` | "rejects …" tests on the client and the server |
| 3 XSS-safe | text nodes only; the 404 page never echoes the URL id; `javascript:` evidence links rejected | `<img onerror>` in the URL, the statement and a forum message all render as text |
| 4 One-direction mounting | one `createRoot` → `RouterProvider` → layout → `Outlet`; per-dossier state keyed by `playerID` | sidebar order equals data order; switching dossiers starts a clean form |
