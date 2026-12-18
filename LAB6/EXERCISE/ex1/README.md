# LAB6 · Exercise 1: Signed Direct Media Upload Pipeline

This exercise continues Exercise 0's social evidence feed (copied; `ex0` is unchanged) and replaces server-side file uploads with presigned direct-to-storage uploads.

**1.1 Presigned storage** (replaces legacy GridFS and multipart uploads):

1. `POST /api/v2/media/sign`: the client sends metadata only (`contentType`, `size`) and receives a presigned `PUT` URL. The URL is valid for 300 s and is bound to the exact Content-Type and Content-Length.
2. The browser uploads the bytes straight to S3/R2 with XHR, and the UI shows upload progress.
3. `POST /api/v2/posts` takes JSON `{ caption, sourceUrl?, mediaKey }`. The API checks that the key is the caller's, that the object exists (`HeadObject`), and that its magic bytes match an accepted image type. It then stores the post with the CDN `mediaUrl`.

**1.2 Express 5 / Mongoose 8 / multer 2.5:**

- No `useNewUrlParser`/`useUnifiedTopology`; Express 5 forwards async errors to the error handler.
- Post schema: `authorUid`, `mediaUrl`, `caption`, `timestamps`.
- Compound indexes back both feed sorts.
- `POST /api/v2/media/upload` is a multipart fallback using multer 2.5 with a 5 MB `fileSize` limit and file-type sniffing.

**Sprint 2:**

- Firebase Bearer and Zod guards on sign and post.
- An `ImageUpload` component: XHR streaming, an animated native `<progress>`, cancel, and announcements every 25 %.
- Status codes: 400 for oversized files or a bad MIME type, 401 without a token.
- A bundle secret-leak gate.

## Run locally (no cloud accounts)

```sh
npm install && npm --prefix server install
npm run emulators                 # Firebase Auth Emulator :9211 (needs Java)
npm --prefix server run dev:stack # API :4211, in-memory Mongo, Pusher :6211, R2 stand-in :7211
npm run dev:stack                 # Vite :5211 with .env.stack (demo values)
```

`server/src/dev/localObjectStore.js` is an S3/R2-compatible stand-in. It verifies SigV4 (presigned query and Authorization header) with its own implementation, separate from the AWS SDK that signs. It also enforces expiry, Content-Length and CRC32, and answers CORS preflight only for the Vite origin.

## Verify

```sh
npm test                    # vitest: components, XHR upload, rule scans, bundle gate
npm run check:bundle        # build with canary secrets in env; fail on any leak
npm --prefix server test    # signing, SigV4 stand-in, magic bytes, indexes, 400/401 matrix
npx playwright test         # Edge e2e; starts all local services itself
npm run build               # tsc --noEmit && vite build
```

## Production configuration

**Server** (`process.env` only):

- `MONGODB_URI`, `FIREBASE_PROJECT_ID`
- `S3_ENDPOINT` (e.g. `https://<account>.r2.cloudflarestorage.com`), `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`
- `MEDIA_PUBLIC_BASE_URL`
- `PUSHER_*`

**Client:** `VITE_*` values only (see `.env.example`). Media URLs are accepted only under `VITE_MEDIA_BASE_URL`.

**Bucket:** the R2/S3 bucket needs a CORS rule that allows `PUT` with a `content-type` header from the site origin.

Failures found while building are logged in `AI_AUDIT_FAILURE_1.md`.
