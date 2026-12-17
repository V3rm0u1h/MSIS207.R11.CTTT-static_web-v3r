# Deploying HW3 (live full-stack)

One container serves the API and the built SPA from the same origin (no
CORS). It needs four accounts that only the repository owner can create, so
no live URL is committed here. Everything below is configuration, and no
secret lives in the repo.

| Service | What to create | Values |
| --- | --- | --- |
| MongoDB Atlas | M0 cluster (a replica set, which change streams need) | `MONGODB_URI` (secret) |
| Firebase | Project, Web app, Authentication → Google provider on; add the deploy domain under *Authorized domains* | `FIREBASE_PROJECT_ID`, `VITE_FIREBASE_*` (public identifiers) |
| Pusher Channels | App | `PUSHER_APP_ID`, `PUSHER_KEY`, `PUSHER_SECRET` (secret), `PUSHER_CLUSTER`; `VITE_PUSHER_KEY`, `VITE_PUSHER_CLUSTER` |
| Render (or any Docker host) | Blueprint from `render.yaml`, or a Docker web service | enter every value in the dashboard |

`server/.env.example` and `.env.example` document every variable. Real
values go in the host's dashboard or in git-ignored `.env` files.

## Checks after the deploy

1. `GET /api/v2/health` → `{"status":"ok","db":"connected"}`.
2. `GET /api/v2/rooms/appeal-hub/messages` without a token → `401`.
3. Sign in with Google, send a message, and see it in a second browser.
   DevTools → Network → WS shows one socket.
4. `npx lighthouse https://<your-host>/ --only-categories=accessibility`
   should report ≥ 95. The local production-shaped run gives 100 (see
   `lighthouse/summary.json`).

The server refuses to start in production if any required variable is
missing or if `FIREBASE_AUTH_EMULATOR_HOST` is set (`assertProductionEnv`).

## Local, without any account

```bash
npm install && (cd server && npm install)
npx playwright test     # emulator + local Pusher + in-memory replica set, prod build served by Express
npm run lighthouse      # same production-shaped build; fails below accessibility 95
```
