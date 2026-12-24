# LAB6 · HW2: Custom Web-Dev MCP Server & QA Agent

An MCP server with three typed tools for web QA, and a governed AI SDK 7 `ToolLoopAgent` that uses them. The server is built on `@modelcontextprotocol/server` 2.6 and speaks MCP revision **2026-07-28** (older clients fall back to the 2025 handshake). Agent rules are in [`AGENTS.md`](AGENTS.md).

## Requirement → implementation → test

### Tools

| Requirement | Where | Proven by |
|---|---|---|
| `scan_env_secrets`: read-only AST + regex scanner for exposed API keys, unmasked tokens, uncommitted `.env` | `src/tools/envSecrets.ts`. **Regex pass** over raw text, comments included: AWS, Google, GitHub, Stripe, Slack, Anthropic keys, PEM private keys, JWTs. **AST pass** (`@babel/parser`, TS + JSX): secret-named variables or properties given string literals, `"Bearer <token>"` literals, `import.meta.env.VITE_*SECRET*` (inlined into the client bundle), secrets passed to `console.*`. **`.env` check**: tracked by git → high; uncommitted but not git-ignored → high; git-ignored → info. Values are always redacted. | `envSecrets.test.ts`: a planted workspace (a real git repo) with every rule hit and no false positives on env reads or placeholders; no secret appears in the JSON; the workspace is byte-for-byte unchanged after a scan |
| `audit_wcag_route`: Playwright accessibility-tree inspection for WCAG 2.2 AA | `src/tools/wcagRoute.ts`. Opens the route in Microsoft Edge (Playwright, 375 px). Parses `locator('body').ariaSnapshot()` and checks: unnamed controls and images (4.1.2, 1.1.1), a main landmark, an h1, heading order (1.3.1). Also runs axe-core with the `wcag2a`/`2aa`/`21a`/`21aa`/`22aa` tags. Routes are joined to a **loopback** base, so they cannot change the host. | `wcagRoute.test.ts`: parser and rule units; SSRF attempts (`//evil`, `http://evil`, `javascript:`) refused; real Edge run finds the planted defects, and the clean page passes |
| `propose_a11y_patch` [MUTATING]: unified diff, gated behind explicit human approval | `src/tools/a11yPatch.ts`. Writes `a/`+`b/` unified diffs (`diff`) to `.a11y-patches/` and **never edits the source**. Matches CRLF. Refuses no-match, ambiguous match, path escapes and "fixes" that add XSS sinks or clickable `<div>`s. Annotated `readOnlyHint: false`. | `a11yPatch.test.ts`: the patch passes `git apply --check`; the source is unchanged; every refusal case is covered |

### Governance

| Requirement | Where | Proven by |
|---|---|---|
| `ToolLoopAgent` with `stopWhen: isStepCount(15)` | `src/agent/qaAgent.ts` | `qaAgent.test.ts`: a model that never stops is cut off at exactly 15 model calls. Mutation: removing `stopWhen` gives 20, the SDK default. |
| `toolApproval: { propose_a11y_patch: 'user-approval' }` | `src/agent/qaAgent.ts`, `runWithApprovals.ts`, `approvalPrompt.ts`. The agent refuses tools the map does not govern. The terminal prompt shows the exact input. Only `y`/`yes` approves; a closed or non-interactive stdin denies. | `qaAgent.test.ts`, `approvalPrompt.test.ts`; `qaFlow.int.test.ts` runs the agent through the **real MCP stdio server** and Edge: when denied, no patch dir exists; when approved, the patch applies |
| stdio logs only to stderr | `src/server/log.ts` (JSON lines on stderr); `src/stdio.ts` redirects `console.log/info/debug` | `stdio.test.ts`: raw stdout holds only JSON-RPC frames, and every stderr line is JSON. `governance.test.ts` finds no stdout writes in server code. |
| Streamable HTTP validates Origin against 127.0.0.1 | `src/http/originGuard.ts`, `createHttpServer.ts`. Bound to 127.0.0.1. The Origin must be exactly `http://127.0.0.1:<port>`; the Host is validated too. | `http.test.ts`: `evil.example`, `localhost`, another port and `null` get a JSON-RPC 403; 127.0.0.1 and Origin-less clients are served; a forged Host gets 403; a real client works |
| `AGENTS.md` published | [`AGENTS.md`](AGENTS.md) at the HW2 project root (see the note at the end of that file) | `governance.test.ts` checks every bold value in AGENTS.md against the code: step budget, approval map, tool permissions, patch dir, bind host, Origin rule |
| MCP revision 2026-07-28 | SDK 2.6 modern-era negotiation | `stdio.test.ts`: a client pinned to `2026-07-28` negotiates it and calls a tool |

## Run

```bash
npm install
npm test             # 74 tests; no API key; launches Microsoft Edge headless
npm run typecheck
npm run start:stdio  # MCP over stdio (for Claude Code / any MCP host)
npm run start:http   # MCP over Streamable HTTP on http://127.0.0.1:4831/mcp
npm run agent:qa -- --route / --route /clean.html   # real model, interactive approval
```

The server reads these environment variables: `MCP_WORKSPACE_ROOT` (default `fixtures/site`), `MCP_AUDIT_BASE_URL` (loopback only, default `http://127.0.0.1:5231`), `MCP_HTTP_PORT` (default 4831), `MCP_BROWSER_CHANNEL` (`msedge` | `chrome` | `chromium`).

`agent:qa` uses `@ai-sdk/anthropic` with `claude-opus-5-6` (override with `--model` or `QA_MODEL`) and reads `ANTHROPIC_API_KEY`. Without a key it exits with a clear message. All tests use a scripted `MockLanguageModelV4`, so none of them calls a real model.

To use it from an MCP host such as Claude Code:

```json
{ "mcpServers": { "webdev-qa": { "command": "npx", "args": ["tsx", "src/stdio.ts"], "env": { "MCP_WORKSPACE_ROOT": "<app dir>", "MCP_AUDIT_BASE_URL": "http://127.0.0.1:5173" } } } }
```

The host must gate `propose_a11y_patch` behind user approval, as `AGENTS.md` requires.

See `AI_AUDIT_FAILURE2.md` for the failures found while building this homework and their fixes.
