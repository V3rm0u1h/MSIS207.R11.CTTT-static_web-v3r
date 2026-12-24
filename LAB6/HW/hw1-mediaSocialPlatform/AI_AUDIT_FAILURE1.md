# AI_AUDIT_FAILURE1: HW1 #JusticeForHimassTanVuu Media Social Platform

Scope: `LAB6/HW/hw1-mediaSocialPlatform`. It starts as a copy of LAB6 Exercise 1; `LAB6/EXERCISE/ex1` is unchanged. Commits:

- **C1** `390209a`: Cloudinary signed parameters, and a native `FormData` upload with XHR progress.
- **C2** `bfba1a6`: optimistic posts and reactions, plus the incident Stories carousel.
- **C3**: legacy purge and backend contract tests, Rule 2 and Rule 4 tests, README and this file (the commit that adds this file).

This file lists only failures that actually happened while the AI (Claude) built this homework. Each comes with its error output or failing test as evidence. The rubric's typical failure categories were checked against what really happened:

- **GridFS / `gridfs-stream`**: not generated. Server-side storage was removed in Exercise 1, and C3 adds a whole-project scan that keeps it out.
- **Dead `*.herokuapp.com` endpoints**: not generated. Also scanned.
- **Legacy `ReactDOM.render`**: not generated (`createRoot` only, enforced by a test).
- **Unauthenticated mutation routes**: not generated. C3 adds a test that finds every mutation route and checks it.

Those categories are therefore **not** claimed as failures. The real failures follow, in the 4-part format: **(1) Prompt issued → (2) Faulty AI output → (3) Architectural root cause → (4) Verified manual fix (commit + tests).**

Verification stack (no cloud accounts):

| Component | Port |
|---|---|
| Firebase Auth Emulator | 9221 |
| API dev stack, with in-memory MongoDB | 4221 |
| Local Pusher-protocol server | 6221 |
| Local Cloudinary stand-in, with its own signature, timestamp, type and `allowed_formats` checks | 7221 |
| Vite | 5221 |

Tests run in Playwright on Microsoft Edge (375 px viewport) with axe-core WCAG 2.2 AA tags.

---

## Failure 1: the e2e "native FormData" assertion read an empty body and failed a correct upload

1. **Prompt issued.** HW1 frontend: "Native browser FormData upload UI with real-time progress bars". C1 had to prove in a real browser that the image goes browser → Cloudinary as a native multipart `FormData` carrying the signed fields, and that the API secret is not in it.
2. **Faulty AI output.** The AI-written e2e check read the request body from Playwright:
   ```ts
   const multipart = sent.postDataBuffer()?.toString("latin1") ?? "";
   for (const field of ["api_key", "timestamp", "signature", "public_id", "allowed_formats", "file"]) {
       expect(multipart).toContain(`name="${field}"`);
   }
   ```
   The run failed even though the upload itself had worked (the stand-in returned 200):
   ```
   Error: expect(received).toContain(expected) // indexOf
   Expected substring: "name=\"api_key\""
   Received string:    ""
     > 39 |         expect(multipart).toContain(`name="${field}"`);
   1 failed  e2e\feed.spec.ts:4:1 › image goes browser → Cloudinary as signed native FormData …
   15 passed (38.5s)
   ```
3. **Root cause.** When a request body contains a `Blob`/`File` part, the browser streams it. Chromium's network events (which Playwright reads) then carry no `postData`, so `postDataBuffer()` returns `null` and the `?? ""` turns that into an empty string. The test assumed the browser hands the whole body to the observer. It does not for file uploads, which are exactly the requests this test is about. The only part that sees the real multipart body is the receiving server.
4. **Verified fix (C1 `390209a`).**
   - What changed:
     - The Cloudinary stand-in (`server/src/dev/localCloudinary.js`) records the sorted part names of the latest upload in `GET /_stats → lastUploadFields`.
     - The e2e asserts the exact list `["allowed_formats","api_key","file","overwrite","public_id","signature","timestamp"]`. An exact list also means no `api_secret` part.
     - From the request Playwright *can* see, it checks a `multipart/form-data; boundary=` content type (native `FormData`, with no manual header) and that there is no `Authorization` header (the Firebase token never goes to Cloudinary).
   - Supporting tests:
     - The secret never appears in the signed fields: `server/tests/cloudinary.test.js` "signed fields never contain the API secret, and expire after 300 s".
     - The stand-in checks the signature independently: a tampered field → 401 `Invalid Signature`.
   - Result: e2e **16/16** after C1, and **21/21** after C2.

## Failure 2: the "rollback" e2e test passed without proving a rollback

1. **Prompt issued.** HW1 frontend: "dynamic optimistic updates". C2 needed an e2e test showing that a failed post removes its optimistic card again.
2. **Faulty AI output.** The first e2e test was titled *"failed post rolls back the pending card; the retry reuses the clientId and creates exactly one post"*. Its failure was simulated with `route.fetch()` followed by `route.abort("connectionreset")`: the request reaches the API, which creates the post, and then the response is lost. The test only asserted the error alert, that the caption was kept, and that the retry created one post. It passed (`ok 10 … (1.3s)`), but it never checked that the pending card disappeared, and in that setup the card **cannot** disappear.
3. **Root cause.** The optimistic card is settled by `clientId`, and the HTTP response is only one of two ways it can be settled. The API had already created the post, so its Pusher `post-created` echo, carrying the same `clientId`, replaced the pending card with the real post, whether before or after the rollback. "Response lost" and "request rejected" are different failures. Only the second one should, and can, end with no card. The test merged the two cases, and its title claimed more than its assertions checked. This was found by reviewing the test against the reducer's settle paths before committing.
4. **Verified fix (C2 `bfba1a6`).**
   - New test, `e2e/hw1.spec.ts` "a rejected post removes its pending card again (rollback) and announces the error":
     - The `POST /api/v2/posts` request is held, and the test asserts the card exists with `aria-busy="true"`.
     - It then fulfils **503** and asserts the card count is **0**, the alert says "Service unavailable", and the caption is kept.
   - The old test was renamed to what it really proves: *"lost response: the retry reuses the clientId and the API returns the post it already created (exactly one)"*. It asserts that both requests carried the same `clientId` and that the API holds exactly one post with that caption.
   - Unit tests in `src/feed/feedReducer.test.ts` cover both settle paths, the HTTP response and the echo arriving first, plus rollback.
   - Mutation: dropping `settle()` from the `delta` branch makes **2 tests fail**.

---

## Test-harness faults (AI-written checks that were wrong, not the app)

| # | Evidence | Cause | Fix |
|---|----------|-------|-----|
| T1 | C3 `zero removed Mongoose 5 options…`: `expected [ 'server\src\server.js' ] to deeply equal []` | The legacy scan matched a JSDoc comment, *"driver 6: no useNewUrlParser/useUnifiedTopology"*, not code | `stripComments()` (block comments, and line comments not preceded by `:` so URLs survive) applied before every scan, plus a unit test of the stripper |
| T2 | C3 Rule 4 scan flagged `src/lib/upload.ts` | The pattern `\.(append\|prepend)\(` also matched `FormData.append`, which is not DOM insertion | Narrowed to DOM-only APIs: `appendChild`, `insertBefore`, `replaceChildren`, `replaceWith`, `insertAdjacentElement`, `document.createElement`, `createPortal`. Mutation: adding `document.body.appendChild` fails it. |
| T3 | C1 `tsc`: `TS2339: Property 'key' does not exist on type '{ provider: "cloudinary"; … }'`; `TS2554: Expected 1 arguments, but got 0`; mock returning `Promise<void>` | The unit-test fixtures still had the S3 presigned-PUT shape (`key`, `url`) after the provider switch | New `src/test/signed.ts` fixtures (`SIGNED`, `RESULT`) typed with the Zod-inferred `SignedUpload` / `UploadResult`, so `tsc` flags any future shape drift |
| T4 | C1, first full e2e run: the tool was killed at its 600 s foreground limit with no test output | The cold start of `npx firebase-tools@15` (emulator download) plus the suite exceeded the tool's foreground timeout. This was not a test failure. | Rerun in the background: 16/16 in 1.3 min |

## Verification of guards (mutation checks: remove the guard, watch a test fail)

| Guard | Mutation | Result |
|---|---|---|
| Admin API re-check of the uploaded resource (format, ≤ 5 MB, delivery host) | removed | `posts.test.js` "re-checks the stored resource…" fails |
| Timestamp back-dated by 3300 s (300 s effective signature life) | removed | 2 `cloudinary.test.js` tests fail (TTL; stale after 301 s) |
| Unique `(authorUid, clientId)` index | `unique` dropped | `idempotency.test.js` "concurrent submits … exactly one post" fails. The read-then-write check alone lets the 5-way race through. |
| Settle pending cards on delta | removed | 2 `feedReducer.test.ts` tests fail |
| Reaction rollback (clear the optimistic overlay on error) | cleared only on success | `sprint1.test.tsx` "rolls back a failed toggle" fails |
| `authenticate` on `POST /api/v2/media/sign` | removed | 2 `compliance.test.js` tests fail (first-handler check; 401 sweep) |
| Feed index `{ createdAt: -1, _id: -1 }` | removed | 2 `compliance.test.js` tests fail (index exists; IXSCAN with no SORT) |
| herokuapp ban | `https://…herokuapp.com/api` added to `config/pusher.js` | the scan fails |
| Rules 2 and 4 | `as any` plus `document.body.appendChild` added to `PostStream.tsx` | 3 rule tests fail |

## Spec notes

- **"Part 2, Slide 30 code contracts"** was not among the provided slides. The contract implemented is the one written on the HW1 slide itself. Each line is mapped to code and tests in `README.md`.
- **"R2/S3 presigned PUT URLs OR Cloudinary signed parameters"**: Cloudinary was chosen. The frontend line asks for a *native FormData* upload, and an S3 presigned PUT sends a raw body, not `FormData`. Cloudinary's upload API is a multipart `FormData` POST, so both lines hold literally.
- **"Short-lived"**: Cloudinary accepts any signed timestamp up to 1 h old and has no expiry parameter, so a signature made "now" lives for 1 h. The server signs `now − 3300 s`, leaving 300 s. This is tested with a fake clock against the stand-in, which applies Cloudinary's documented "Stale request" rule.
- **Size limit**: a Cloudinary signature cannot cap file size. `POST /api/v2/posts` therefore re-reads the resource through the Admin API, and anything over 5 MB or in another format is deleted and refused.
- **"Indexed on `{ createdAt: -1 }`"**: satisfied by `{ createdAt: -1, _id: -1 }`. Its leading key is `createdAt: -1`, and `_id` makes ties in the same millisecond deterministic for the feed's sort. A separate single-key index would duplicate it and cost every write. `explain()` shows the feed query uses it with no in-memory SORT.
- **Lost response**: the form shows "Posting failed" while the echo already shows the saved post. Retrying is safe because the API returns the same post (200). The duplicate cannot happen, and it is tested in both unit and e2e tests.
- **Carousel**: no auto-rotation, by design, so no pause control is needed under WCAG 2.2.2. Changing slide is announced through `aria-live="polite"`.

## Final verification (C3)

| Check | Result |
|---|---|
| Client unit (Vitest + Testing Library) | **101 passed** |
| API (Vitest + supertest + mongodb-memory-server + Cloudinary stand-in) | **55 passed** |
| E2E (Playwright, Microsoft Edge, axe WCAG 2.2 AA, zero console warnings) | **21 passed** |
| `tsc --noEmit` + `vite build` | clean |
| `check:bundle` (canary secret leak gate) | passed: 3 files, 7 canaries, 5 patterns |
