# LAB6 · HW1: #JusticeForHimassTanVuu Media Social Platform

HW1 builds on LAB6 Exercise 1's evidence feed. `LAB6/EXERCISE/ex1` was copied here and left unchanged. The client is React 19 with TypeScript strict and Zod. The API is Express 5 with Mongoose 8. Auth is Firebase v10+ modular on the client and Admin v14 on the server. Realtime deltas go through Pusher. Images upload directly from the browser to Cloudinary.

No cloud account is needed to run or test it. Locally, these stand-ins speak the real protocols:

| Stand-in | Port |
|---|---|
| Firebase Auth Emulator | 9221 |
| In-memory MongoDB | started by the API |
| Pusher-protocol server | 6221 |
| Cloudinary upload/Admin/delivery API (`server/src/dev/localCloudinary.js`), which checks signature, timestamp, file type and `allowed_formats` like the real service | 7221 |
| API | 4221 |
| Vite | 5221 |

## Requirement → implementation → test

### Frontend

| Requirement | Where | Proven by |
|---|---|---|
| React 19 `createRoot`, TS strict, Zod on all user inputs | `src/main.tsx`; `auth/schemas.ts` (sign-in, register); `lib/api.ts` `NewPostSchema` (post form); `SignRequest` limits; every network payload is parsed with Zod (`PostSchema`, `SignedUploadSchema`, upload result) | `src/test/rules.test.ts` (legacy purge); `feedUi.test.tsx` "validates with Zod before any request"; `auth.spec.ts` |
| Interactive feed with an incident Stories carousel | `stories/StoriesStrip.tsx`, built on the WAI-ARIA APG carousel: labelled region with `aria-roledescription="carousel"`, slides named "n of m: title", wrap-around Previous/Next, story bubbles with `aria-current`, polite live region, **no auto-rotation** | `stories/StoriesStrip.test.tsx`; e2e `hw1.spec.ts` "carousel works from the keyboard and passes axe" |
| WCAG 2.2 AA post cards: semantic `<button>`, `aria-pressed`, stable `_id` keys, zero console warnings | `feed/PostCard.tsx`, `feed/PostStream.tsx`. Like/Verify/Share are `<button>`s with `aria-pressed` and `aria-busy`. Each accessible name contains the visible label. Keys are `_id`; pending cards use `pending-<clientId>`. | `sprint1.test.tsx`; `feedUi.test.tsx` (no React warnings); e2e `sprint1.spec.ts` (axe WCAG 2.2 AA, zero console warnings on two pages) |
| Native FormData upload with real-time progress | `lib/upload.ts`: XHR `POST` of a native `FormData` (signed fields plus `file`) straight to Cloudinary, using `upload.onprogress`. `feed/ImageUpload.tsx`: animated `<progress>`, cancel, reduced-motion aware. | `upload.test.ts`, `ImageUpload.test.tsx`; e2e `feed.spec.ts` (exact multipart part names, no `Authorization`), `sprint2.spec.ts` (3 MB progress, cancel) |
| Dynamic optimistic updates | Posts: a pending card (`aria-busy`) is added the moment the form submits. The server post with the same `clientId` replaces it, whether it arrives as the HTTP response or the Pusher echo. It is removed again on failure. Reactions: `aria-pressed` and the count flip at once and roll back on error with an alert. | `feedReducer.test.ts`, `sprint1.test.tsx`, `feedUi.test.tsx`; e2e `hw1.spec.ts` (pending → confirmed, 503 rollback, lost-response retry, Like rollback) |
| Delta-sync Pusher with cleanup and duplicate prevention | `feed/usePusherDelta.ts`: deferred connect, then `unbind_all`, `unsubscribe` and `disconnect` on unmount (StrictMode-safe). `feed/postDelta.ts`: dedupe by `_id`; newer `rev` wins. | `usePusherDelta.test.tsx`; e2e `feed.spec.ts` "closing a page disconnects its Pusher socket" |

### Backend

| Requirement | Where | Proven by |
|---|---|---|
| Express 5 + Mongoose 8 `Post` schema with `timestamps: true`, indexed on `{ createdAt: -1 }` | `server/src/models/Post.js`. The feed index is `{ createdAt: -1, _id: -1 }`: its leading key is `createdAt: -1`, and `_id` breaks ties so the order is stable. A second index, `{ authorUid: 1, createdAt: -1, _id: -1 }`, serves the per-author feed. | `tests/compliance.test.js`: timestamps; the index exists in MongoDB; `explain()` of the feed query shows IXSCAN and no in-memory SORT |
| `POST /api/v2/media/sign` → short-lived **Cloudinary signed parameters** | `routes/media.js`, `config/cloudinary.js`. Parameters are signed with SHA-256: `public_id` (server-chosen, owned by the user), `timestamp`, `allowed_formats=jpg,png,webp` and `overwrite=false`. The secret stays on the server. Cloudinary accepts a timestamp for 1 h, so it is back-dated to leave a **300 s** window. | `tests/cloudinary.test.js` (Cloudinary's documented signature example, TTL, tamper → 401, stale after 301 s); `posts.test.js` |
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
npx playwright test        # e2e in Microsoft Edge; starts emulator, API stack and Vite
npm run build && npm run check:bundle   # production build + canary secret leak gate
```

To try it by hand: run `npm run emulators`, `npm --prefix server run dev:stack` and `npm run dev:stack`, then open http://localhost:5221.

For a real deployment, put the `VITE_*` values in an untracked `.env.local` (see `.env.example`). The API reads these server environment variables: `MONGODB_URI`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `PUSHER_*` and the Firebase Admin credentials. None of them is committed.

## Project rules

The rules in `LAB6/HW/Project_Rule.md` are enforced by `src/test/rules.test.ts`:

1. No `<div>` soup.
2. Strict type guards (Zod at every boundary, `Exact<>` schema/interface proofs).
3. No `innerHTML` or `dangerouslySetInnerHTML`.
4. One-way mounting: DOM order equals data order. Pending cards come first because they are the newest, and carousel slides are mounted in timeline order.

See `AI_AUDIT_FAILURE1.md` for the failures found while building this homework and how they were fixed.
