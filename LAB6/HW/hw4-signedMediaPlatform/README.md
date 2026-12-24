# LAB6 · HW4: Signed Media Social Platform (#JusticeForHimassTanVuu Evidence Feed)

HW4 continues **HW1**. `LAB6/HW/hw1-mediaSocialPlatform` was copied here and left unchanged. This copy has its own ports, so both can run side by side. HW4 adds the two pieces of its code contract:

- **`server/src/routes/cloudinarySign.ts`**: `POST /api/v2/media/sign-cloudinary`. It checks the Firebase token, then returns Cloudinary signed parameters for the `evidence-feed` folder with a 1-hour TTL.
- **`src/components/EvidencePostCard.tsx`**: an accessible evidence card with an `aria-pressed` verify toggle.

The client upload now goes through the new route. HW1's `/sign` route is gone.

No cloud account is needed to run or test it. Locally, these stand-ins speak the real protocols:

| Stand-in | Port |
|---|---|
| Firebase Auth Emulator (project `demo-lab6-hw4`) | 9281 |
| In-memory MongoDB | started by the API |
| Pusher-protocol server | 6281 |
| Cloudinary upload/Admin/delivery API (`server/src/dev/localCloudinary.js`). It checks the signature (SHA-1 by default, as Cloudinary does), the 1-hour timestamp window, `allowed_formats`, `overwrite` and the file's real bytes, and stores assets as `folder/public_id` (fixed-folder mode). | 7281 |
| API | 4281 |
| Vite | 5281 |

Tests: **108** client Vitest, **66** API Vitest, **23** Playwright E2E (Edge), all passing.

## HW4 contract → implementation → test

| Contract / directive | Implementation | Proven by |
|---|---|---|
| `router.post('/sign-cloudinary', verifyFirebaseToken, …)`. **Zero-trust**: unverified requests get **401** | Mounted at `/api/v2/media`. `verifyFirebaseToken` (firebase-admin `verifyIdToken`) is the first handler. The route also checks the verified uid at runtime. | `server/tests/cloudinarySign.test.js` (missing, Basic, forged and empty tokens all get 401 with no signature); `compliance.test.js` (auth is first on every mutation); e2e `hw4.spec.ts` |
| `timestamp`, `folder = 'evidence-feed'`, `cloudinary.utils.api_sign_request(…)` | The real `cloudinary` v2 SDK signs `{ timestamp, folder }` **plus** a server-chosen `public_id` (`<uid>/<uuid>`), `allowed_formats=jpg,png,webp` and `overwrite=false`. Without these, one signature uploads any number of files of any type (see the audit, spec note S1). | An independent signer (`lib/cloudinarySignature.js`) reproduces the signature from the fields the browser sends. A replay adds no asset. The contract-shaped signature uploads 3 assets. Tampering with any field gives `Invalid Signature`. |
| Response `{ signature, timestamp, folder, apiKey, cloudName, ttl: 3600 }` | Exactly these fields, plus `publicId`, `assetId`, `allowedFormats`, `overwrite`, `uploadUrl` and `expiresAt`. `Cache-Control: no-store`. The secret is never included. | `cloudinarySign.test.js`; the client parses the response with a **strict** Zod schema (`SignedUploadSchema`: folder literal, `ttl ≤ 3600`, asset id = folder/publicId) |
| **Strict 1-hour TTL** (3600 s) | `timestamp` = now. Cloudinary rejects a signed request more than 1 h after its timestamp. | `cloudinary.test.js`: valid at 3599 s, `Stale request` at 3601 s |
| `process.env.CLOUDINARY_API_SECRET!` | Replaced. `createCloudinary` returns `null` unless every credential is set, and the route then answers **503**. With the contract's `!` and the variable unset, the SDK signs with the string `"undefined"`, which anyone can compute (spec note S2). | `cloudinarySign.test.js` (503, and a hash proof of the `"undefined"` signature); a source rule bans `process.env`, `!` and `any` in the route |
| `EvidencePostCard`: `article`, `h3` username, `time`, lazy `img`, caption `p`, `aria-pressed` button | `<article aria-labelledby=h3>`, `<time dateTime>` with a fixed `en-GB`/UTC format, `<img loading="lazy" className="media-preview">`, `<p className="caption">`, and a **Verify Evidence** `<button aria-pressed>` described by the author and the verification count, with an "Evidence Verified" badge while pressed | `src/components/EvidencePostCard.test.tsx` (structure, keyboard Space/Enter, constant name, description, own post, keyed list, zero console calls); e2e `hw4.spec.ts` (Tab, Space, Enter, persisted across reload, live to the author, axe WCAG 2.2 AA) |
| **WCAG 2.2 AA**, native lazy-loading, semantic ARIA state, **zero console debugging artifacts** | The contract card was corrected in four ways (spec notes S3–S6): the toggle label stays constant (APG); the alt text does not repeat the caption; `key` sits at the map site; the verified state lives in `PostCard` and the API, not in a local `useState` | Unit test spies on every console method. The e2e fails on any console call from app code, together with axe and zero warnings or errors. (Edge's own lazy-loading intervention message is attributed to the document, not to a script, and is ignored.) |

## Inherited from HW1 (still verified here)

### Frontend

| Requirement | Where | Proven by |
|---|---|---|
| React 19 `createRoot`, TS strict, Zod on all user inputs | `src/main.tsx`; `auth/schemas.ts` (sign-in, register); `lib/api.ts` `NewPostSchema` (post form); `SignRequest` limits; every network payload is parsed with Zod (`PostSchema`, `SignedUploadSchema`, upload result) | `src/test/rules.test.ts` (legacy purge); `feedUi.test.tsx` "validates with Zod before any request"; `auth.spec.ts` |
| Interactive feed with an incident Stories carousel | `stories/StoriesStrip.tsx`, built on the WAI-ARIA APG carousel: labelled region with `aria-roledescription="carousel"`, slides named "n of m: title", wrap-around Previous/Next, story bubbles with `aria-current`, polite live region, **no auto-rotation** | `stories/StoriesStrip.test.tsx`; e2e `hw1.spec.ts` "carousel works from the keyboard and passes axe" |
| WCAG 2.2 AA post cards: semantic `<button>`, `aria-pressed`, stable `_id` keys, zero console warnings | `feed/PostCard.tsx` renders `components/EvidencePostCard.tsx` (see above) and adds Like (toggle with `aria-pressed`) and Share (a plain action that reports "Link shared."). Each accessible name starts with the visible label. Keys are `_id`; pending cards use `pending-<clientId>`. | `sprint1.test.tsx`; `feedUi.test.tsx` (no React warnings); e2e `sprint1.spec.ts` (axe WCAG 2.2 AA, zero console warnings on two pages) |
| Native FormData upload with real-time progress | `lib/upload.ts`: XHR `POST` of a native `FormData` (signed fields plus `file`) straight to Cloudinary, using `upload.onprogress`. `feed/ImageUpload.tsx`: animated `<progress>`, cancel, reduced-motion aware. | `upload.test.ts`, `ImageUpload.test.tsx`; e2e `feed.spec.ts` (exact multipart part names, no `Authorization`), `sprint2.spec.ts` (3 MB progress, cancel) |
| Dynamic optimistic updates | Posts: a pending card (`aria-busy`) is added the moment the form submits. The server post with the same `clientId` replaces it, whether it arrives as the HTTP response or the Pusher echo. It is removed again on failure. Reactions: `aria-pressed` and the count flip at once and roll back on error with an alert. | `feedReducer.test.ts`, `sprint1.test.tsx`, `feedUi.test.tsx`; e2e `hw1.spec.ts` (pending → confirmed, 503 rollback, lost-response retry, Like rollback) |
| Delta-sync Pusher with cleanup and duplicate prevention | `feed/usePusherDelta.ts`: deferred connect, then `unbind_all`, `unsubscribe` and `disconnect` on unmount (StrictMode-safe). `feed/postDelta.ts`: dedupe by `_id`; newer `rev` wins. | `usePusherDelta.test.tsx`; e2e `feed.spec.ts` "closing a page disconnects its Pusher socket" |

### Backend

| Requirement | Where | Proven by |
|---|---|---|
| Express 5 + Mongoose 8 `Post` schema with `timestamps: true`, indexed on `{ createdAt: -1 }` | `server/src/models/Post.js`. The feed index is `{ createdAt: -1, _id: -1 }`: its leading key is `createdAt: -1`, and `_id` breaks ties so the order is stable. A second index, `{ authorUid: 1, createdAt: -1, _id: -1 }`, serves the per-author feed. | `tests/compliance.test.js`: timestamps; the index exists in MongoDB; `explain()` of the feed query shows IXSCAN and no in-memory SORT |
| Firebase Bearer auth on **all** mutations, 401 when unauthenticated | `middleware/auth.js` (`verifyIdToken`) | `tests/compliance.test.js` lists every non-GET route from the routers and checks two things: `authenticate` is the first handler, and no token, Basic or a forged token all get **401** and nothing is written |
| Zero GridFS, zero `*.herokuapp.com` | Server-side file storage was removed. `multer` is only used by the dev stand-in (devDependency). | `tests/compliance.test.js` scans the code, manifests and lockfiles of both client and API (comments stripped), and checks that no multer, GridFS or S3 SDK is a runtime dependency |

Further guarantees:

- After upload, `POST /api/v2/posts` re-reads the resource through the Admin API and checks owner, format, ≤ 5 MB and delivery host. Anything else is deleted. This is needed because Cloudinary cannot sign a size limit.
- `clientId` is an idempotency key. A unique `(authorUid, clientId)` index makes retries and concurrent double submits return the same post (`tests/idempotency.test.js`).

## Run

```bash
npm install && npm --prefix server install
npm test                   # client unit tests (Vitest + Testing Library)
npm --prefix server test   # API tests (in-memory MongoDB + Cloudinary stand-in)
npm --prefix server run typecheck   # tsc over the TypeScript route
npx playwright test        # e2e in Microsoft Edge; starts emulator, API stack and Vite
npm run build && npm run check:bundle   # production build + canary secret leak gate
```

To try it by hand: run `npm run emulators`, `npm --prefix server run dev:stack` and `npm run dev:stack`, then open http://localhost:5281.

For a real deployment, put the `VITE_*` values in an untracked `.env.local` (see `.env.example`). The API reads these server environment variables: `MONGODB_URI`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_SIGNATURE_ALGORITHM`, `PUSHER_*` and the Firebase Admin credentials. None of them is committed. Node ≥ 22.18 runs the TypeScript route directly, using built-in type stripping.

## Project rules

The rules in `LAB6/HW/Project_Rule.md` are enforced by `src/test/rules.test.ts`:

1. No `<div>` soup.
2. Strict type guards (Zod at every boundary, `Exact<>` schema/interface proofs).
3. No `innerHTML` or `dangerouslySetInnerHTML`.
4. One-way mounting: DOM order equals data order. Pending cards come first because they are the newest, and carousel slides are mounted in timeline order.

See `AI_AUDIT_FAILURE_4.md` for the failures found while building HW4 and how they were fixed. HW1's own audit stays in `LAB6/HW/hw1-mediaSocialPlatform/AI_AUDIT_FAILURE1.md`.
