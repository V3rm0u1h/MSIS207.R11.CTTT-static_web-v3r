# PRD 04 — Sprint 3: Real-Time Agentic Web Chat Workspace

Sprint 3 · Commit 4 · Integration & verification

## 1. Objective

Integrate and verify the full workspace end to end, with a real browser and a real WebSocket:

- `useRealtimeRoom` (Exercise 2.1)
- Firebase v10+ Auth (Exercise 2.1)
- MongoDB change-stream broadcasting (Exercise 2.2)
- The `sendSupportMessage` WebMCP tool (Exercise 3.2)

## 2. Deliverables

- **Local realtime stack** for running without cloud keys:
  - `server/src/dev/localPusher.js`: a minimal Pusher-protocol server (WebSocket + HTTP events API) used by both `pusher` (server) and `pusher-js` (browser).
  - Firebase **Auth Emulator** (`firebase-tools`, project `demo-*`, works offline).
  - `npm run dev:stack`: starts the replica set, local Pusher and API together.
- `src/components/AgentConsole.jsx`: a dev-only panel that acts as a simulated browser agent, listing and calling the registered WebMCP tools.
- `SPRINT3_REPORT.md` with the verification evidence.

## 3. Functional Requirements

### 3.1 Integration

- `ChatRoom` uses `useRealtimeRoom` (unchanged hook), signed-in posting, history, and live change-stream broadcasts.
- `searchEvidenceClips` and `sendSupportMessage` are registered at dashboard level.
- **Agent posts follow the normal path:**
  1. The consent dialog appears.
  2. On approval, the agent's POST goes out with the user's token.
  3. The change stream broadcasts the insert.
  4. The message appears once (de-duplicated by `_id`).
- **Local Pusher host:** in development only, `pusher-js` is pointed at the local server through a Vite alias wrapper. The hook keeps `new Pusher(import.meta.env.VITE_PUSHER_KEY, { cluster })` verbatim. Production builds use real Pusher.

### 3.2 Protocol verification

Measured in Microsoft Edge through Playwright's WebSocket events (the same data as the DevTools → Network → WS panel):

- Exactly **1** active WebSocket while 10 chat messages are sent and received in one room.
- No WebSocket is opened per message, and switching rooms closes the old socket before the new one opens.

### 3.3 Dual accessibility verification

- **Human (WCAG 2.2):**
  - The message list is `aria-live="polite"`.
  - Every control has an accessible name and a target of at least 44 px.
  - Focus is visible, and the consent dialog follows the PRD 02 rules.
  - An automated axe-core scan finds 0 serious or critical violations.
- **Agent:**
  - A WebMCP call to `sendSupportMessage` opens the consent dialog.
  - Cancel produces no POST. Approve produces exactly one POST and one broadcast.
  - Injection text is shown literally.

## 4. Constraints

- No production auth bypass: the emulator is used through official SDK settings (`connectAuthEmulator`, `FIREBASE_AUTH_EMULATOR_HOST`).
- The local Pusher server and the dev shim are development-only.
- No secrets committed.

## 5. Acceptance Criteria

- 10 messages over 1 WebSocket (recorded counts in the report).
- Agent-initiated message: Cancel → 0 POST. Approve → 1 POST, 1 broadcast, 1 rendered message.
- axe: 0 serious or critical violations. `aria-live="polite"` present.
- All unit, integration and end-to-end checks pass. The report documents how to reproduce them.

## 6. Git Commit

`feat(sprint3): integrate realtime agentic chat workspace`
