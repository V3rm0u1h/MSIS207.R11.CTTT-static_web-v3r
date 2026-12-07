# Sprint 2 Report — Handcam POV 60fps Reels & Atomic Petition Counter

Verification run: 2026-12-07 · Windows 11 · Node 24.22 · Microsoft Edge (Playwright) · MongoDB via `mongodb-memory-server`

## How to run

```bash
# 1. API (Express 5 + Mongoose 8) — no MongoDB install needed
cd server
npm install
npm run dev:memory          # in-memory MongoDB, seeds 4 demo reels, http://localhost:4000
# or, with a real MongoDB: cp .env.example .env && npm run seed && npm start

# 2. Frontend (React 19 + Vite) — proxies /api to :4000
cd ..
npm install
npm run dev                 # http://localhost:5173 (or the next free port)

# 3. Verification
cd server
npm test                    # 11 Jest + Supertest tests against a real mongod
npm run stress -- 1000      # concurrency stress test against the running API
```

## Commits

| # | Commit | Scope |
|---|--------|-------|
| 0 | `chore(ex1): scaffold Sprint 2 from Sprint 1 evidence dashboard` | Base copy of Sprint 1 |
| 1 | `feat(reels): implement vertical viewport and scroll snap` | PRD 01 |
| 2 | `feat(reels): add intersection autoplay and native UI` | PRD 02 |
| 3 | `feat(api): implement atomic reel endorsement counter` | PRD 03 |
| 4 | `feat(sprint2): integrate reels and atomic endorsement counter` | PRD 04 (this report) |

## Sprint 2 checklist

| | Item | Evidence |
|---|------|----------|
| ✅ | `ReelCard.jsx` uses IntersectionObserver threshold 0.75 | `src/components/ReelCard.jsx`. The browser check found 4 observers, all with `threshold: 0.75` |
| ✅ | Offscreen videos pause and observer disconnects | Rapid scrolling never left more than 1 video playing. Switching to the Archive view took live observers from 4 to 0 |
| ✅ | `100dvh` + `scroll-snap-type: y mandatory` | At 390×844, 768×1024 and 1440×900: card height equals viewport height, snap is `y mandatory`, no horizontal scroll |
| ✅ | Express 5 async route and Mongoose 8 compatible update | `express@5.3`, `mongoose@8.24`. Promise-only connection with no legacy options. Rejected handlers reach the error middleware (tested) |
| ✅ | `PATCH /api/v2/reels/:id/endorse` integrated | `ReelCard` → `useEndorsement` → `api/reelsApi.js` → Vite proxy → Express |
| ✅ | `findByIdAndUpdate` uses `$inc: { endorsements: 1 }` | `server/src/routes/reel.routes.js`. A Jest spy confirms the exact call arguments |
| ✅ | Updated document returned using `{ new: true, runValidators: true }` | Response body is the post-increment Reel document (tested) |
| ✅ | Concurrent endorsement stress test completed | 1000, 500 and 300 concurrent requests, 0 lost (see below) |
| ⚠️ | Profiler / console / responsive verification recorded | Console and responsive checks recorded below. The React DevTools Profiler pass is manual and still needs to be done (see the last section) |

## Atomic counter evidence

### Stress test against the live API (`npm run stress`)

```
Stress: 1000 concurrent PATCH /api/v2/reels/demo-4/endorse in 1977 ms
before=0 after=1000 lost=0
PASS  all 1000 requests returned 200
PASS  each response saw a distinct count
PASS  counts are exactly 1..1000
PASS  final count = 0 + 1000
PASS  missing reel returns 404 { error: "Reel not found" }

Stress: 500 concurrent PATCH /api/v2/reels/demo-4/endorse in 675 ms
before=1000 after=1500 lost=0          (all 5 checks PASS)

Stress: 300 concurrent PATCH /api/v2/reels/demo-2/endorse in 454 ms
before=0 after=300 lost=0              (all 5 checks PASS)
```

Each response carried a distinct value, and together they form exactly the range `before+1 … before+N`. So every request was applied once and only once.

### Why `$inc`: a contrast experiment (not shipped)

The same 200 concurrent endorsements, run once with the forbidden read-modify-write pattern and once with the shipped update:

```
read-modify-write (findById + save): 1/200  lost=199
atomic $inc (findByIdAndUpdate):     200/200  lost=0
```

### Jest suite (`npm test`, 11/11 passing)

- Schema: `endorsements` is a Number, defaults to 0 and has `min: 0`. Negative values are rejected, and re-seeding never resets a count.
- `GET /api/v2/reels` lists the reels with their counts. A failing query returns 500 through the Express 5 async error path.
- `PATCH` increments by 1 and returns the updated document. The exact `$inc` call is confirmed with a spy. A missing id returns 404 `{ error: "Reel not found" }`, and POST is not routed.
- A database failure returns 500 and the server stays healthy.
- 200 concurrent PATCHes give distinct counts 1..200 and leave the other reels untouched.

## Frontend integration evidence (Edge, live stack)

| Scenario | Result |
|---|---|
| Initial count | UI `0` = API `0` (loaded from `GET /api/v2/reels`) |
| One click | 1 PATCH. UI `1` = API `1`; the UI value comes from the response body |
| 10 rapid presses (5 clicks + 5 Enter) during one pending request, with 1 s latency injected | **1 PATCH**, API +1. `aria-busy="true"` while pending, and keyboard focus stays on the button |
| HTTP 500 | Count stays at the last confirmed value. Alert: "Endorsement not recorded. Try again." |
| Network down | Count unchanged, same alert |
| HTTP 404 | Alert: "This reel no longer exists." |
| Recovery click | Alert cleared, UI = API |
| Remount (Archive → Reels) | Counts reloaded from the API (UI `3` = API `3`) |
| API unreachable on load | Alert "Couldn't load reels: Request failed (502)". The **Retry** button loads 4 reels |

The client never retries a PATCH on its own. A retry after a lost response could double-count on the server, so the user decides whether to try again.

## Media lifecycle evidence

| Check | Result |
|---|---|
| On load | Only reel 1 plays |
| 24 rapid jumps between reels (40 ms apart) | At most **1** video playing at any sample |
| Settled on reel 3 | Only reel 3 plays |
| Between two reels (neither ≥ 75 % visible) | All paused |
| Live observers with 4 reels | 4 (one per card; React StrictMode's extra mount/cleanup in development balances out) |
| After unmount | 0 |
| `play()` rejected by the browser | 0 page errors, 0 unhandled promise rejections |

## Console, accessibility and responsive checks

- **Console:** no React warnings or app errors across the full run. The only entries were the browser's own "Failed to load resource" lines for the 500, network-down and 404 failures injected on purpose.
- **Touch targets:** the smallest visible button is 44 px. Reel controls are 48×48.
- **Accessible names:**
  - Endorse buttons are named "Endorse {title}" and linked to a live count ("N endorsements").
  - Play/Pause labels follow the video state, and Mute uses `aria-pressed`.
  - Errors use `role="alert"`.
- **Focus:** every control shows a visible 3 px focus ring.
- **Dependencies:** `react` and `react-dom` only. The ticker is CSS `@keyframes` and stops under `prefers-reduced-motion`.

## Notes and limits

- **`runValidators` and `$inc`:** Mongoose does not run update validators on `$inc`, so `min: 0` is enforced on create and save but not on this update. That is harmless here, because the endpoint can only add 1.
- **Demo media:** the 4 reels are MDN CC0 sample videos labelled "Demo clip (CC0) … Not evidence". The archive dataset stays empty until verified evidence is supplied.
- **Base project:** the PRDs mention a LAB4 SwipeDeck and an existing Mongoose backend. Neither exists in the repository. The frontend extends the Sprint 1 dashboard, and `server/` is a new backend. The unrelated `nodejs_express/` API was not modified.
- **React DevTools Profiler (still manual):** record a session in DevTools → Profiler while scrolling the reels and endorsing one. Expect only the endorsed `ReelCard` to re-render, with `ThemeToggle` marked "did not render". The automated checks above cover the same behaviour without DevTools.
