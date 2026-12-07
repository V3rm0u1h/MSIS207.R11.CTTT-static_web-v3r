# Exercise 2 Report — Realtime Messaging: WebSocket Leak, Firebase v10+, Change Streams

Verification run: 2026-12-07 · Windows 11 · Node 24.22 · Microsoft Edge (Playwright) · MongoDB single-node replica set via `mongodb-memory-server`

PRDs: [`docs/`](docs/) (written first, committed as `docs(prd): add Exercise 2 realtime messaging PRDs`).

## Commits

| # | Commit | Scope |
|---|--------|-------|
| 0 | `chore(ex2): scaffold messaging exercise from Sprint 2 reels project` | Base copy of `ex1` |
| — | `docs(prd): add Exercise 2 realtime messaging PRDs` | The 4 PRDs |
| 1 | `fix(realtime): scope pusher room subscription to roomId with cleanup` | PRD 01 · Ex 2.1 |
| 2 | `feat(auth): migrate to Firebase v10 modular auth SDK` | PRD 02 · Ex 2.1 |
| 3 | `feat(api): add validated message schema and token-verified routes` | PRD 03 · Ex 2.2 |
| 4 | `feat(stream): broadcast message inserts via change streams` | PRD 04 · Ex 2.2 (this report) |

## How to run

```bash
# API (Express 5 + Mongoose 8); dev:memory starts a replica set, no MongoDB install needed
cd server
cp .env.example .env        # optional: fill FIREBASE_PROJECT_ID and PUSHER_* (see below)
npm install
npm run dev:memory          # http://localhost:4000

# Frontend (React 19 + Vite), proxies /api to the API
cd ..
cp .env.example .env.local  # optional: fill VITE_PUSHER_* and VITE_FIREBASE_*
npm install
npm run dev

# Tests
npm test                    # frontend: 18 Vitest tests
cd server && npm test       # backend: 28 Jest tests (real replica set)
```

Without keys the app still runs. The Room view says that realtime and sign-in are not configured, and the message routes answer 503. For the full flow, provide:

| Where | Variables | Source |
|---|---|---|
| `server/.env` | `FIREBASE_PROJECT_ID` | Firebase console → Project settings |
| `server/.env` | `PUSHER_APP_ID`, `PUSHER_KEY`, `PUSHER_SECRET`, `PUSHER_CLUSTER` | Pusher dashboard → App Keys |
| `.env.local` | `VITE_PUSHER_KEY`, `VITE_PUSHER_CLUSTER` | Pusher (public key only) |
| `.env.local` | `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID` | Firebase Web App config, with Google sign-in enabled |

`.env`, `.env.local` and `.env.*` are gitignored; only the `.env.example` files are committed.

## Exercise 2.1 — Frontend

### Eliminate the WebSocket leak (PRD 01)

`src/hooks/useRealtimeRoom.js` contains the required hook verbatim. Its dependency array is `[roomId]` only, and cleanup runs `unbind_all` → `unsubscribe` → `disconnect`.

| Test (`useRealtimeRoom.test.jsx`) | Result |
|---|---|
| 10 re-renders with new callbacks, same room | 1 client, 1 live |
| Room A → B | A: `unbind_all` ×1, `unsubscribe('room-A')`, disconnected. B: new client subscribed to `room-B`. 1 live |
| 3 rooms, then unmount | 3 clients created, **0 live** |
| Key and cluster | Read from `import.meta.env` (`{ cluster: 'ap1' }` in the test) |

**Consumer safety.** `ChatRoom` passes a callback that never reads render-time state (it uses a functional `setMessages`), so capturing it once per room is correct. `RoomPane` is keyed by `roomId`, so a room switch resets the list and unmounts the old subscription first.

### Fix secret exposure

- No credential literals in `src/`: a grep for Pusher keys, `new Pusher('…')`, `cluster: '…'` and `AIza…` finds nothing.
- Keys come only from `import.meta.env.VITE_PUSHER_KEY` / `VITE_PUSHER_CLUSTER`.
- With no key, `ChatRoom` shows "Realtime not configured" and **never constructs Pusher** (tested).

### Modernize the auth SDK (PRD 02)

`src/lib/firebase.js` uses only `firebase/app` and `firebase/auth` modular imports: `initializeApp`, `getAuth`, `GoogleAuthProvider`, `signInWithPopup`, `signOut`, plus `connectAuthEmulator` for local development.

| Test (`AuthProvider.test.jsx`, mocked SDK) | Result |
|---|---|
| Initialisation | `initializeApp` ×1 with the env config. `onAuthStateChanged` ×1, unsubscribed on unmount |
| Sign-in | `signInWithPopup(auth, GoogleAuthProvider)`. The UI follows auth state (name + Sign out) |
| Popup closed by user | Silent. Other errors show `role="alert"` "Sign-in failed" |
| `VITE_FIREBASE_AUTH_EMULATOR_HOST` | `connectAuthEmulator('http://127.0.0.1:9099')` |
| Missing config | No SDK calls, no crash, button hidden |
| Source scan | No `firebase/compat`, `firebase.auth()`, `firebase.initializeApp` or `from 'firebase'` |

ID tokens are fetched on demand with `currentUser.getIdToken()`. They are never stored in state or `localStorage`.

## Exercise 2.2 — Backend

### Schema normalization (PRD 03)

`server/src/models/Message.js` has these fields:

- `roomId`: pattern `^[a-z0-9-]{1,40}$`, indexed
- `senderUid`
- `senderName`: trimmed, max 80
- `role`: `member | moderator | admin`, default `member`
- `text`: trimmed, 1–1000
- `{ timestamps: true }`, plus a `{ roomId: 1, createdAt: -1 }` history index

The tests reject 5 kinds of invalid document and confirm the index exists.

### Production security

`verifyFirebaseToken` calls `firebase-admin`'s `getAuth().verifyIdToken()`. All keys come from `process.env`, and missing variables are reported at start-up:

```
[config] FIREBASE_PROJECT_ID is not set: message routes will answer 503 (token verification disabled)
[config] PUSHER_APP_ID, PUSHER_KEY, PUSHER_SECRET, PUSHER_CLUSTER not set: realtime broadcasting disabled
```

| Test (`messages.test.js`) | Result |
|---|---|
| No `Authorization` / `Basic` header | 401 `Missing bearer token` |
| Forged token | 401 `Invalid or expired token`. The token is never echoed |
| Admin SDK not configured | 503, nothing written |
| Spoofed `senderUid` / `senderName` / `role` / `roomId` in the body | Ignored. Identity comes from the verified token |
| `role` custom claim | Valid claims are used. Unknown claims fall back to `member` |
| Bad text or room id | 400 via the central error middleware |
| History | Oldest → newest, per room, limit clamped to 1–100 |

The real Admin SDK was also exercised without mocks. It loads in Node and rejects a forged token with `auth/argument-error`.

### Resilient event streaming (PRD 04)

`server/changeStream.js` contains the required `Message.watch([{ $match: { operationType: 'insert' } }])` and `pusher.trigger(room-<roomId>, 'chat-message', { _id: doc._id.toString(), … })` code verbatim. A test checks the source text. Around that block:

- **Trigger failures.** The `pusher` the block calls is a wrapper that logs failures, so a Pusher error can never become an unhandled rejection that crashes Node.
- **Stream errors.** The driver auto-resumes transient errors. Anything else restarts the stream with exponential back-off, then **catches up** by re-broadcasting inserts newer than the last `_id` seen. The required `watch` call takes no options, so resume tokens can't be passed; clients de-duplicate by `_id`.
- **Shutdown.** The stream closes before the database connection.

| Test (`changeStream.test.js`, real replica set) | Result |
|---|---|
| Insert | Exactly **1** trigger: `room-general` / `chat-message` / `{ _id: <string>, text, senderName, createdAt }` |
| Update + delete | 0 triggers |
| `pusher.trigger` rejects | Logged, **0 unhandled rejections**, the next insert is still broadcast |
| Simulated stream error | New stream opened. The insert made during the outage is re-broadcast to `room-petition`. Live inserts resume |
| `stop()` | Later inserts are not broadcast |
| End to end: `POST /api/v2/rooms/handcam/messages` | 201, then exactly 1 broadcast with the token's `senderName` (body spoof ignored) |

### Frontend integration

`ChatRoom.integration.test.jsx` (mocked auth, `fetch` and Pusher) covers this flow:

1. The history `GET` carries `Bearer <fresh token>`.
2. The `POST` sends only `{ text }`, trimmed.
3. The message is **not** shown until the broadcast arrives, and a duplicate broadcast is shown once.
4. With realtime off, the server-confirmed document is shown.
5. A 401 on send shows "session has expired" and keeps the draft.
6. A failed history load shows an alert while live messages keep arriving.

## Live run (this machine)

API on `:4100` (replica set, keys not configured) and frontend on `:5175`:

- `/api/v2/health` → `{"status":"ok","db":"connected"}`
- `/api/v2/rooms/general/messages` → 503 `Authentication is not configured`, as designed without keys
- Reels and Archive work unchanged
- **Edge at 390 px and 1280 px:**
  - Room switching works, with no horizontal scroll and no control under 44 px.
  - **Zero console warnings or errors.**

## Limits

- **No real Pusher or Firebase run.** There were no Pusher or Firebase credentials on this machine, so the live Pusher round-trip and real Google sign-in were not exercised. The behaviour is covered with mocked SDKs (frontend) and a mocked `pusher.trigger` against a real replica set (backend). Fill in the variables above to run them for real.
- **Base project.** The slides 16–32 legacy code is not in this repository. The project builds on the Sprint 2 dashboard (`ex1`), and the legacy anti-patterns are described in the PRDs.
