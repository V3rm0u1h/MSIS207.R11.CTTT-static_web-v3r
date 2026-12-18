# LAB6 · Exercise 0 — #JUSTICEFORHIMASSTANVUU Social Evidence Feed

React 19 + TypeScript (strict) + Vite client, Express 5 + Mongoose 8 API.
Covers slide 0.1 (createRoot, Zod auth, native `<dialog>`), 0.2 (native
FormData, keyed feed, Pusher delta sync + cleanup) and Sprint 1
(`<StoriesStrip/>`, `<EvidenceUploadForm/>`, `<PostStream/>`, aria-pressed
Like / Verify / Share, `usePusherDelta`).

## Run locally (no cloud accounts)

```sh
npm install && npm --prefix server install
npm run emulators                 # Firebase Auth Emulator :9211 (needs Java)
npm --prefix server run dev:stack # API :4211, in-memory Mongo, local Pusher :6211
npm run dev:stack                 # Vite :5211 with .env.stack (demo values)
```

## Verify

```sh
npm test                 # vitest: components, hooks, rule scans
npm --prefix server test # vitest + supertest + mongodb-memory-server
npx playwright test      # Edge e2e; starts the three servers above itself
npm run build            # tsc --noEmit && vite build
```

Real deployments use `.env.local` (see `.env.example`) for `VITE_*` values and
`process.env` on the server (`MONGODB_URI`, `FIREBASE_PROJECT_ID`,
`PUSHER_APP_ID`, `PUSHER_KEY`, `PUSHER_SECRET`, `PUSHER_CLUSTER`). Secrets are
never committed. Failures found while building: `AI_AUDIT_FAILURE_0.md`.
