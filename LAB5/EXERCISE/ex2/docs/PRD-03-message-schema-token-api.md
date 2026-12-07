# PRD 03 — Normalized Message Schema & Token-Verified API

Exercise 2.2 · Commit 3 · Backend

## 1. Objective

Upgrade the legacy slides 30–32 message server to the Express 5 + Mongoose 8 API with three changes:

- A validated `Message` schema.
- Routes that only accept requests carrying a valid Firebase ID token.
- All runtime keys loaded from `process.env`.

## 2. Deliverables

- `server/src/models/Message.js`
- `server/src/config/firebaseAdmin.js`
- `server/src/middleware/auth.middleware.js` (`verifyFirebaseToken`)
- `server/src/routes/message.routes.js`
- Updated `server/.env.example`
- Tests

## 3. Functional Requirements

### 3.1 Schema normalisation

Replace the legacy unvalidated `{ user, msg, time }` documents with:

| Field | Rule |
|---|---|
| `roomId` | String, required, `^[a-z0-9-]{1,40}$`, indexed |
| `senderUid` | String, required, max 128 |
| `senderName` | String, required, trimmed, max 80 |
| `role` | `'member' \| 'moderator' \| 'admin'`, default `'member'` |
| `text` | String, required, trimmed, 1–1000 characters |
| timestamps | `{ timestamps: true }` (`createdAt`, `updatedAt`) |

A compound index on `{ roomId: 1, createdAt: -1 }` serves room history.

### 3.2 Token verification

- `verifyFirebaseToken` reads `Authorization: Bearer <idToken>` and calls `getAuth().verifyIdToken(token)` from `firebase-admin`.
- On success it sets `req.user = { uid, name, role }`. `role` comes from a custom claim and defaults to `member`.
- A missing or malformed header returns 401 `{ error: 'Missing bearer token' }`.
- An invalid or expired token returns 401 `{ error: 'Invalid or expired token' }`.
- If the Admin SDK is not configured, it returns 503 `{ error: 'Authentication is not configured' }`.

### 3.3 Routes

- `GET /api/v2/rooms/:roomId/messages?limit=50`: requires a token. Returns the latest messages in ascending order (limit clamped to 1–100).
- `POST /api/v2/rooms/:roomId/messages`: requires a token. Body `{ text }` only.
  - `senderUid`, `senderName` and `role` come from the verified token, never from the body.
  - Returns 201 with the created document.
- Validation errors return 400 through the central error middleware.

### 3.4 Runtime configuration

- `FIREBASE_PROJECT_ID` is required. `GOOGLE_APPLICATION_CREDENTIALS` is optional (`verifyIdToken` only needs the project id).
- `FIREBASE_AUTH_EMULATOR_HOST` is honoured for local development.
- No key or secret appears in source code. Missing variables are reported at start-up.

## 4. Constraints

- Do not trust identity fields from the request body.
- Do not log ID tokens.
- Do not modify the existing Reels endpoints.

## 5. Acceptance Criteria

- The schema rejects missing fields, a bad `roomId`, empty or oversized text and an unknown role.
- 401 for no token or a bad token, 503 when unconfigured.
- POST ignores spoofed `senderUid`, `senderName` and `role` values in the body.
- GET returns the room's messages in order, isolated per room.
- The full Jest suite passes.

## 6. Git Commit

`feat(api): add validated message schema and token-verified routes`
