# HW3: Man Dan FC Streak Tracker (CI/CD & Observability)

A real-time tracker for a fictional club, Man Dan FC, in an invented 20-team league:

- **Losing-streak counter**: the current run of consecutive defeats, plus the longest run and recent form.
- **Relegation watch**: the club's movement against the previous matchday, the team 2nd from bottom, and the points gap to safety.
- **League table**: the relegation zone is marked visually and for screen readers.
- **Fan reaction stories**: signed-in fans post a photo after the match. The photo goes straight to R2/S3 with a presigned URL, and every open browser receives the post live.

The project also contains the Sprint 3 tooling:

- **`mcp-audit-server`**: an MCP server with three tools that scan for secrets, audit WCAG and apply patches.
- **A governed QA agent**: it uses those tools, and a human must approve every patch before it is written.

The season, the teams and the results are invented (deterministic seed 2026). Nothing refers to a real club or real people.

## Quick start

```bash
npm ci
npm run typecheck && npm run lint && npm run test   # 115 Vitest tests, no accounts or API keys
npx playwright test                                 # 7 headless E2E tests on the local stack (needs Java 21 for the Auth emulator)
npm run build:static && npm run lighthouse          # accessibility gate (>= 95)
```

Running the app:

| Mode | Command | What runs |
|---|---|---|
| Local stack | `npm run emulators`, `npm run api:stack`, `npm run dev:stack` | Firebase Auth emulator (9241), in-memory MongoDB plus Express 5 API (4241), local Pusher-protocol server (6241), local S3-compatible store (7241), local Sentry ingest (8241), Vite (5241) |
| Static demo | `npm run build:static`, `npm run preview` | The bundled season only, with no backend. This is the build for GitHub Pages. |
| Production API | `npm run api` | Express 5 on `MONGODB_URI`, using real Firebase Admin, Pusher, R2/S3 and Sentry values from `.env.example` |
| MCP server | `npm run mcp:stdio`, `npm run mcp:http` | `mcp-audit-server` over stdio, or Streamable HTTP on `127.0.0.1:4841/mcp` |
| QA agent | `npm run agent:qa -- --route /` | ToolLoopAgent with Claude (`claude-opus-5-6`). Credentials: `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart` |

The Playwright config starts the three local-stack processes by itself.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    App["React 19 app<br/>(StrictMode, createRoot)"]
    Sentry["@sentry/react<br/>browserTracing + Web Vitals"]
  end
  App -- "GET /api/v2/league, /api/v2/posts<br/>(Zod-parsed)" --> API["Express 5 API"]
  App -- "POST /api/v2/media/sign<br/>Bearer Firebase ID token" --> API
  App -- "PUT file to presigned URL<br/>(120 s, Content-Type + Content-Length signed)" --> R2[("R2 / S3")]
  R2 -. "CDN URL" .-> App
  API -- "verifyIdToken" --> Firebase["Firebase Auth"]
  API -- "Mongoose 8" --> Mongo[("MongoDB<br/>posts, matches")]
  API -- "HEAD + Range GET<br/>sniff bytes" --> R2
  API -- "trigger 'posts'/'inserted'<br/>'matches'/'result'" --> Pusher["Pusher"]
  Pusher -- "deltas (safeParse, dedupe by _id / rev)" --> App
  Sentry -- "spans: pageload, LCP, INP, CLS" --> Ingest["Sentry"]
```

### Real-time data flow

The data moves in one direction:

1. The first render uses a snapshot: `GET /api/v2/league` and `GET /api/v2/posts`.
2. After that, Pusher carries deltas only.
   - A published result increments the match's `rev`. The client merges by `rev` (`mergeMatch`), so a stale or duplicate event can never undo a newer one.
   - Posts are deduplicated by `_id`.
   - A Pusher handler never refetches.
3. The streak and the table are computed from the match list (`src/domain/streak.ts`, `standings.ts`). They are never stored, so they cannot drift apart.

Each hook keeps only the live deltas in state and derives the feed with `useMemo(merge(live, snapshot))`. AI_AUDIT_FAILURE_3, Failure 1 explains why. One Pusher socket is shared by reference count. The disconnect waits one task, so the StrictMode mount → unmount → mount cycle does not close the socket mid-handshake (Failure 3).

### Upload (Sprint 2)

- **Client (`MediaUpload.tsx`)**: it checks size and MIME type (≤ 5 MB, image/jpeg/png/webp) and then asks for a signature. It uploads with XHR so it can show progress, and saves only the CDN `publicUrl`.
- **Signing (`server/routes/media.ts`)**: the server checks the Firebase token, validates `{ mimeType, size }` with a strict Zod schema and signs a `PutObjectCommand`. The URL expires after 120 s, and the signature binds `Content-Type` and `Content-Length`, so a client cannot upload more bytes than it declared. The key has the form `evidence/<uid>/<timestamp>.<ext>`.
- **Persisting (`POST /api/v2/posts`)**: the server accepts only a `mediaUrl` under `CDN_BASE_URL` whose key matches the caller's own uid. It reads the stored object's first bytes, and if they are not the declared image type it deletes the object and rejects the post.
- **Secrets**: R2 credentials live only on the server, and the browser never sees them.

### Observability

`src/observability/sentry.ts`:

- `browserTracingIntegration()` reports pageload and navigation spans, plus LCP, INP and CLS.
- `tracesSampler` raises the sample rate inside the **matchday window**, from 1 h before to 2.5 h after a Man Dan kickoff. That is when traffic spikes, and it is what is worth seeing.
- Presigned upload URLs are never sent to Sentry:
  - no span is created for them (`shouldCreateSpanForRequest`);
  - breadcrumbs are scrubbed;
  - `dataCollection` sends no headers, bodies, cookies or query strings.
- `createRoot(container, rootErrorHandlers)` sends React's uncaught, caught and recoverable errors to Sentry.

`e2e/sentry.spec.ts` reads the real envelopes from the local ingest and asserts three things:

- LCP, INP and CLS are present, with CLS < 0.1;
- trace headers are sent to `/api` only;
- no `X-Amz-Signature` ever appears in an envelope.

### MCP server and QA agent (Sprint 3)

The rules are in [AGENTS.md](AGENTS.md), and `agent/governance.test.ts` keeps that file in step with the code.

- **`mcp-audit-server`** (`{ name: 'mcp-audit-server', version: '2.0.0' }`, MCP 2026-07-28 over stdio and Streamable HTTP). Its tools:
  - `check_env_leaks`: scans for provider key formats, private keys, Heroku URLs and `VITE_*SECRET` values in `.env` files. Values are redacted in the result.
  - `audit_wcag`: runs axe-core with the WCAG 2.2 AA tags in Edge or Chrome, on the loopback app origin only.
  - `apply_patch`: applies one unified diff with no fuzz and refuses `innerHTML`-style sinks.
  - Every path argument is confined to the workspace. Failures return `isError: true` with `Scan failed: ...`. The HTTP transport binds 127.0.0.1 and answers 403 to a foreign `Origin`.
- **`agent/qaAgent.ts`**: a `ToolLoopAgent` with `stopWhen: isStepCount(15)` and `toolApproval: { applyPatch: 'user-approval' }`. The terminal prompt shows the full diff and only a typed `y` approves.
  - Tests drive the real agent with a scripted model, so no API key is needed.
  - `agent/qaFlow.int.test.ts` runs the whole chain: agent → MCP stdio server → axe in a browser → patch. It covers the denied path and the approved path.

### CI

`.github/workflows/ci.yml` sits at the repository root and runs on every pull request and on pushes that touch this folder:

- **verify job**:
  1. `npm run typecheck` (tsc --noEmit)
  2. `npm run lint` (ESLint, zero warnings)
  3. `npm run test` (Vitest: streak edge cases, API, MCP, governance)
  4. `npm run build:static && npm run lighthouse` (accessibility ≥ 95; reports uploaded as an artifact)
- **e2e job** (needs verify): Java 21 for the Auth emulator, then `npx playwright test` headless on Chrome.
- In CI, Playwright's `github` reporter turns each failing test into a check-run annotation, and a failing run also posts the log tail. Both can be read without repository access.
- Green CI after the Web Vitals fix (AI_AUDIT_FAILURE_3, Failure 6): `ci` #51655786978, commit `9fc394e`. All 7 E2E tests passed with no retries.

### Accessibility (WCAG 2.2 AA)

- Semantic landmarks. The streak is a `role="status"` live region.
- The table has a caption and `th scope`. The focus team is marked with `aria-current`, and relegation rows carry a visually hidden "(relegation zone)".
- The scroll region is focusable, with a visible focus ring (2.4.7 / 2.4.11).
- The upload form uses `useId` labels and announces errors.
- CLS is 0 because the viewport is reserved while loading.
- axe-core with the WCAG 2.2 AA tags finds zero violations in the E2E run. Lighthouse accessibility scores 100 on mobile and on desktop for the static build.

## Live URL

No live URL is claimed: publishing needs the repository owner's accounts. The static demo is ready for GitHub Pages:

```bash
VITE_BASE=/MSIS207.R11.CTTT-static_web-v3r/LAB6/HW/hw3-manDanStreakTracker/ npm run build:static
```

To publish, enable Pages (Settings → Pages) and deploy `dist/`. The full stack also needs Firebase, Pusher, R2 and Sentry projects. Their variables are listed in [.env.example](.env.example).

## Layout

```
src/            React app: types (Zod), domain (streak, standings, season), hooks, components, observability
server/         Express 5 API: routes (posts, league, media), models (Mongoose 8), middleware (Firebase auth), dev/ local stand-ins
mcp-audit-server/  MCP server: check_env_leaks, audit_wcag, apply_patch; stdio + HTTP entries
agent/          QA agent (ToolLoopAgent), approval loop, terminal prompt, CLI, governance tests
e2e/            Playwright: tracker, upload, Sentry Web Vitals
fixtures/       audit-target with deliberate WCAG defects (copied to temp dirs by tests)
scripts/        Lighthouse gate
```

## Contract notes

- `z.string().url()` and `.datetime()` from the slides are deprecated in Zod v4. The code uses `z.url()` and `z.iso.datetime()`.
- The slides' model id, `anthropic/claude-3-5-sonnet-20241022`, is retired. The CLI defaults to `claude-opus-5-6`, and `--model` or `QA_MODEL` override it.
- Sprint 3A's `server.connect(new StdioServerTransport())` cannot negotiate MCP 2026-07-28. The entry uses `serveStdio` over the same `StdioServerTransport`.
- AGENTS.md is at the root of this project, not the repository: earlier labs must not be modified. The placement note in AGENTS.md explains this.
- AI_AUDIT_FAILURE_3.md lists the other contract defects and the failures that really happened while building this homework.
