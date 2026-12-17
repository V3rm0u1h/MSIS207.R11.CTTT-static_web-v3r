# AI Failure Audit — LAB5 HW 1

## Project
#JusticeForHimassTanVuu Telemetry Reels Platform:
`LAB5/HW/hw1-telemetryReels`.

- **Client:** Vite + React 19.
- **API:** `server/`, Express 5 + Mongoose 8.

It continues `LAB5/EXERCISE/ex1` (Sprint 2 reels and `$inc` endorse), which was
copied and not modified. It follows the code contracts on slides 23, 24 and
25.

All code was written with an AI assistant. Each case below is a **real
defect in that AI-generated code, its tests or its tooling**, found during the
work and backed by the command that exposed it. Problems in the slide
contracts themselves are listed separately under "Specification issues".

How the evidence was produced:

- **API tests:** `cd server && npm test` (Jest, supertest and
  mongodb-memory-server). 24 tests at the end.
- **Client tests:** `npx vitest run` (jsdom). 32 tests at the end.
- **Browser tests:** `npx playwright test`. 5 tests run in the installed
  Microsoft Edge at 375 px, against the real API behind the Vite proxy, with
  axe WCAG 2.2 AA scans.
- **Mutation checks:** a guard was removed on purpose to confirm that a test
  fails.

| # | Failure | Area | Found by | Status |
| --- | --- | --- | --- | --- |
| 01 | The unique-index startup race was untested; removing the guard left every test green | `connectDB` / `AppealSignature` | Mutation check | Fixed (new test) |
| 02 | An AI edit script truncated `reels.css` to 0 bytes | Tooling | `wc -c` after a crash | Recovered from git |
| 03 | The Pagination labels failed WCAG 2.5.3 ("Label in Name"); the AI copied them from ex1 unchecked | Accessibility | axe in Edge | Fixed |
| 04 | The HUD overlapped the header controls on a 375 px phone | Layout | Screenshot review | Fixed |
| 05 | Three test defects: rule checks matched comments, a case test that could not fail cleanly, and axe sampling during the theme fade | Tests | Test runs | Fixed |

---

## 1. Failure Case 01 — Unique-index race that no test could see

### AI-generated mistake
The idempotent endorse relies entirely on the compound unique index
`{ reelId: 1, voterHash: 1 }`. Mongoose builds indexes in the background
(`autoIndex`), so the AI added `await AppealSignature.init()` inside
`connectDB()`. That way the API never serves a PATCH before the index exists.
The first test suite, written by the AI, never checked this. When the line
was removed on purpose, every test still passed:

```
$ sed -i 's/^  await Promise.all(\[AppealSignature.init(), .../  \/\/ removed/' src/config/db.js
$ npx jest --runInBand
Tests:       23 passed, 23 total
```

### Why it was incorrect
In the tests, the index existed "by luck": the first `beforeAll` connected
and the index build finished long before the concurrency tests ran. In
production, the window right after start-up is real. During that window,
two simultaneous PATCHes from the same voter can both insert a signature and
both run `$inc`, which counts that voter twice. The guard against exactly
that was unprotected.

### Fix
A new test drops the database and reconnects. It then checks the indexes
**immediately** after `connectDB()` resolves:

```
connectDB resolves only once the unique index really exists (no startup race)
```

With the `init()` line removed, the test now fails
(`Tests: 1 failed, 23 passed, 24 total`). With the line restored, all 24 pass.

---

## 2. Failure Case 02 — An edit script that erased a stylesheet

### AI-generated mistake
To add the HUD styles, the AI ran an inline Python script:
`open(p, 'w').write(s)`, where `s` contained a `⚠` character. Python on this
Windows machine defaults to the cp1252 encoding:

```
UnicodeEncodeError: 'charmap' codec can't encode character '\u26a0' in position 8311
$ wc -c src/styles/reels.css
0 src/styles/reels.css
```

### Why it was incorrect
`open(..., 'w')` truncates the file **before** `write()` runs. The encoding
error therefore left an empty file: all 314 lines of the Sprint 2 scroll-snap
and ticker CSS were gone. The script reported an error, but did not say the
file had already been emptied.

### Fix
The file had been committed in the previous step, so
`git checkout -- src/styles/reels.css` restored it. Every later script runs
with `PYTHONUTF8=1` and explicit `encoding='utf-8'`, and the CSS uses the
escape `"\26A0"` instead of a raw glyph. **Lesson:** commit before running a
scripted rewrite, and check the file size afterwards.

---

## 3. Failure Case 03 — Accessible names that did not match the visible text

### AI-generated mistake
The Pagination component was copied unchanged from ex1:

```jsx
<button aria-label="Previous page">‹ Prev</button>
```

### Why it was incorrect
WCAG 2.5.3 (Label in Name) requires the visible text to be part of the
accessible name. A speech-input user who says "click Prev" cannot activate a
button named "Previous page". axe-core in Edge flagged it as **serious**:

```
"id": "label-content-name-mismatch" … "html": "<button … aria-label=\"Previous page\">‹ Prev</button>"
```

The earlier ex1 sprint had only scanned the Reels view, so the paginated
archive was never scanned.

### Fix
`aria-label` is removed. The visible text is the name ("Previous" / "Next"),
and the arrows are `aria-hidden`. The archive is now scanned by axe in the
e2e suite, and it reports 0 violations.

---

## 4. Failure Case 04 — HUD placed under the overlaid header

### AI-generated mistake
The HUD was positioned with `top: 6.5rem`. That value was picked for a
one-row header.

### Why it was incorrect
At 375 px, the header wraps to about 190 px (title, three tabs, Theme). The
HUD title and its first rows were drawn underneath the "Reels" and "Theme"
buttons. The DOM tests and axe both passed, because nothing in them measures
overlap. The defect was only visible in a screenshot taken during review.

### Fix
The HUD now uses `top: max(13rem, 35%)`, which places it below the wrapped
header on phones and keeps it in the upper third on tall screens. A second
screenshot confirmed the fix.

---

## 5. Failure Case 05 — Test defects

1. **Rule checks matched comments.** The "no `useEffect` in EvidenceGrid" and
   "no `innerHTML`" source checks failed on correct code, because doc
   comments say "no useEffect" and "no innerHTML". Comments are now stripped
   before matching (`code()` helper in `App.test.jsx`).
2. **A case-file test that could not fail cleanly.** The first version used
   `findByRole(...).catch(() => null)` followed by `expect(...).not.toBeUndefined()`,
   which always passes. It also used `getByText(a) ?? getByText(b)`, but
   `getByText` throws rather than returning `null`. That version failed with
   "multiple elements" for an unrelated reason. It was replaced with exact
   assertions on each entry's `<time datetime>` and the `data-ban` marker.
3. **axe sampled a colour mid-transition.** After clicking Theme, axe reported
   a contrast of **1.2:1** (`#5f6368` on `#6e6f72`). `#6e6f72` is neither
   theme's background: it is a frame of the 0.2 s background fade. The test
   now waits for `#root` to reach the light background `rgb(247, 247, 248)`
   before scanning. The real contrast passes.

### Mutation checks that the final suites catch

| Guard removed on purpose | Result |
| --- | --- |
| `await AppealSignature.init()` in `connectDB` | caught after Case 01 (`1 failed`) |
| compensating `deleteOne` when `$inc` fails | `1 failed, 22 passed` |
| `controllerRef.current?.abort()` before a filter refresh | `× a newer filter aborts the older refresh` |
| `if (inFlight.current) return;` in `useEndorsement` | `× a double click inside one frame sends a single PATCH` |
| `video.muted = true` in the autoplay `catch` | `× traps an autoplay rejection` |

---

## Specification issues (slide contracts and brief — not AI failures)

| Source | Issue | What was done |
| --- | --- | --- |
| Slide 25 | The route has only `$inc`, with no idempotency, so one user can endorse without limit. This contradicts HW1's "idempotent PATCH … 409 on E11000" | Kept the exact `findByIdAndUpdate(id, { $inc }, { new, runValidators })` call, but gated it behind the `AppealSignature` insert. A duplicate returns 409 `DUPLICATE_SIGNATURE` |
| Slide 25 | The model uses ESM `import`/`export`, while the inherited ex1 API is CommonJS | Kept CommonJS; same schema contract |
| Slide 25 | The model has no field to filter on ("player tags and tournament stages") and no `syncOffsetMs` for the HUD | Added `playerTag` and `stage` (enums), `syncOffsetMs`, and an index on `{ playerTag, stage }` |
| Slide 24 | `setMuted(true)` assumes a `useState` copy of the muted flag | `muted` is read from the `<video>` element (`useSyncExternalStore`); the catch sets `video.muted = true` |
| Slide 24 | `aria-label="Toggle reel playback"` gives every reel's button the same name | Kept the contract label and added `aria-describedby` → the reel title |
| Slide 23 | `<div className="evidence-grid">` conflicts with Project Rule 1 | Uses a `<ul>` of `<li>` cards inside the archive `<section>` |
| Brief | "Grounded esports case data" exists, but there is no verified handcam footage or telemetry for the matches | The timeline is sourced (Inven Global ×3, Sports Kyunghyang), and disagreements between sources are listed. Reels use CC0 stand-in videos, and telemetry is marked "sample values" in the UI |
| Brief | "Code Contract reference → Part 2, Slide 30" was not among the slides provided (23–27) | Followed slides 23–25 for the parts HW1 covers |

## Project Rules check (`LAB5/HW/Project_Rule.md`)

| Rule | Enforcement | Test |
| --- | --- | --- |
| 1 Zero Div-Soup | The shell `<div>` was removed (theme and view moved to `<html>` per slide 23). HUD rows are bare `<dt>/<dd>`, and filters are `<fieldset>`s inside `<search>` | Source checks plus "rendered app/card contains no div" |
| 2 Typeguards | `assertTelemetry`, `assertClip`, the `FilterBar` handler, client `toReel`/`assertCaseFile`, server `assertCaseFile`, filter and voter-id validation (400) | "Rule 2 …" tests on the client and the server |
| 3 XSS-safe | Text nodes only; links limited to http(s) (and https for sources) | `<img onerror>` in a title and in the case summary renders as text |
| 4 One-direction mounting | One list in context → derived `selectFiltered` → cards keyed by `_id` | DOM order equals data order; the card's child order is fixed |
