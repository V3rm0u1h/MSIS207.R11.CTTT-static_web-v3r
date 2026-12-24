# LAB6 · HW1: #JusticeForHimassTanVuu Media Social Platform

Continues LAB6 Exercise 1's evidence feed (copied; `LAB6/EXERCISE/ex1` is unchanged). Work in progress. The full README comes with the final commit.

## Media upload: Cloudinary signed parameters

1. `POST /api/v2/media/sign` requires a Firebase Bearer token and returns 401 without one. It validates `{ contentType, size }` with Zod. It returns a Cloudinary upload URL plus signed form fields: `public_id`, `timestamp`, `allowed_formats`, `overwrite=false`, `api_key` and `signature`. The API secret never leaves the server. The timestamp is back-dated, so Cloudinary's one-hour window leaves the signature valid for only 300 s.
2. The browser posts a native `FormData` (the signed fields plus `file`) straight to Cloudinary with XHR. A `<progress>` bar shows real-time progress, and the upload can be cancelled.
3. `POST /api/v2/posts` takes `{ caption, sourceUrl?, mediaPublicId }`. The API reads the resource through the Admin API and checks that the id is the caller's, that the format is JPEG/PNG/WebP, that it is at most 5 MB and that it is on the delivery host. A resource that fails any check is deleted.

Locally, `server/src/dev/localCloudinary.js` stands in for Cloudinary on 127.0.0.1:7221. It verifies the signature, timestamp, file type and formats the same way the real service does. No real Cloudinary, Firebase or Pusher credentials are used.

## Run

```bash
npm install && npm --prefix server install
npm test                 # client unit tests
npm --prefix server test # API tests (in-memory MongoDB)
npx playwright test      # e2e in Edge; starts emulator, API stack and Vite
```
