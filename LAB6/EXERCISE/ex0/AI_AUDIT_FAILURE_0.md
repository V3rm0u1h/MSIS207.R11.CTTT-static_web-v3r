# AI_AUDIT_FAILURE_0 — Exercise 0 (0.1 · 0.2 · Sprint 1 Social Evidence Feed)

Scope: `LAB6/EXERCISE/ex0`. Three commits:

- **C1** `4ce6ee1`: React 19 createRoot, strict TS + Zod auth, native dialog (0.1).
- **C2** `d9fb7e0`: native FormData upload, keyed feed, Pusher delta sync (0.2).
- **C3**: "Sprint 1 #JUSTICEFORHIMASSTANVUU social evidence feed" (the commit that adds this file).

This file lists only failures that actually happened while the AI (Claude) generated this exercise. Each one has the error text or a failing test as evidence, and each fix was verified by re-running the test that had failed. The slide's example categories (deprecated `gridfs-stream`, legacy `ReactDOM.render`, MCP v1 tools, omitted Multer limits) **did not occur** in this exercise, so they are not logged here.

Every failure follows the 4-part post-mortem: **(1) Prompt issued → (2) Faulty AI output → (3) Architectural root cause → (4) Verified manual fix (commit + tests).**

Verification stack (no cloud accounts were used):

- Firebase Auth Emulator `127.0.0.1:9201`, project `demo-lab6`.
- API dev stack `:4201`: Express 5, Mongoose 8, in-memory MongoDB.
- Local Pusher-protocol server `:6201`.
- Vite `:5201`.
- Playwright in installed Microsoft Edge at 375 px, plus axe-core (WCAG 2.0/2.1/2.2 A/AA tags).

---

## Failure 1: the display name is stale right after registration

1. **Prompt issued.** Slide 0.1: "Kill keystroke auth loops … useEffect(fn, [user, username]) re-subscribed Firebase onAuthStateChanged on every keystroke"; "Upgrade to modular v10+". The task was to build a register/sign-in dialog whose header shows the signed-in user.
2. **Faulty AI output.** `AuthProvider` correctly subscribed once (`useEffect(…, [])`), but `registerWithEmail` ran `createUserWithEmailAndPassword` and then `updateProfile({ displayName })`, and relied on `onAuthStateChanged` to pick up the name. The Edge e2e `register in the native dialog…` failed:
   ```
   Expected substring: "Justice Watcher"
   Received string:    "Signed in as reg-1797578700174-d0f1t Sign out"
   ```
3. **Root cause.** `onAuthStateChanged` fires as soon as `createUserWithEmailAndPassword` resolves, which is *before* `updateProfile` runs. Profile changes never fire it again, so the provider kept a snapshot with `displayName: null` and fell back to the email prefix. Fixing the keystroke loop by subscribing once made this visible: nothing else ever re-read the user.
4. **Verified fix (C1).**
   - What changed: `src/lib/firebase.ts` keeps a `profileListeners` set. `subscribeToAuth` registers the listener there and also with `onAuthStateChanged`, and unsubscribing removes it from both. `registerWithEmail` re-notifies the set after `updateProfile`.
   - Tests:
     - New unit test `src/lib/firebase.test.ts › re-notifies subscribers after updateProfile so the display name is not stale`. Its mock fires the auth observer before `updateProfile`, like the real SDK.
     - `unsubscribe detaches both the SDK observer and the profile listener`.
     - The e2e now passes and also checks the name after `page.reload()`.

## Failure 2: Pusher sockets opened and dropped under StrictMode (console warnings)

1. **Prompt issued.** Slide 0.2: "explicit cleanup with channel.unbind_all() and pusher.disconnect() in the useEffect return". Sprint 1: "Zero console warnings".
2. **Faulty AI output.** `usePusherDelta` created `new Pusher(...)` synchronously inside `useEffect` and disconnected it in the cleanup. The zero-console e2e failed in Edge:
   ```
   "warning: WebSocket connection to 'ws://127.0.0.1:6201/app/local-key?protocol=7&client=js&version=8.6.0&flash=false'
    failed: WebSocket is closed before the connection is established." (×2)
   ```
3. **Root cause.** The cleanup was correct, but its timing was not. React 19 StrictMode runs mount → cleanup → mount synchronously, and pusher-js opens the WebSocket in its constructor. The first socket was therefore closed mid-handshake, and the browser logs a warning for that. The first unit test had a mocked client, so it could not see a real socket.
4. **Verified fix (C2).**
   - What changed: the effect now schedules the connection with `setTimeout(…, 0)`. The cleanup clears the timer and only tears down a connection that actually exists.
   - Tests:
     - `src/feed/usePusherDelta.test.tsx › StrictMode double-mount opens exactly one connection (none is opened then dropped)`.
     - `› an unmount before the deferred connect never creates a client`.
     - Mutation check: removing `pusher.disconnect()` makes 2 tests fail.
     - The e2e `closing a page disconnects its Pusher socket` reads the server's `/stats` and verifies that `activeConnections` returns to baseline.

## Failure 3: an image is orphaned when the database write fails

1. **Prompt issued.** Slide 0.2: replace the Node `form-data` upload with native FormData; the server stores the post and its image.
2. **Faulty AI output.** `POST /api/posts` wrote the image to disk (`saveMedia`) and *then* called `Post.create`, with no compensation step. This surfaced while a test was being fixed: `415 … 413 … 400` failed with `expected [ Array(1) ] to have a length of +0 but got 1`. The leftover file in that case came from the previous test, which was a test-isolation fault. Reviewing it showed the route itself also leaks a file whenever `Post.create` rejects.
3. **Root cause.** Two stores (filesystem and MongoDB) were written in sequence with no rollback, so a failed second write leaves an unreferenced file.
4. **Verified fix (C2).**
   - What changed: `removeMedia` runs in a `catch` around `Post.create` and the error is re-thrown (Express 5 forwards it to the JSON error handler). The tests also clear the media dir in `beforeEach`.
   - Test: `server/tests/posts.test.js › media cleanup › removes the stored image when the database write fails` (`Post.create` is mocked to reject → `500`, and the directory is empty).

## Failure 4: reaction toggles were not atomic (duplicate updates and broadcasts)

1. **Prompt issued.** Sprint 1: "Like, Verify and Share as `<button>` with dynamic aria-pressed"; deltas must reach other clients.
2. **Faulty AI output.** The first `PUT /api/posts/:id/likes` read the post (`findById`), checked `likedBy.includes(uid)` in JavaScript, and then ran `findByIdAndUpdate({$addToSet, $inc: {rev: 1}})`. Six concurrent PUTs from the same user produced:
   ```
   - "rev": 1,
   + "rev": 4,
   ```
   That is four revision bumps and four `post-updated` broadcasts for one logical change.
3. **Root cause.** A check-then-act race. `$addToSet` stopped duplicate array entries, but the membership check ran outside the atomic update, so `$inc` and the broadcast ran once per racing request.
4. **Verified fix (C3).**
   - What changed: the membership condition moved into the update filter: `findOneAndUpdate({ _id, likedBy: { $ne: uid } }, …)` to add and `{ likedBy: uid }` to remove. For Verify the filter also has `authorUid: { $ne: uid }`. A request that matches nothing returns the current post unchanged (403 for self-verify, 404 if the post is missing).
   - Tests in `server/tests/reactions.test.js`:
     - `concurrent duplicate PUTs by one user change it once and broadcast once`. It failed with `rev: 4` against the old code, which was restored temporarily to check, and it passes now.
     - `concurrent likes from different users are all kept`.

## Failure 5: accessible names did not contain the visible text (WCAG 2.5.3)

1. **Prompt issued.** Sprint 1: buttons with "dynamic aria-pressed and aria-label"; `<StoriesStrip/>`.
2. **Faulty AI output.**
   - Story bubbles had visible text "Players named" but `aria-label="Story 4: Players named, 19 Sep"`.
   - The Like button had visible text "Like 1" but `aria-label="Like Alice Evidence's evidence, 1 like"`.
   - axe in Edge, signed in with posts on screen, reported:
   ```
   label-content-name-mismatch: li:nth-child(4) > .story[...], li:nth-child(5) > .story[...],
   li:nth-child(6) > .story[...], li:nth-child(7) > .story[...], .post_option[type="button"]:nth-child(1)
   ```
3. **Root cause.** The "dynamic aria-label" requirement was implemented by *overriding* the visible label instead of *extending* it. Speech-input users who say what they see ("click Like 1", "click Players named") then don't match the accessible name.
4. **Verified fix (C3).**
   - What changed:
     - Story buttons no longer have `aria-label`. Their name is the visible title plus a visually-hidden date (", 23 Sep").
     - The Like and Verify counts moved out of the buttons into adjacent `aria-hidden` counters, so each name starts with the visible word ("Like …", "Verify …").
     - Share always shows "Share".
   - Tests:
     - Unit: `visible button text is contained in each accessible name (label in name)`.
     - Unit: story names must match `^<title>, ` and have no `aria-label`.
     - The Sprint 1 e2e now runs axe with zero violations.

## Failure 6: the fix for Failure 5 created 238 px of horizontal page scroll

1. **Prompt issued.** The same Sprint 1 feed at 375 px (the project's phone viewport).
2. **Faulty AI output.** The new `.visually-hidden { position: absolute; … }` date spans sat inside story buttons in the `overflow-x: auto` strip. The e2e `feed layout fits a 375px phone` failed with `Received: 238`.
3. **Root cause.** An absolutely positioned element is clipped only by a scroll container that is also its containing block. The buttons were not positioned, so the spans were laid out against the initial containing block at their static positions further along the strip, and they widened the document.
4. **Verified fix (C3).**
   - What changed: `.story { position: relative; … }` makes each button the containing block.
   - Test: the 375 px overflow e2e passes (`overflow <= 0`).

## Failure 7: missing favicon logged a console error

1. **Prompt issued.** Slide 0.1 / Sprint 1: a clean shell with zero console warnings.
2. **Faulty AI output.** `index.html` had no icon link, and the zero-console e2e failed with `"error: Failed to load resource: the server responded with a status of 404 (Not Found)"` (`/favicon.ico`).
3. **Root cause.** Browsers request `/favicon.ico` by default, and Vite answers 404.
4. **Verified fix (C1).**
   - What changed: added `<link rel="icon" href="data:," />`.
   - Test: the e2e console assertion passes.

---

## Test-harness faults (AI-written tests that were wrong, not the app)

These were real failures in tests the AI wrote. Each test was corrected, not deleted:

| # | Evidence | Cause | Fix |
|---|----------|-------|-----|
| T1 | `firebase.test.ts › unsubscribe detaches …` failed | The mock `stop()` did not clear its stored SDK listener | The mock nulls the listener on stop |
| T2 | `TypeError … reading 'name'` / `createPost` called for an oversized file | jsdom's `new FormData(form)` yields an empty `File` (name "", size 0) for a user-event upload | The component reads `input.files[0]` and `data.set("media", file)`. This also keeps a 0-byte placeholder part out of real browsers. |
| T3 | Copy-link test: `writeText` never called | `userEvent.setup()` installs its own `navigator.clipboard`, which replaced the stub | Call `setup()` first, then `vi.spyOn(navigator.clipboard, "writeText")` |
| T4 | `Found multiple elements with the role "status"` | The feed added a second status region | The query is scoped to `navigation "Account"` |
| T5 | `Received length: 2` for GET `/api/posts` | StrictMode (dev) mounts twice; the first GET is aborted | Count `requestfinished`, not `request` |
| T6 | Share e2e: "link shared" never appeared | Edge on Windows implements `navigator.share` (an OS sheet Playwright can't drive) | Stub `navigator.share` in that test; a separate test covers the clipboard fallback |
| T7 | `AxeBuilder … Please use browser.newContext()` | Pages came from `browser.newPage()` | One context per user |
| T8 | Leak test `Expected: 3, Received: 2` | The baseline was read while the previous test's sockets were still closing | The previous test waits for its sockets to close |
| T9 | Signed-out Like test **skipped** | It checked `count()` before the feed loaded | The test seeds its own post through the API with an emulator ID token |

## Spec issues (stated, not "fixed" silently)

- **"Matches the reference Part 2, Slide 23."** That slide image was not provided, so a visual match cannot be verified. The layout follows the slide text: stories strip → upload form → post stream.
- **Share with `aria-pressed`.** Share is a one-shot action, not a toggle. It is implemented as "shared in this session" (`aria-pressed` becomes true after a successful share). The accessible name also says ", link shared", so the state is still clear without toggle semantics.
- **Cloud services.** No Firebase or Pusher project exists. The emulator and local Pusher-protocol server stand in for them, and configuration comes only from `VITE_*` (client) and `process.env` (server). The committed `.env.stack` holds emulator placeholders only.
- **Case facts.** Stories reuse only the sourced LAB5 case timeline (Inven Global 26248/26456/26457, Sports Kyunghyang 202609241017007). Where sources disagree, the disagreement is shown and not resolved.

## Final verification (C3)

- Client unit tests: `npx vitest run` → **69 passed**. This includes the 0.1/0.2/Sprint 1 rule scans:
  - no `ReactDOM.render`, `<center>`, `<div`, `innerHTML`, `form-data`, manual multipart header, `console.log`, `postDat` or `any`;
  - every `.map` has a `key`.
- Server: `npm --prefix server test` → **23 passed**.
- E2E (Edge): `npx playwright test` → **11 passed**: auth, two-browser delta, socket leak, 401, Sprint 1 two-user reactions + axe + zero console warnings, clipboard share, signed-out prompt, and 375 px overflow.
- `npm run build` (`tsc --noEmit && vite build`) succeeds.
