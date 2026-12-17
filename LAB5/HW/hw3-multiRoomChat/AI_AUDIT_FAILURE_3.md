# AI Failure Audit — LAB5 HW 3

## Project
Multi-Room Real-Time Chat & Production Deploy: `LAB5/HW/hw3-multiRoomChat`.

- **Rooms:** the *Community Appeal Hub* (#JusticeForHimassTanVuu evidence
  verification) and *Hẹn Hò Nhưng Không Yêu*, the tactical room for Khiem &
  Huong Giang.
- **Client:** Vite + React 19, Firebase v10+ modular auth, `pusher-js`, and
  a CSS `@container` drawer.
- **API:** `server/`, Express 5 + Mongoose 8. It includes the
  `verifyFirebaseToken` Bearer guard, a scoped MongoDB change stream that
  publishes to Pusher, and a 10 messages/min/uid limit.
- **Deploy:** a single-origin Docker image (Express serves `dist/`), a
  `render.yaml` blueprint and `DEPLOY.md`.

It continues two earlier pieces of work, and neither was modified:

- `LAB5/EXERCISE/ex3`: the Firebase/Pusher chat, change stream, local Pusher
  server and emulator stack.
- `LAB3/HW/HenHoNhungKhongYeu`: the situationship analyzer, embedded in the
  tactical room.

Slide 26 (`useRealtimeRoom`) is the code contract.

All code was written with an AI assistant. Each case below is a **real
defect in that AI-generated code, its tests or its tooling**, backed by the
command that exposed it.

How the evidence was produced:

- **API tests:** `cd server && npx jest` (supertest, mongodb-memory-server
  and a replica set for the change stream). 22 tests.
- **Client tests:** `npx vitest run`. 21 tests, including a 25-broadcast
  single-socket check and the Project Rule tests.
- **Browser tests:** `npx playwright test` in the installed Edge, 4 tests.
  - **What it runs against:** the **production build served by Express**,
    with the Firebase Auth Emulator, a local Pusher-protocol server and an
    in-memory replica set.
  - **What it checks:** emulator popup sign-in; 21 messages from 4 users
    arriving over **one** WebSocket (counted in the browser and on the
    Pusher server); room scoping; room switching; 401/404 guards; the
    CSP/COOP headers; the drawer at 375/610/640/1280 px; 44 px targets; and
    axe WCAG 2.2 AA with 0 violations.
- **Lighthouse:** `npm run lighthouse` (13.9, mobile) on the same production
  build. Performance 99, **Accessibility 100**, Best Practices 100, SEO 100.
- **Mutation checks:** a guard was broken on purpose to confirm that a test
  fails.

| # | Failure | Area | Found by | Status |
| --- | --- | --- | --- | --- |
| 01 | A rate-limit test depended on posts made by earlier tests | `server/tests/messages.test.js` | Jest | Fixed |
| 02 | The SPA fallback answered missing files with `index.html` and 200 | `server/src/app.js` | Lighthouse ("robots.txt is not valid", SEO 91) | Fixed + test |
| 03 | The Lighthouse script orphaned the API server on Windows | `scripts/lighthouse.mjs` | Second run: "Port 4193 is busy" | Fixed |
| 04 | The first drawer CSS made the container query itself and used a viewport `@media` fallback | `src/styles/app.css` | Review before the first run | Fixed + e2e |

---

## 1. Failure Case 01 — A test that passed or failed depending on its neighbours

### AI-generated mistake
The rate-limit test sent 11 posts as `tok-mod`, a user that earlier tests in
the same file had already used to post:

```js
for (let i = 0; i < 11; i += 1) statuses.push((await post('appeal-hub', { text: `m${i}` }, 'tok-mod')).status);
expect(statuses.slice(0, 10).every((s) => s === 201)).toBe(true);
```

### Why it was incorrect
`express-rate-limit`'s memory store belongs to the module-level limiter. It
is **not** reset by `beforeEach` (which only clears MongoDB), so the
moderator's earlier posts counted toward the same minute. Reproduced by
restoring the line:

```
    Expected: true
    Received: false
Tests:       1 failed, 16 passed, 17 total
```

The limiter was correct. The test was wrong, and it was order-dependent:
run alone with `-t "rate limit"`, it passed.

### Fix
A dedicated `tok-rate` identity that no other test uses, with a comment
explaining why. The test now checks exactly "10 × 201, then 429, and another
user is unaffected".

---

## 2. Failure Case 02 — `robots.txt` (and any stale asset) answered with the app shell

### AI-generated mistake
```js
app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
```

### Why it was incorrect
Every GET outside `/api/` that matched no file received `index.html` with
**200**. Lighthouse showed this on the first production-shaped run:

```
seo  91   robots-txt: "robots.txt is not valid" (score 0)
```

The crawler policy had silently become an HTML page. The same rule causes a
production bug after every redeploy: a tab that still references
`/assets/index-OLD.js` gets HTML with 200, the browser refuses it ("MIME type
text/html"), and the app breaks with a blank page instead of failing
clearly. The server test that came with the AI code only asserted the happy
path (`/rooms/hen-ho` → 200).

### Fix
The fallback now matches only extension-less paths (`/^\/(?!api\/)[^.]*$/`),
and a real `public/robots.txt` was added. The server test now also requires
`/robots.txt`, `/assets/index-stale.js` and `/favicon.ico` to return 404 when
missing. It failed before the fix (`Expected: 404, Received: 200`) and passes
now. Lighthouse SEO went from 91 to 100. A production-mode smoke run
(`NODE_ENV=production`, `SERVE_CLIENT=true`) shows `/robots.txt` → 200
`text/plain` and `/assets/stale.js` → 404.

---

## 3. Failure Case 03 — The audit tool leaked the server it audited

### AI-generated mistake
The Lighthouse script (adapted from `LAB3/HW/drumKit`) stopped the server
like this:

```js
server.kill();
if (win) spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"]);
```

### Why it was incorrect
On Windows `npm` runs through a shell. `server.kill()` ended the shell, which
left the `node src/scripts/devStack.js` grandchild running. Then
`taskkill /T` could no longer walk the process tree from the dead parent. The
next run stopped at the guard:

```
Port 4193 is busy: stop the running stack first so the fresh build is audited.
```

`Get-NetTCPConnection` showed the orphan: PID 37692,
`node src/scripts/devStack.js`, which held **4193** and **6003** together with
an in-memory MongoDB. Without the guard, the second audit would have measured
the **previous** build: a stale score presented as current.

### Fix
On Windows the script runs `taskkill /T /F` first, while the tree is still
intact; elsewhere it calls `server.kill()`. After a run, no process listens
on 4193 or 6003. The "port busy" guard stays, so a stale server can never be
audited by mistake.

---

## 4. Failure Case 04 — A "container query" that was really a viewport query

### AI-generated mistake
The first stylesheet made `.workspace` both the size container and the grid
whose columns had to change:

```css
.workspace { container-type: inline-size; container-name: workspace; display: grid; … }
@container workspace (min-width: 600px) { .drawer { … } .room { grid-column: 2; } }
@media (min-width: 624px) { .workspace { grid-template-columns: 16rem minmax(0, 1fr); } }
```

### Why it was incorrect
A container cannot be styled by its own container query. The AI therefore
set the two-column track with a **viewport** `@media` rule and tuned it to
roughly match. That is the opposite of the requirement, "adaptive drawer
using a CSS @container query". The layout would break wherever the chat is
not full-width (embedded in a narrower column, beside a sidebar), because the
drawer state and the grid tracks would disagree. This was caught in review
before the first test run, so there is no failing output to quote.

### Fix
`<main>` is the container, and everything inside, including the `.workspace`
grid tracks, adapts in one `@container workspace (min-width: 600px)` block.
There is no viewport media query for layout. The e2e pins the difference:
at a **610 px viewport** the container is 586 px, so the drawer and toggle
are used; at 640 px (616 px container) the sidebar is permanent. A viewport
query at 600 px would get 610 px wrong.

---

## Mutation checks that the final suites catch

| Guard changed on purpose | Result |
| --- | --- |
| `useRealtimeRoom` deps `[roomId, dispatch]` → `[roomId, dispatch, messages]` (the classic leak) | Vitest: `× 20+ broadcasts never open a second socket`, `× switching rooms tears down…`; Playwright: messages lost while sockets churn (`toHaveCount(1)` received 0) |
| `pusher.disconnect()` removed from the cleanup | `× switching rooms tears down the old socket…`, `× unmount disconnects every socket…` |
| `SELECT_ROOM` no longer closes the drawer | `× drawer toggle reflects state in aria-expanded and closes after choosing a room` |
| `{m.text}` → `dangerouslySetInnerHTML` | `× no innerHTML / dangerouslySetInnerHTML…`, `× untrusted message text renders as text…` |
| Rate-limit test back on a shared uid | Case 01 output above |

---

## Specification issues (brief and slides — not AI failures)

| Source | Issue | What was done |
| --- | --- | --- |
| Slide 26 | `new Pusher(key, { cluster })` with `key` taken directly from env, unguarded | `RoomSubscription` mounts the hook only when `isRealtimeConfigured()`; otherwise the UI says realtime is off |
| Brief | "Live full-stack deployment" needs Atlas, Firebase, Pusher and hosting accounts that only the owner can create | Deploy artefacts (`Dockerfile`, `render.yaml`, `DEPLOY.md`) plus verification of the same production path locally (e2e and Lighthouse on the Express-served build, and a `NODE_ENV=production` smoke run). **No live URL is claimed.** Docker Desktop was not running, so the image build itself was not executed |
| Brief | "Lighthouse ≥ 95" does not say which page or state | Measured the signed-out landing page of the production build (the only public state); signed-in states are covered by axe in the e2e |
| Brief | "Part 2, Slide 32" was not among the slides provided (23–27) | Followed slide 26 and the HW3 brief |

## Secrets check ("-20 pts if leaked")

- `.env` and `.env.*` are git-ignored. Only `.env.example` (empty values)
  and `.env.stack` (emulator/demo values such as `demo-api-key` and
  `local-key`, which are not credentials) are committed. The server's real
  variables are documented in `server/.env.example`.
- A Vitest test fails if client source contains a Google API key pattern, a
  private key block, or a `mongodb://user:pass@` URI.
- The ID token is never logged. `senderUid` is stored but never returned or
  broadcast (the change stream `$project` and `toPublic`).

## Project Rules check (`LAB5/HW/Project_Rule.md`)

| Rule | Enforcement | Test |
| --- | --- | --- |
| 1 Zero Div-Soup | `header`/`main`/`nav`/`section`/`ol`/`li`/`form`/`details`; the only `div` is `#root` | `rules.test.jsx` scans every source and CSS file (comments stripped) and `index.html` |
| 2 Typeguards | `toMessage` guards every broadcast and history item; the reducer ignores unknown rooms and non-actions; `ChatComposer` throws `TypeError` without `onSend`; server `router.param` → 404 | Rule 2 tests |
| 3 XSS-safe | Message text is a text node; the server sanitizes on write | `<img onerror>` broadcast renders literally, `querySelector("img")` is null |
| 4 One-direction mounting | `AppStore` → `ChatWorkspace` → `RoomDrawer` / `RoomPane` (keyed by room) → bubbles; merge by `_id` and order by `createdAt` | Reducer order test; e2e checks that DOM order equals send order for 21 messages |
