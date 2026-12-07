# Sprint 3 Report: Agentic Chat Workspace (Exercises 3.1 and 3.2)

All results below come from a real run on Windows 11 using Microsoft Edge (driven by Playwright),
a real WebSocket, the Firebase Auth Emulator, and a MongoDB replica set with change streams.
The raw output of the latest run is in `e2e/sprint3.results.json`.

## What was delivered

| Exercise / PRD | Deliverable |
| --- | --- |
| 3.1 / PRD 01 | `src/hooks/useEvidenceMcp.js` registers the read-only `searchEvidenceClips` WebMCP tool on `navigator.modelContext` (the required code is kept verbatim). `src/mcp/queryClips.js` returns MCP text content; it is GET-only, validated, and capped at 20 clips. |
| 3.2 / PRD 02 | `src/mcp/sendSupportMessage.js` is state-mutating: the required `execute` awaits `requestUserInteraction` before any network call. `ConsentDialog` is a native modal `<dialog>`: Cancel has focus first, Escape cancels, and the prompt is rendered as plain text. A dev-only WebMCP shim is used for browsers without native support. |
| 3.2 / PRD 03 | `public/llms.txt` covers the API schemas, WebMCP tools, rate limits and agent security policy. `express-rate-limit` is enforced at 10 posts/min per uid and 30 endorsements/min per IP, returning 429 with `RateLimit-*` headers. The UI was refactored to React 19 with Tailwind v4 CSS Modules (`@reference` + `@apply`, no preflight) and `lucide-react` icons; styled-components and phosphor-react are absent, and a test guards this. |
| Sprint 3 / PRD 04 | `useRealtimeRoom` (verbatim), Firebase v10+ modular Auth, change-stream broadcasting, and the `sendSupportMessage` tool are all integrated. A local stack runs without cloud keys: a Pusher-protocol server, the Auth Emulator, and a replica set. `AgentConsole` is a dev-only simulated agent. `e2e/sprint3.e2e.mjs` is the end-to-end test. |

## Protocol verification: 1 WebSocket for 10 messages

The socket counts come from Playwright's `page.on("websocket")` events (the same data as DevTools → Network → WS), cross-checked against the local Pusher server's `/stats` endpoint.

| Measurement | Result |
| --- | --- |
| POSTs for 10 chat messages | **10** |
| `chat-message` frames received on the socket | **10** |
| Each message rendered | **exactly once** (de-duplicated by `_id`) |
| WebSockets opened *during* the 10 messages | **0** |
| Active WebSockets after 10 messages (browser / server) | **1 / 1** |
| Server connection counter during the messages | unchanged (`2 → 2`) |
| After switching rooms | old socket closed; 1 active socket, subscribed only to `room-petition` |
| After leaving the Room tab | **0** active sockets |

> **Note on the second socket at page load.** In development, React 19 StrictMode mounts, unmounts and remounts every effect. The first socket is therefore disconnected right away by the hook's own cleanup. The browser logs "WebSocket is closed before the connection is established" for it. The production build does not use StrictMode's double mount, so only one socket is opened.

## Accessibility (WCAG 2.2)

**Human checks**

- The message list is `<ol aria-live="polite" aria-relevant="additions">` with an accessible name. It is always mounted, so the first message is announced too.
- The list is focusable with `tabIndex=0`, so keyboard users can scroll it. axe reported `scrollable-region-focusable` before this fix.
- Every visible control is at least **44×44 px**. The reel controls are 48 px.
- Focus rings are visible. The reel buttons use a 3 px `#8ab4f8` outline; it was briefly white because a `transition` animated `outline-color`, and that is now fixed.
- Icons are `aria-hidden`, and every button has a text name.

**axe-core scans** (`wcag2a/aa`, `wcag21a/aa`, `wcag22aa`): **0 violations** on each of:
- Room (signed in, 10 messages)
- the open consent dialog
- Reels

**Agent-initiated messages** (interactive approval, triggered by a real `navigator.modelContext.callTool("sendSupportMessage", …)`)

| Step | Result |
| --- | --- |
| Agent call | opens a **modal** consent dialog; **Cancel** has focus first |
| Prompt-injection text (`<img onerror>`, "IGNORE PREVIOUS INSTRUCTIONS") | shown literally, 0 `<img>` elements |
| Escape / Cancel | tool rejects with `Action canceled by user`, **0 POST** |
| Approve and post | resolves `posted: true`, **1 POST, 1 broadcast, 1 rendered message** |
| WebSockets after the agent message | still **1** |
| `searchEvidenceClips` (read-only) | returns matching clips, using GET only |

**End-to-end result:** **27/27 checks passed** on two consecutive runs. There were no console warnings or errors other than the StrictMode socket messages explained above.

## Automated tests

- **Frontend (Vitest):** 43 tests in 8 files. They cover the WebMCP registration and cleanup, the consent gate (no fetch before approval, cancel rejects), the dev shim, the realtime hook, and the UI refactor guards.
- **Server (Jest + mongodb-memory-server):** 34 tests in 5 suites. They cover the atomic endorse route, the authenticated messages API, the change stream with a replica set, rate limits (the 11th post returns 429, other users are unaffected, the disable flag is ignored in production, and `llms.txt` matches the enforced numbers), and the local Pusher round-trip.
- **Production build:** contains none of the dev shim, `AgentConsole`, local Pusher wrapper, or emulator host.

## How to reproduce

You need three terminals from `LAB5/EXERCISE/ex3`:

```bash
npm install && (cd server && npm install)
npm run emulators                    # 1: Firebase Auth Emulator on :9099 (demo-ex3, offline)
cd server && npm run dev:stack       # 2: replica set + local Pusher :6001 + API :4200
npm run dev:stack                    # 3: Vite (mode "stack", uses .env.stack) on :5176
npm run e2e                          # 4: end-to-end test (system Microsoft Edge)
npm test && (cd server && npm test)  # unit and integration tests
```

`.env.stack` contains only demo or emulator values, which is why it is committed. Real keys belong in `.env`, which is git-ignored (see the `.env.example` files).

## Limitations

- **No cloud keys on this machine.** I did not run against real Pusher or Firebase projects. The local stack speaks the same protocols, and the server uses the official `pusher` and `firebase-admin` SDKs; only the host and the emulator setting change.
- **Dev stack rate limit.** The dev stack raises the message limit to 30/min (via `RATE_LIMIT_MESSAGES_PER_MIN`) so the end-to-end run can send 11 posts in a minute. The production default of 10/min is enforced and covered by `rateLimit.test.js`.
- **Native WebMCP support.** Browsers do not ship `navigator.modelContext` yet. The tools register only when it exists; the dev shim supplies it for testing, and production builds never include the shim.
