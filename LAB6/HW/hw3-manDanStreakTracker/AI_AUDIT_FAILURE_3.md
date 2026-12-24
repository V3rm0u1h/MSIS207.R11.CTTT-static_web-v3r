# AI_AUDIT_FAILURE_3: HW3 Man Dan FC Streak Tracker, CI/CD & Observability

Scope: `LAB6/HW/hw3-manDanStreakTracker`. It is a new project. Earlier labs, and the HW2 files that were copied here (`agent/scriptedModel.ts`, `agent/runWithApprovals.ts`), are unchanged at their source. Commits:

- **C1** `6fc1747`: Sprint 1. The tracker (streak, standings, relegation watch, table), the Zod post contract, the Pusher delta hooks and the Express 5 / Mongoose 8 API.
- **C2** `2c10746`: Sprint 2. Presigned R2/S3 upload (2A + 2B) and Sentry RUM with Core Web Vitals, plus Playwright E2E.
- **C3**: Sprint 3. `mcp-audit-server`, the governed QA agent, AGENTS.md, CI (`.github/workflows/ci.yml`), the Lighthouse gate, README, `.env.example` and this file (the commit that adds this file).

This file lists only failures that actually happened while the AI (Claude) built this homework. Each one comes with the error output that exposed it. The usual rubric categories were checked against what really happened:

- **Pusher handler refetching** (N+1 refetch storms): not generated. `rules.test.ts` guards it ("the feed hook never refetches").
- **`multer` / GridFS uploads through the API**: not generated. ESLint `no-restricted-imports` and `agent/governance.test.ts` guard it.
- **stdout logging in the MCP stdio server**: not generated. `rules.test.ts` ("no process.stdout in the MCP server") and the redirect in `index.ts` guard it.

Those categories are therefore **not** claimed. The real failures follow, in the 4-part format: **(1) Prompt issued → (2) Faulty AI output → (3) Architectural root cause → (4) Verified manual fix (commit + tests).**

Verification stack (no cloud accounts, no API key):

- Vitest (jsdom + node), 115 tests.
- Playwright, 7 headless E2E tests, running against:
  - the Firebase Auth emulator;
  - in-memory MongoDB;
  - a local Pusher-protocol server;
  - a local S3-compatible store that verifies SigV4 independently;
  - a local Sentry envelope ingest.
- axe-core with the WCAG 2.2 AA tags.
- Lighthouse 13.
- A scripted `MockLanguageModelV4` that drives the real `ToolLoopAgent` against the real MCP server over stdio.

---

## Failure 1: `useSocialFeed` render loop crashed the test worker (heap out of memory)

1. **Prompt issued.** Sprint 1 asks `useSocialFeed` to start from `initialPosts`, then merge Pusher `'inserted'` events with `safeParse` and dedupe by `_id`. Sprint 1's contract (`useState(initialPosts)`) ignores a snapshot that arrives after the first render, so the AI was asked to keep the feed in sync with a late snapshot.
2. **Faulty AI output.** C1 (first version) synced props into state inside an effect:
   ```ts
   useEffect(() => { setPosts((prev) => mergePosts(prev, initialPosts)); }, [initialPosts]);
   ```
   `mergePosts` always returned a new array. The hook test renders `renderHook(() => useSocialFeed([post('a', 1)]))`, with an inline array. After about 144 s the Vitest worker died:
   ```
   FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory
   Error: Worker exited unexpectedly with exit code 134 ... src/hooks/hooks.test.tsx
   Tests  28 passed (37)
   ```
3. **Root cause.** The state update always produced a new identity, which forced a re-render. A caller that passes a fresh array on each render then retriggers the effect, so the loop never ends. The app itself passed a stable `NO_POSTS` constant, which hid the bug until a test used an inline array. The first repair returned `prev` when nothing was added. It passed the tests, but ESLint `react-hooks/set-state-in-effect` then flagged both feed hooks ("Calling setState synchronously within an effect can trigger cascading renders"). Copying props into state was the defect itself, not just the new identity.
4. **Verified fix (C1 `6fc1747`).**
   - State now holds only the live Pusher deltas. The feed is derived: `useMemo(() => mergePosts(live, initialPosts))` in `useSocialFeed`, and `dedupeMatches([...initialMatches, ...live])` in `useMatchFeed`.
   - Regression test in `hooks.test.tsx`: "an inline snapshot array settles", with renders < 6.
   - ESLint runs with `--max-warnings 0`.

## Failure 2: CLS 0.314 ("poor"), caught by the Sentry RUM the homework asked for

1. **Prompt issued.** "@sentry/react with browserTracingIntegration() and Core Web Vitals (LCP, INP, CLS) under matchday traffic spikes"; "WCAG 2.2 AA (Lighthouse ≥ 95)".
2. **Faulty AI output.** C2 (first version) of `App.tsx` rendered these at once: a header subtitle reading "Loading season…", the reactions section and the footer. The dashboard (three cards and a 20-row table) was inserted above them when `/api/v2/league` resolved. The CLS span that `e2e/sentry.spec.ts` read from the local Sentry ingest:
   ```
   op ui.webvital.cls  browser.web_vital.cls.value = 0.3144306720136104
   cls.source.1 = footer.site-footer
   cls.source.2 = main.layout > section.card.reactions
   cls.source.3 = header.site-header > p.muted
   ```
3. **Root cause.** The layout had no reserved space for asynchronous content, and the header text swapped when data loaded. Every element below the dashboard moved once data arrived. A unit test cannot see this; only a real layout in a real browser can. A second, smaller problem hid it at first: CLS is reported only on a real page hide, and a synthetic `visibilitychange` sent no CLS span. The test now navigates to `about:blank`.
4. **Verified fix (C2 `2c10746`).**
   - The header text is now static.
   - One loading placeholder reserves the viewport (`min-height: 100dvh`).
   - Fan reactions render only after the league data has settled.
   - CLS is now **0**. `e2e/sentry.spec.ts` asserts CLS < 0.1 from the envelope, along with LCP and INP.
   - Mutation: restoring the old layout gives CLS 0.265, and the E2E fails (`Expected: < 0.1`).
   - Lighthouse accessibility scores 100 on mobile and on desktop.

## Failure 3: StrictMode closed the shared Pusher socket mid-handshake

1. **Prompt issued.** Sprint 1: "cleanup with unbind_all, unsubscribe, disconnect". Two hooks (`posts`, `matches`) share one connection.
2. **Faulty AI output.** C1's `acquirePusher` reference count disconnected synchronously when the count reached 0. The E2E console-warning gate (zero warnings) failed in dev:
   ```
   WebSocket connection to 'ws://127.0.0.1:6241/app/local-key?protocol=7...' failed:
   WebSocket is closed before the connection is established.
   ```
3. **Root cause.** React 19 StrictMode mounts, unmounts and remounts every effect. The unmount dropped the count to 0 and closed a socket that was still connecting. The remount then opened a second socket. The contract's "disconnect in cleanup" holds for a single owner. It is wrong for a connection that two hooks share across a StrictMode replay.
4. **Verified fix (C2 `2c10746`, `src/lib/realtime.ts`).**
   - Disconnect is deferred by one task (`setTimeout(0)`) and cancelled if the connection is acquired again first.
   - The test uses `renderHook(..., { reactStrictMode: true })` and asserts that the replayed mount → unmount → mount creates exactly one socket and never calls `disconnect`; a real unmount still runs `unbind_all`, `unsubscribe`, `disconnect`.
   - Mutation: a synchronous disconnect makes the test fail. See harness fault T4 for why the first version of this test could not catch it.

## Failure 4: the Sprint 3A stdio wiring could not negotiate MCP 2026-07-28

1. **Prompt issued.** Sprint 3A: `McpServer({ name: 'mcp-audit-server', version: '2.0.0' })`, `registerTool('check_env_leaks', …)`, `StdioServerTransport`.
2. **Faulty AI output.** C3 (first version) of `mcp-audit-server/src/index.ts` followed the slide literally:
   ```ts
   const server = createAuditServer(readServerEnv());
   await server.connect(new StdioServerTransport());
   ```
   `server.test.ts` failed with a client pinned to the current revision:
   ```
   × negotiates protocol revision 2026-07-28 with a pinned v2 client
   SdkError: Version negotiation failed: the server did not offer pinned protocol version 2026-07-28
   via server/discover (no fallback in pin mode)
   ```
3. **Root cause.** In `@modelcontextprotocol/server` 2.x, a server wired by hand to a transport speaks only the 2025-era `initialize` handshake. Era selection (`server/discover` for 2026-07-28, `initialize` for older clients) lives in `serveStdio`. It pins one instance from a server factory to each connection. The contract shape is a v1 habit that still compiles, still works with old clients, and silently drops the current revision.
4. **Verified fix (C3).**
   - `serveStdio(() => createAuditServer(env), { transport: new StdioServerTransport(), onerror })` keeps the contract's transport and adds era negotiation.
   - `server.test.ts` passes 14/14, covering three cases:
     - a pinned 2026-07-28 client;
     - `isError` with `Scan failed: …`;
     - a clean stdout.
   - AGENTS.md states the revision as **2026-07-28**.

## Failure 5: a malformed diff from the model surfaced as `INTERNAL` instead of `PATCH_INVALID`

1. **Prompt issued.** Sprint 3A guardrails: "isError on failure", so that a failed tool call can be recovered. The agent must be able to tell a mistake it can fix (regenerate the diff) from a server fault.
2. **Faulty AI output.** C3 (first version) of `applyPatch.ts` called `parsePatch(diff)` without a guard. The approved path of `agent/qaFlow.int.test.ts` returned:
   ```
   Scan failed: INTERNAL: apply_patch failed (New line count did not match for hunk at line 3; expected 7 but got 6)
   ```
   The diff in the test was wrong: its hunk header claimed 7 lines for a 6-line hunk (harness fault T8). The tool's answer was wrong too: `jsdiff` *throws* on a lying hunk header rather than returning no patches. The classification code was never reached, and the generic guard labelled the error a server fault.
3. **Root cause.** Error classification assumed that malformed input yields an empty parse. An LLM writes exactly this kind of off-by-one hunk header. Telling it `INTERNAL` suggests it should stop, not regenerate.
4. **Verified fix (C3).**
   - `parsePatch` is wrapped and its error mapped to `ToolFailure('PATCH_INVALID', 'Malformed unified diff: …')`.
   - New regression in `tools.test.ts`: a "lying" hunk header must reject with `PATCH_INVALID` and leave the file untouched.
   - Mutation: removing the wrapper makes that test fail (1 failed, 7 passed).
   - The test diff was corrected to `@@ -3,6 +3,6 @@`. The end-to-end approved run now ends with `Patched src/ReactionCard.tsx (+1 -1).`

## Failure 6: the Core Web Vitals E2E was flaky on GitHub's Linux runner

1. **Prompt issued.** "GitHub Actions CI … headless Playwright E2E on every PR" and "Core Web Vitals (LCP, INP, CLS)".
2. **Faulty AI output.** C2's `e2e/sentry.spec.ts` produced long interactions with `Emulation.setCPUThrottlingRate(6)` and flushed CLS/INP by navigating to `about:blank`. It passed 3/3 locally (Edge and Chrome). CI then failed twice:
   - Run `51650852563` (`758ff72`): the only public output was `Process completed with exit code 1`. That led to commit `0516756`, which adds the `github` reporter and a log-tail annotation.
   - Run `51654291889` (`43bc145`), with the new annotations:
     ```
     ✘ e2e/sentry.spec.ts:9:3 › … reports the pageload with LCP, CLS and INP … (17.3s)
     Error: expect(received).toBe(expected)   Expected: true   Received: false
     - Timeout 15000ms exceeded while waiting on the predicate
     > 25 | await expect.poll(async () => has((await sentrySpans(request)).spans), { timeout: 15_000 }).toBe(true);
     ✘ … (retry #1)
     ```
   Run `51652742515` (`0516756`) had passed in between.
3. **Root cause.** The test depended on two things that vary with the machine:
   - **The interaction duration.** A 6× slowdown of an already fast click does not reliably reach the 40 ms Event Timing threshold, so INP may never exist.
   - **Delivery during an unload.** CLS and INP are sent on page hide. Navigating away means Sentry's request must survive the unload, and on the runner it sometimes did not.

   An observability test must control its own inputs. This one inherited them from the CI machine.
4. **Verified fix (C3 follow-up commit).**
   - A test-only capture handler busy-waits 120 ms on each click, so every interaction is long on any machine.
   - The page hide is signalled while the page stays alive (`visibilityState` = hidden, `visibilitychange`, `pagehide`), so the envelope is sent by a live page.
   - The assertions are unchanged (LCP > 0, INP present with `interaction_type: click`, CLS < 0.1).
   - Stability: 12/12 in Chrome and 8/8 in Edge with `--repeat-each`, plus the full suite 7/7. CI result: see the README's CI section.

---

## Smaller faults caught by tests during development

T1–T9 are test-harness faults: the test was wrong, not the product. T10–T11 were small product faults caught before their commit. Each one was found because a test failed, or failed to fail.

| # | Where | What went wrong | Fix |
|---|---|---|---|
| T1 | `streak.test.ts` | The `matchFactory` was called inside an array literal, so entries declared earlier got *later* kickoffs, and 3 streak tests failed (expected 2 got 1, expected 1 got 0, expected 0 got 1). | Build the fixtures in kickoff order. |
| T2 | `standings.test.ts` | Expected movement −2. The team was 4th after matchday 1, so the true movement is −1. | Corrected the expectation, with the reasoning in a comment. |
| T3 | `App.test.tsx` | Env was read once at module load, so `vi.stubEnv` had no effect. | `readRaw()` reads per call. |
| T4 | `hooks.test.tsx` | A `<StrictMode>` wrapper in `renderHook` does **not** replay effects, so the synchronous-disconnect mutation still passed 10/10. The test was vacuous. | `renderHook(…, { reactStrictMode: true })`. The log now reads `mount,unmount,mount`, and the mutation fails. |
| T5 | `upload.spec.ts` | `request.postDataBuffer()` is `null` for a `File` body. | Assert on the bytes the CDN serves instead. |
| T6 | `tracker.spec.ts` | The StrictMode dev double-fetch of `/api/v2/league` broke the "no refetch" count. | Assert no *additional* request after the result. |
| T7 | `sentry.spec.ts` | INP was intermittently absent: interactions under 40 ms are not in Event Timing. | First CDP CPU throttling (stable 3/3 locally, but not on CI: see Failure 6), then a deterministic 120 ms handler. |
| T8 | `qaFlow.int.test.ts` | The hand-written diff had a wrong hunk header (see Failure 5). | `@@ -3,6 +3,6 @@`. |
| T9 | `qaFlow.int.test.ts` | Asserted that no fake value appears in the scan output, but Heroku URLs are reported unredacted on purpose: they are an endpoint to remove, not a credential. | Assert the three credentials are redacted and the URL is reported. |
| T10 | `workspace.ts` tests | A missing path outside the workspace returned `NOT_FOUND` before `OUTSIDE_WORKSPACE`, which leaks whether the path exists. | Lexical containment check before `realpath`. |
| T11 | `auditWcag.ts` | `AxeBuilder` threw "Please use browser.newContext()" on a bare page. | Run each audit in its own context inside `try/finally`. |

## Mutation checks (each guard has a test that fails without it)

| Guard | Mutation | Result |
|---|---|---|
| Viewport reservation (CLS) | Restore the old layout | CLS 0.265, `sentry.spec.ts` fails |
| Presigned PUT binds `Content-Length` | Drop it from `signableHeaders` | 2 media tests fail |
| No Sentry span for presigned URLs | Remove `shouldCreateSpanForRequest` | `sentry.test.ts` fails |
| Deferred Pusher disconnect | Disconnect synchronously | `hooks.test.tsx` fails (after T4) |
| `serveStdio` era negotiation | `server.connect(transport)` | pinned 2026-07-28 test fails |
| `PATCH_INVALID` for a malformed diff | Remove the `parsePatch` guard | `tools.test.ts` fails |
| Rule 3 sink scan still catches code | Add `e['innerHTML'] = …` to a server file | `rules.test.ts` Rule 3 fails |

## Contract defects fixed in the code (spec notes, not AI failures)

- **Sprint 1.** `z.string().url()` and `.datetime()` are deprecated in Zod v4; the code uses `z.url()` and `z.iso.datetime()`. `useState(initialPosts)` ignores a late snapshot (see Failure 1).
- **Sprint 2A.** The contract's `MediaUpload` had several gaps, all fixed:
  - no MIME check before signing;
  - no `res.ok` checks;
  - `setUploading(false)` was not in `finally`;
  - progress never updated, because `fetch` has no upload progress (fixed with XHR);
  - the returned `publicUrl` was never persisted.
- **Sprint 2B.**
  - `SignRequestSchema.parse` throws inside an Express 5 async route, which gives a 500. The error handler maps `ZodError` to 400.
  - `new S3Client({ region: 'auto' })` alone has no R2 endpoint or credentials.
  - The presigned PUT did not bind `Content-Length`, so the 5 MB limit could be bypassed with a larger body. The signature now binds it, and the server reads the stored bytes to check the type.
- **Sprint 3A.** `catch (err: any)` breaks strict typeguards. The `dir` argument was not confined to the workspace. `server.connect` gives no 2026-07-28 support (Failure 4).
- **Sprint 3B.** The model id `anthropic/claude-3-5-sonnet-20241022` is a retired gateway id; the CLI defaults to `claude-opus-5-6`. AGENTS.md "at the repository root" conflicts with the rule against changing shared root files. It is placed at the project root, with a note.
- **HW3 CI: the Web Vitals E2E was flaky on the Linux runner.** See Failure 6 above.
- **HW3 CI.** The workflow file must live at the repository root (`.github/workflows/ci.yml`) for GitHub to run it, which is the one root-level addition. It runs only inside this project's folder.
- **Live URL.** Not claimed. The static build and Pages command are documented in the README; publishing needs the owner's accounts.
