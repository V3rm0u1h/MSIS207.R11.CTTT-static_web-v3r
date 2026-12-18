# LAB6 · Exercise 2 — Custom MCP v2 server + bounded QA agent

Exercise 2.1 (custom MCP server, v2 SDK) and 2.2 (ToolLoopAgent, Playwright MCP, Chrome DevTools MCP).

## 2.1 MCP server `lab6-webdev-tools`

| | |
|---|---|
| SDK | `@modelcontextprotocol/server` 2.x (2026-07-28 spec), `@modelcontextprotocol/node`, `zod/v4`. No legacy `@modelcontextprotocol/sdk`. |
| Registration | `server.registerTool(name, { description, inputSchema, outputSchema, annotations }, handler)` only |
| Tools | `inspect_component` (read-only), `lint_semantic_markup` (read-only), `apply_patch` (destructive, needs human approval in hosts) |
| Sandbox | every path is resolved inside `MCP_WORKSPACE_ROOT` (default `fixtures/site`); `../`, absolute paths → `isError` |
| Errors | file missing, path escape, ambiguous patch, schema violation → `{ isError: true, content: [{ type: 'text', text }] }`. The process never dies on them. |

### Transports

- **stdio** — `npm run start:stdio`. stdout = JSON-RPC frames only. The logger (`src/server/log.ts`) writes to stderr, and `console.log` is redirected to stderr as a safety net.
- **Streamable HTTP** — `npm run start:http` → `http://127.0.0.1:4820/mcp`.
  - binds `127.0.0.1` only
  - strict Origin allowlist (`MCP_ALLOWED_ORIGINS`, full scheme+host+port). Anything else gets **403** before the MCP handler runs. The SDK's own localhost guard ignores the port, so it is not used for Origin.
  - Host header checked with `localhostHostValidation()` (DNS rebinding)
  - SDK diagnostics routed to the stderr logger instead of `console`

Host config (stdio):

```json
{ "mcpServers": { "lab6-webdev-tools": { "command": "npx", "args": ["tsx", "src/stdio.ts"], "cwd": "LAB6/EXERCISE/ex2" } } }
```

## Project rules

No UI ships here, so the 4 rules apply to what the tools check and how they handle input:

- Rule 1 (no div soup): `lint_semantic_markup` flags clickable `<div>`s and a high div ratio.
- Rule 2 (typeguards): every input and env var goes through a strict Zod schema; unknown keys are rejected.
- Rule 3 (XSS): `lint_semantic_markup` flags HTML string sinks. The tools read files as text and never evaluate them.
- Rule 4 (single-direction mounting): findings are returned in source order, and the fixture page keeps a single `<main>` tree.

## Scripts

```bash
npm install
npm run typecheck   # tsc --noEmit (strict)
npm test            # vitest: in-memory, stdio frame purity, HTTP 403/127.0.0.1
```

## 2.2 Bounded QA agent (`src/agent`)

- `ToolLoopAgent` from the AI SDK (`ai` v7) with `stopWhen: isStepCount(20)`. A test with a model that never stops calling tools checks that it is cut off at exactly 20 model calls. `createQaAgent` throws a TypeError for any budget above 20.
- `toolApproval` (an allowlist, `approvalPolicy.ts`):
  - `apply_patch` → `'user-approval'`
  - read-only snapshot/lint/trace tools → run
  - navigation → loopback URLs only; anything else is auto-denied with a reason
  - every other tool, including Playwright click/type/evaluate/screenshot and tools added later → `'user-approval'`
- `runWithApprovals` → returns the `tool-approval-request`s to a human callback, sends back a `tool-approval-response`, and stops after 3 rounds.
- MCP clients (`@ai-sdk/mcp`, stdio): our 2.1 server, `@playwright/mcp` (installed Edge, `--headless --isolated --image-responses omit`), and `chrome-devtools-mcp`.
- No API key is needed in tests. `scriptedModel` (built on `MockLanguageModelV4`) replays a fixed plan against the **real** MCP servers.
