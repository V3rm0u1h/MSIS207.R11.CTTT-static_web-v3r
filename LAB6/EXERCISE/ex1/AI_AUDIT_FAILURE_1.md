# AI_AUDIT_FAILURE_1 — Exercise 1 (1.1 Presigned Storage · 1.2 Express 5 / Mongoose 8 / Multer · Sprint 2 Signed Upload)

Scope: `LAB6/EXERCISE/ex1`. It is a copy of ex0; ex0 itself is unchanged. Commits:

- **C1** `f574425`: presigned direct-to-storage flow (1.1).
- **C2** `ce82ac4`: Mongoose schema and indexes, multer 2.5 limits, magic bytes (1.2).
- **C3**: "Sprint 2 signed direct media upload pipeline" (the commit that adds this file).

This file lists only failures that actually happened while the AI (Claude) generated this exercise, each with its error text or a failing test as evidence. The slide's example categories were checked against what really happened:

- **Deprecated `gridfs-stream`**: not generated. ex0 used multer and disk, and ex1 removes server-side storage entirely.
- **Legacy `ReactDOM.render`**: not generated.
- **Omitted Multer limits**: not generated. Every multer instance has `limits.fileSize`, and a test scans for it.

Those categories are therefore **not** claimed here. The real failures are below, each as a 4-part post-mortem: **(1) Prompt issued → (2) Faulty AI output → (3) Architectural root cause → (4) Verified manual fix (commit + tests).**

Verification stack (no cloud accounts):

- Firebase Auth Emulator `:9211`.
- API dev stack `:4211` with in-memory MongoDB.
- Local Pusher server `:6211`.
- Local S3/R2 stand-in `:7211`. It has its **own** SigV4 verifier, so URLs signed by the AWS SDK are checked by independent code.
- Vite `:5211`.
- Playwright on Microsoft Edge with axe-core.

---

## Failure 1: the presigned PUT did not bind Content-Type, and carried an empty-body CRC32

1. **Prompt issued.** Slide 1.2: "Bind ContentType in the signature; expiresIn ≤ 300s". Slide 1.1: the browser uploads the binary directly to R2/S3.
2. **Faulty AI output.** The first AI-written signing call was the obvious one:
   ```js
   getSignedUrl(s3, new PutObjectCommand({ Bucket, Key, ContentType: "image/png", ContentLength: 1234 }), { expiresIn: 300 })
   ```
   It produced:
   ```
   ...&X-Amz-SignedHeaders=content-length%3Bhost&x-amz-checksum-crc32=AAAAAA%3D%3D&x-amz-sdk-checksum-algorithm=CRC32&x-id=PutObject
   ```
   - **Content-Type is not signed**, so a holder of the URL can upload `text/html` under an image key.
   - `AAAAAA==` is the CRC32 of an **empty** body, so S3/R2 rejects the real image bytes (`BadDigest`).
3. **Root cause.** Two SDK defaults combine here:
   - The presigner signs only `host` plus the headers it needs. `ContentType` becomes a request header but is not in `SignedHeaders` unless it is added to `signableHeaders`.
   - Since `@aws-sdk/client-s3` 3.729, `requestChecksumCalculation` defaults to `WHEN_SUPPORTED`, which computes a checksum of the body known at presign time. That body is empty.
   Setting `ContentType` on the command looks like binding the type, but it isn't.
4. **Verified fix (C1).**
   - What changed in `server/src/config/storage.js`:
     - `signableHeaders: new Set(["content-type","content-length"])`.
     - `requestChecksumCalculation` and `responseChecksumValidation` set to `"WHEN_REQUIRED"`.
     - In C2, `signPut` also throws `RangeError` outside 1..300 s.
   - Tests in `server/tests/objectStore.test.js`:
     - `binds Content-Type and Content-Length in SignedHeaders, no empty-body checksum` (asserts `content-length;content-type;host`, `X-Amz-Expires=300`, no `x-amz-checksum-crc32`).
     - `rejects a different Content-Type than the one signed` (403).
     - `rejects a body of a different size than signed` (403).
   - Mutation checks:
     - Removing `signableHeaders` makes **2 tests fail**.
     - Removing the checksum setting makes **4 tests fail**: the stand-in answers `BadDigest`, as R2 would.
   - E2E `image goes browser → storage directly…` asserts the browser's real PUT URL has `X-Amz-SignedHeaders=content-length;content-type;host` and `X-Amz-Expires ≤ 300`.

## Failure 2: widening `mediaUrl` let a forged delta point `<img>` at any host

1. **Prompt issued.** Slide 1.1 step 3: the post stores the **CDN URL** of the uploaded object instead of a local `/media/` path.
2. **Faulty AI output.** The client `PostSchema` changed from `/^\/media\/…$/` to `z.url({ protocol: /^https?$/ })`. The existing ex0 test caught it: `usePusherDelta › drops malformed payloads (Rule 2: typeguard before render)` failed with `expected "vi.fn()" to not be called at all, but actually been called 1 times`. The payload `mediaUrl: "https://evil.example/x.png"` now passed validation and would have been rendered.
3. **Root cause.** Moving media to a different origin (the CDN) relaxed the runtime guard from "our path" to "any URL". The trust boundary was dropped instead of moved to the new origin. Pusher payloads are untrusted input (Project Rule 2), and an arbitrary image host is a tracking-pixel and content-injection vector.
4. **Verified fix (C1).**
   - What changed: `isTrustedMediaUrl()` in `src/feed/types.ts` accepts only URLs under `VITE_MEDIA_BASE_URL`, rejecting look-alike prefixes and `..` segments. With no base configured it accepts nothing.
   - Tests: `src/feed/types.test.ts` (other host, `evidence-evil` prefix, `cdn.example.evil.com`, traversal, unconfigured), and the original hook test passes again.

## Failure 3: reading the whole `import.meta.env` object made any env-prefix mistake leak every secret

1. **Prompt issued.** Sprint 2: "zero bundle leaks of the R2 secret or Cloudinary secret". Slide 0.1: secrets only from `VITE_` env vars.
2. **Faulty AI output.** `src/lib/env.ts` and `src/lib/pusher.ts` (from ex0) used `import.meta.env` as a default-parameter **object**:
   ```ts
   export function readFirebaseConfig(env: Record<string, unknown> = import.meta.env)
   ```
   The new gate `scripts/check-bundle-secrets.mjs` was mutation-tested by widening `envPrefix` to `["VITE_","S3_","CLOUDINARY_"]`, and reported:
   ```
   Bundle secret leak check FAILED (6):
     assets\index-clH-n8hT.js: value of S3_SECRET_ACCESS_KEY
     assets\index-clH-n8hT.js: value of CLOUDINARY_API_SECRET
     assets\index-clH-n8hT.js: value of CLOUDINARY_URL ...
   ```
3. **Root cause.** Vite replaces `import.meta.env.X` with a literal per key, but a bare `import.meta.env` reference becomes the **entire** exposed env object. One prefix misconfiguration then ships every matching secret, even ones the code never reads. Using the object as a convenient default turned a config mistake into a full leak.
4. **Verified fix (C3).**
   - What changed:
     - Both modules now read each variable by its static name (`import.meta.env.VITE_FIREBASE_API_KEY`, …).
     - The gate also refuses any `VITE_*SECRET|PRIVATE|PASSWORD|TOKEN*` name in `.env*` files. A planted `.env.local` with `VITE_R2_SECRET_ACCESS_KEY=…` made it exit with code 1.
   - Tests and checks:
     - Re-running the same `envPrefix` mutant now **passes**, because nothing unreferenced is inlined.
     - Rule test `reads env vars by static name, never the whole import.meta.env object`.
     - `src/test/bundle.test.ts` runs the gate on every `npm test` (7 canaries plus 5 secret patterns).

## Failure 4: the reduced-motion test passed while measuring nothing

1. **Prompt issued.** Sprint 2: "React ImageUpload … shows an animated progress bar".
2. **Faulty AI output.**
   - The animation was put only on `progress::-webkit-progress-value`, and the e2e read it with `getComputedStyle(el, "::-webkit-progress-value").animationName`.
   - The main test failed: `Expected: "upload-stripes" Received: "none"`.
   - The sibling test `reduced motion stops the progress stripes` asserted `"none"` and **passed**. It passed vacuously, because that call returns `"none"` whether or not the animation runs.
3. **Root cause.** Chromium's `getComputedStyle` supports a fixed set of pseudo-elements (`::before`, `::after`, `::marker`, …), not vendor shadow parts like `::-webkit-progress-value`. For those it reports the host element's style. The test measured a value that could never differ, so it could not fail.
4. **Verified fix (C3).**
   - What changed: a measurable element-level animation `upload-pulse` on `<progress class="is-active">` (the stripes stay as decoration), disabled under `prefers-reduced-motion`.
   - Tests:
     - The main e2e asserts `animationName === "upload-pulse"` while uploading.
     - The reduced-motion e2e asserts the element is in the same `is-active` state **and** `animationName === "none"`, so it now fails if the media query is removed.

---

## Test-harness faults (AI-written tests that were wrong, not the app)

| # | Evidence | Cause | Fix |
|---|----------|-------|-----|
| T1 | `TypeError: sign(...).expect is not a function` ×3 | The helper was declared `async`, so it returned a Promise instead of supertest's chainable Test | Return the Test |
| T2 | `isTrustedMediaUrl(url, undefined)` → `expected true to be false` | `undefined` triggers the default parameter (the configured base) | Use `null` for "unconfigured" |
| T3 | Index explain test: `expected '…' to contain 'authorUid_1_createdAt_-1__id_-1'` | On a near-empty collection the candidate plans tie. A fresh-DB probe showed the IXSCAN on that index wins. | Seed 200 posts across 20 authors. Stable over 3 runs; the mutation (dropping the index) fails it. |
| T4 | `No "ACCEPTED_IMAGE_TYPES" export is defined on the "../lib/api" mock` | A full `vi.mock` in the auth test dropped the new export | Partial mock (`...await orig()`) |
| T5 | `ReferenceError: require is not defined` | `require()` inside an ESM Playwright helper | Static `import { crc32, deflateSync } from "node:zlib"` |
| T6 | `Expected: > 3040870.4  Received: 3001518` | Asserted MiB for a "3 MB" file | Assert `> 3_000_000` and `< 5 MiB` |

## Spec notes

- **R2 vs Cloudinary.** The slide allows either. R2 (S3 API) was chosen. Cloudinary would replace `storage.js` with a signed-parameters upload, and the same leak gate already canaries `CLOUDINARY_API_SECRET` and `CLOUDINARY_URL`.
- **GHSA-qvfw-j98x-7q72.** The slide gives the advisory id and the fixed floor (multer ≥ 2.3.0). The installed version is 2.5.0, and a test asserts it is ≥ 2.3.0. The advisory's details were not re-researched here, so nothing more is claimed about them.
- **"Matches Part 2 slides 24–25".** Those slide images were not provided. The flow follows the slide text.
- **Bucket CORS.** Real R2/S3 needs a bucket CORS rule allowing `PUT` with a `content-type` header from the site origin. The stand-in enforces the same rule (preflight is 403 for other origins).

## Final verification (C3)

- Client `npx vitest run` → **86 passed**. This includes the XHR uploader, ImageUpload (progress, 25 % announcements, cancel, revoke), the rule scans, and the bundle-leak gate.
- Server `npm --prefix server test` → **49 passed**:
  - SigV4 stand-in: type/size/key/signature tampering, expiry, wrong secret, CORS;
  - magic bytes; the multer fallback (413/415/400);
  - the 400/401 sign matrix; IXSCAN on both feed indexes; legacy-option scan; multer ≥ 2.3.0.
- E2E in Edge `npx playwright test` → **16 passed**:
  - direct PUT (signed headers, no Authorization header to storage, JSON-only API bodies);
  - disguised-PNG rejection with the object deleted;
  - a 3 MB throttled upload showing a mid-flight progress value, an animation, 25 % announcements and axe-clean;
  - cancel with nothing stored; reduced motion;
  - the 400/401 matrix through the proxy;
  - all ex0 auth and Sprint 1 tests.
- `npm run build` succeeds, and `npm run check:bundle` passes.
