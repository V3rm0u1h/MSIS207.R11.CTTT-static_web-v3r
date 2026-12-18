# AI_AUDIT_FAILURE_2 — LAB6 Exercise 2 (MCP v2 server + ToolLoopAgent QA)

Real failures from the AI agent (Claude) while building `LAB6/EXERCISE/ex2`. Each one was caught by `tsc`, a test or a live MCP run. Every case uses the 4-part post-mortem from the slides.

Commits: `3c833e5` (2.1 server), `5bd0d3d` (2.2 agent), and `feat(lab6-ex2): DevTools MCP evidence, self-healing QA run and AI audit 2` (this commit).

---

## Case 1: `IncomingMessage` passed straight into `toNodeHandler`

1. **Prompt issued.** "Exercise 2.1: serve the MCP server over Streamable HTTP, bind 127.0.0.1, strict Origin validation, 403 on mismatch." My sub-step: wire `createMcpHandler` into a `node:http` server.
2. **Faulty AI output.**
   ```ts
   void nodeHandler(req, res);
   ```
   `tsc --noEmit` failed: `TS2379 ... Types of property 'method' are incompatible. Type 'string | undefined' is not assignable to type 'string'` (`exactOptionalPropertyTypes`). The first "fix" narrowed only `method`, and `tsc` failed again on `url`.
3. **Root cause.** The model copied the README snippet, which assumes a non-strict tsconfig, and did not read the adapter's `NodeIncomingMessageLike` type. It also patched one symptom at a time instead of reading the whole structural type.
4. **Verified fix.** In `src/http/createHttpServer.ts`, `method` and `url` are destructured, a request missing either gets **400**, and the narrowed object is passed on. `tsc --noEmit` is clean and `http.test.ts` passes (commit `3c833e5`).

## Case 2: `structuredContent` the model never sees

1. **Prompt issued.** "Format all tool outputs adhering to the MCP structuredContent spec", then (2.2) "agent submits targeted repair patches".
2. **Faulty AI output.**
   ```ts
   return { content: [{ type: 'text', text: summary }], structuredContent: structured };
   ```
   The agent test failed. The model received only `{"type":"content","value":[{"type":"text","text":"patched index.html (672 -> 692 bytes)"}]}`, so `"applied":true` and every lint finding were invisible to the LLM.
3. **Root cause.** The model assumed every host forwards `structuredContent` to the LLM. The `@ai-sdk/mcp` adapter forwards `content` only. The spec says a tool returning structured content SHOULD also serialise it into a text block, and the first version skipped that.
4. **Verified fix.** `ok()` in `src/server/createServer.ts` now emits `summary + "\n" + JSON.stringify(structured)` next to `structuredContent`. `server.test.ts` checks that the text JSON deep-equals `structuredContent`, and `qaAgent.test.ts` checks that the model sees `"applied":true` (commit `5bd0d3d`).

## Case 3: Invented Chrome DevTools MCP call shapes

1. **Prompt issued.** "Connect chrome-devtools-mcp to capture runtime performance metrics (LCP, INP traces), audit network waterfall, and monitor console errors."
2. **Faulty AI output.**
   ```ts
   call('navigate_page', { url });
   call('list_network_requests', {});
   call('performance_start_trace', { reload: true, autoStop: true });
   ```
   All four calls came back `isError: true`: `Input validation error: ... pageId: Invalid input: expected number, received undefined`.
3. **Root cause.** The arguments came from memory of an older chrome-devtools-mcp release. Version 1.17 requires `pageId` on page-scoped tools and opens pages with `new_page`. The model wrote the calls before it read `listTools()`.
4. **Verified fix.** I dumped the live `inputSchema`s, and the plan in `src/agent/selfHeal.ts` now calls `new_page` and passes `pageId` to `performance_start_trace`, `list_network_requests` and `list_console_messages`. `selfHeal.int.test.ts` passes against the real server (this commit).

## Case 4: Evidence that looked right but measured `about:blank`

1. **Prompt issued.** Same as Case 3: collect LCP for the page under test.
2. **Faulty AI output.**
   ```ts
   /(\d+): http:\/\/127\.0\.0\.1[^\s\\]*/.exec(out) ?? /(\d+): [^\s\\]+ \[selected\]/.exec(out); // fallback: return 1
   ```
   The run "succeeded" and printed a trace, but the trace was for `URL: about:blank` and reported only `CLS: 0.00`. The page list line is `2: QA fixture: evidence feed (http://127.0.0.1:…) [selected]`, and neither regex matches a title with spaces, so the silent fallback `1` picked the blank tab.
3. **Root cause.** The model guessed the output format and added a silent default. That kind of plausible-but-wrong output is what the slides call the verification tax. Separately, `scriptedModel` passed tool output through `JSON.stringify`, so the line anchors `^…$` never saw real newlines.
4. **Verified fix.** `pageIdFrom` now reads the line ending `[selected]` and **throws** `TypeError` when there is none, with no default. `scriptedModel` decodes `{type:'content'}` output to plain text. `report.test.ts` covers titles with spaces and the missing-page error. `selfHeal.int.test.ts` asserts `- LCP: <n> ms`, `- CLS: 0.00`, `feed.json [404]` and exactly one console error (this commit).

## Case 5: LF/CRLF: diff and patch silently not matching

1. **Prompt issued.** "Autonomous self-healing: … submits targeted repair patches for human review."
2. **Faulty AI output.** `before.split('\n')` in `lineDiff`, plus an `apply_patch` that only ever used `text.indexOf(search)`. Once the fixture had CRLF line endings, the integration test showed `-          <div …>\r` instead of the expected line. A multi-line LF `search` from a model would never match a CRLF file, so it would always end in `PATCH_NO_MATCH`.
3. **Root cause.** The model assumed LF everywhere. On this Windows checkout, files written in text mode (and Git with `autocrlf`) are CRLF.
4. **Verified fix.** `lineDiff` splits on `/\r?\n/`. `apply_patch` converts LF in `search`/`replace` to CRLF when the file uses CRLF. New tests: the CRLF case in `report.test.ts`, and `server.test.ts › matches an LF multi-line search against a CRLF file and keeps CRLF` (this commit).

## Case 6: Reaching for `@google/genai` `mcpToTool` (legacy v1 SDK)

1. **Prompt issued.** "Leverage @google/genai SDK natively supporting remote Streamable HTTP MCP connections."
2. **Faulty AI output.** The plan was `npm i @google/genai` and `mcpToTool(client)` with our v2 `Client`. The installed typings show `import type { Client } from '@modelcontextprotocol/sdk/client/index.js'` and `"@modelcontextprotocol/sdk": "^1.25.2"` as a peer dependency.
3. **Root cause.** The helper is typed against the legacy v1 SDK, which Exercise 2.1 forbids ("avoid legacy v1 @modelcontextprotocol/sdk which lacks support for the 2026-07-28 specification"). Following the slide literally would have reintroduced it.
4. **Verified fix.** I uninstalled `@google/genai`, and `node_modules/@modelcontextprotocol` now contains only `client`, `core`, `node` and `server`. Gemini runs through `@ai-sdk/google` in `src/agent/cli.ts`, and our server is reached with the AI SDK Streamable HTTP client (`connectWebDevToolsHttp`, `redirect: 'error'`). The README documents why. The live Gemini path was **not** run because no API key is available here (this commit).

## Case 7: Test written against the agent's own safety policy

1. **Prompt issued.** "Loop containment: … mandatory boundary limits `stopWhen: isStepCount(20)`."
2. **Faulty AI output.** The test used a tool named `ping` and expected 20 steps. It got `expected [DefaultStepResult] to have a length of 20 but got 1`.
3. **Root cause.** The allowlist policy correctly sends unknown tools to `'user-approval'`, so the loop paused after one step. The test was wrong, not the policy.
4. **Verified fix.** The containment test now uses a read-only tool name and asserts exactly 20 `doGenerate` calls and 20 executions. A separate test checks that an unknown tool pauses for approval after one step (commit `5bd0d3d`).

## Case 8: Playwright MCP artifacts written into the repo

1. **Prompt issued.** "Connect @playwright/mcp to extract structured accessibility trees via browser_snapshot."
2. **Faulty AI output.** The first `connectPlaywright()` passed no `--output-dir`. After the first run, `LAB6/EXERCISE/ex2/.playwright-mcp/page-*.yml` and `console-*.log` appeared in the working tree.
3. **Root cause.** Playwright MCP's default output directory is the cwd. The model did not check where the tool writes its side files.
4. **Verified fix.** The default is now `--output-dir <os.tmpdir()>/lab6-ex2-playwright-mcp`, and `.playwright-mcp/` is in `.gitignore`. `git status` stays clean after `npm test` and `npm run agent:qa` (commit `5bd0d3d`).
