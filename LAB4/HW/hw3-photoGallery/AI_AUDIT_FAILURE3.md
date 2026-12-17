# AI Failure Audit — HW 3

## Project
Homework 3 — `PhotoGalleryLayout.jsx` and a native HTML5 `<dialog>` modal:
upgrading `useSearchParams` and WCAG 2.2 AA focus management.

`LAB4/HW/hw3-photoGallery` (Vite + React 19 + React Router v7). It is a
fictional PUBG Vietnam Championship gallery whose photos are SVGs generated
by `scripts/generate-photos.mjs`. The router layout follows the same pattern
as `LAB4/EXERCISE/1.2` and HW2; neither of those folders was modified.

All code was written with an AI assistant. The cases below are **real defects
in that AI-generated code**, each found during the work and backed by the
failing test that exposed it. Problems in the slide's code contract are kept
apart under "Specification issues".

How the evidence was produced:

- **Unit tests:** `npx vitest run` in jsdom, 53 tests. jsdom 30 has no
  `HTMLDialogElement.showModal`, so `src/setupTests.js` adds a polyfill that
  follows the spec: `showModal()` on an open dialog throws
  `InvalidStateError`, the `close` event is queued as a task, and
  `<form method="dialog">` and Escape close the dialog.
- **Browser tests:** `npx playwright test --repeat-each=2` in Microsoft Edge,
  14 tests × 2 runs against the real native `<dialog>`. They check
  `:modal`, Tab containment, focus return, axe WCAG 2.2 AA and the 24×24
  target size.
- **Mutation checks:** after each fix, the guard was removed again on purpose
  to confirm that a test fails.

In this homework most code passed its tests on the first run. That is not
proof of correctness: a test can pass without testing anything. So every
guard was mutation-checked (table below), and a focused edge-case review was
done. That review found Cases 01 and 02.

| # | Failure | Area | Found by | Status |
| --- | --- | --- | --- | --- |
| 01 | Closing a photo on the 404 album page dropped focus to `<body>` | Focus management (2.4.3) | Edge-case test | Fixed |
| 02 | The photo description was announced twice (caption repeated the alt text) | Screen-reader output (1.1.1 / 1.3.1) | Edge-case test | Fixed |
| 03 | A code comment claimed Prev/Next are "never" disabled, but they are in a one-photo album | Documentation accuracy | Review | Fixed |

### Mutation checks (are the tests real?)

| Guard removed | Tests that failed |
| --- | --- |
| `!dialog.open` before `showModal()` | 2: Strict Mode double effect throws `InvalidStateError`; switching photos while open |
| Remove only `photoId` → replaced by the slide's `setSearchParams({})` | 1: "closing a deep-linked photo … keeps other parameters" |
| `restoreFocus()` call deleted | 4: every "closing returns focus" test |
| Last-shown photo recorded only at open, so Prev/Next are ignored | 1: "after Next, focus returns to the tile of the photo now shown" |

---

## 1. Failure Case 01 — Focus lost to `<body>` on the 404 album page

### AI-generated mistake
On close, focus went back to the photo's grid tile and fell back to the
album heading:

```js
function restoreFocus(photoId) {
    const tile = document.querySelector(`[data-photo-link="${CSS.escape(photoId)}"]`);
    const target = tile ?? document.getElementById("album-heading");
    target?.focus();
}
```

### Why it was incorrect
`/gallery/nope?photoId=trophy-lift` is a valid URL: an unknown album with a
known photo. The dialog opens, but the 404 album page has **no tiles and no
album heading**, so `target` was `null`. After Close, keyboard and
screen-reader users were left at `<body>` and had to start again from the top
of the page (WCAG 2.4.3 Focus Order).

```
× on the 404 album page (no tile, no album heading) focus returns to the gallery title, not <body>
AssertionError: expected <body>…</body> not to be <body>…</body>
```

### Fix
A third fallback was added: the gallery `<h1>`, now `tabIndex={-1}`, which
is always present in the layout. The test passes, and the "deep link" focus
test in Edge passes too.

---

## 2. Failure Case 02 — Description announced twice

### AI-generated mistake
```jsx
<img src={shown.src} alt={shown.alt} ... />
<figcaption>
    {shown.alt} <span className="viewer__credit">Album: … · Photo: …</span>
</figcaption>
```

### Why it was incorrect
The `<figcaption>` repeated the alt text word for word. A screen reader reads
the image ("A referee inspects a player's peripherals…") and then the caption,
which says exactly the same thing. The duplication adds nothing and doubles
the reading time in every dialog. The automated scans did not report it,
because axe treats this as a content issue and not a rule violation.

```
× the photo description is announced once (caption does not repeat the alt text)
AssertionError: expected 'A referee inspects a player's periph…' not to contain 'A referee inspects a player's periph…'
```

### Fix
The description now lives in `alt` only, and the caption carries the
information that is not in the image: the album and the credit. The test
passes, and axe in Edge still reports 0 violations.

---

## 3. Failure Case 03 — Comment contradicted the code

`PhotoViewer` was documented as "Prev / Next wrap around instead of being
disabled", but the code has `disabled={position.total < 2}`. The behaviour is
reasonable, since a one-photo album has nowhere to go, but the comment was
false. The comment was corrected so that it matches the code.

---

## Specification issues (slide 30 contract — not AI failures)

| Contract line | Problem | What was done |
| --- | --- | --- |
| `if (selectedPhotoId) dialogRef.current?.showModal()` | `showModal()` on a dialog that is **already open** throws `InvalidStateError`. React Strict Mode runs effects twice in development, and changing `?photoId` while open re-runs the effect too. Shown by the first mutation above. | Opens only if `!dialog.open`; closes only if `dialog.open` |
| The same line | It tests the **id string**, so `?photoId=nope` opens an empty modal | The modal state comes from the looked-up **record** (`findPhoto`), and an unknown id shows an alert instead |
| `onClose={() => setSearchParams({})}` | Wipes **every** query parameter, not just `photoId` | Deletes only `photoId` (mutation-tested) |
| The same line | Pushes a **new** history entry on close, so Back reopens the photo, and Back again closes it: a history loop | Opened from the grid: `navigate(-1)`. Deep link: `replace` |
| "Focus trap & open trigger" | `showModal()` makes the page inert, but it does not move focus to a predictable place in every browser, and focus is not returned after a deep link or after Prev/Next | Focus is moved to Close explicitly on open, and returned to the current photo's tile, then the album heading, then the gallery title on close (Edge-tested) |

## Project Rules check (`LAB4/HW/Project_Rule.md`)

| Rule | Enforcement | Test |
| --- | --- | --- |
| 1 Zero Div-Soup | `section/header/nav/ul/figure/dialog/article/footer`; no `<div>` | source checks (comments stripped) in `gallery.test.jsx` and `focus.test.jsx` |
| 2 Typeguards | `assertGallery` (local `/photos/*.svg` sources only, no `javascript:` or remote URLs, positive integer sizes, unique ids, known albums), `findPhoto` pattern check, `PhotoViewer` prop checks | "rejects …" tests |
| 3 XSS-safe | text nodes only; URL-controlled ids (`photoId`, `albumId`) are never echoed; SVG titles are XML-escaped by the generator | `<img onerror>` and `<script>` in the URL render nothing |
| 4 One-direction mounting | one `createRoot` → `RouterProvider` → layout → `Outlet`; a **single** `<dialog>` in the layout whose content is derived from the URL | album nav order equals data order; "keeps one open dialog" |
