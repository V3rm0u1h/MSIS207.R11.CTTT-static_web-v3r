# LAB6 · HW5: 3-tool MCP Dev Agent & Playwright QA

This project is a custom MCP server v2 with three typed tools, plus a governed AI SDK 7 `ToolLoopAgent` that audits pages through a Playwright accessibility-tree snapshot.

- It continues [HW2](../hw2-webdevMcpAgent) as a copy. HW2 itself is untouched.
- It closes the gaps between HW2 and the HW5 contract.
- The server is built on `@modelcontextprotocol/server` 2.6 and speaks MCP revision **2026-07-28**.
- Agent rules are in [`AGENTS.md`](AGENTS.md).

## The HW5 contract → implementation → test

| Tool | Contract | Implementation | Proven by |
|---|---|---|---|
| 1 `scan_env_secrets` | `readOnlyHint: true`, autonomous. Static regex scan across `.env`, config and source dirs for leaked credentials. | `src/tools/scanEnvSecrets.ts` → `registerScanEnvSecretsTool`. **Regex**: provider keys (AWS, Google, GitHub, Stripe, Slack, Anthropic, PEM, JWT) anywhere in text. **Config**: a secret-named key given a literal in `.json/.yml/.toml/.ini/.properties` (lockfiles skipped). **`.env`**: secret values, browser-exposed prefixes, tracked or not-ignored files. **AST** over JS/TS: hardcoded secrets, Bearer literals, `import.meta.env.VITE_*SECRET*`, secrets passed to `console.*`. Values are always redacted. | `scanEnvSecrets.test.ts`: every rule fires on a planted git workspace; no false positives on placeholders, `${VAR}` refs or enum policy values; this project scans clean; the workspace is byte-for-byte unchanged. |
| 2 `audit_wcag_route` | `readOnlyHint: true`, autonomous. Headless Playwright captures the live accessibility tree and reports unlabeled buttons, missing labels and broken headings. | `src/tools/auditWcag.ts` → **`registerWcagTool(server, ctx)`**, input `{ url }`, output `{ violationCount, violations, tree, nodeCount, status, title, url }`. It reads `locator('body').ariaSnapshot()`; the contract's `page.accessibility.snapshot()` no longer exists in Playwright 1.66. Rules: `unlabeled-button`, `missing-label`, `broken-heading:{level-skip, no-h1, multiple-h1, empty}`, plus `image-without-alt`, `link-without-name` and `no-main-landmark`. It also runs axe-core (WCAG 2.2 AA tags). The URL must be on the loopback audit origin. The browser closes in `finally`. | `auditWcag.test.ts`: rule units; 8 SSRF URLs refused (`file:`, cloud metadata, other port/host/scheme, credentials); a real Edge run finds all planted defects; the clean page has 0 violations; both launched browsers are disconnected after a 404 and after a failed navigation. |
| 3 `propose_a11y_patch` | `readOnlyHint: false`, **blocked** from autonomous execution, `toolApproval: 'user-approval'`. Applies source modifications and JSX refactors directly to repository files. | `src/tools/a11yPatch.ts` → `registerA11yPatchTool`. `edit` is a discriminated union: `replace` (exact, unique search/replace) or `jsx-refactor` (`add-aria-label`, `add-img-alt`, `clickable-to-button`), located by line and spliced at `@babel/parser` AST offsets. The write is atomic (temp file + rename), checks for stale content, and re-parses the result (`PATCH_BREAKS_SYNTAX`). Every applied change is journaled to `.a11y-patches/*.patch` (`git apply -R` reverts it). It refuses `.env*`, `.git`, `node_modules`, non-source files, XSS sinks, new clickable `<div>`s, and `aria-hidden` on controls. Annotated `destructiveHint: true`. | `a11yPatch.test.ts`: all three refactors; CRLF is preserved; the journal reverts byte for byte; every refusal leaves the file and journal untouched. |

### Governance and the Playwright QA agent

| Requirement | Where | Proven by |
|---|---|---|
| Tools 1–2 autonomous, tool 3 blocked | `src/agent/qaAgent.ts`: `TOOL_APPROVAL = { scan_env_secrets: 'not-applicable', audit_wcag_route: 'not-applicable', propose_a11y_patch: 'user-approval' }`, `stopWhen: isStepCount(15)`. Tools the map does not list are refused. | `contract.test.ts`: the contract table row by row (annotations, approval, one module per tool, `url` schema with `format: uri`). Through the **real stdio server + Edge**, a model that calls tool 3 *first* still gets only tools 1–2 executed; tool 3 waits as a `tool-approval-request` and the file is unchanged. Mutation check: switching tool 3 to `'not-applicable'` fails 2 tests. |
| Human approval | `runWithApprovals.ts`, `approvalPrompt.ts`. The prompt shows the exact edit (search/replace, or refactor + line + text) and warns that it is written immediately. Only `y`/`yes` approves. | `approvalPrompt.test.ts`. `qaFlow.int.test.ts` runs the full flow: audit (Edge) → scan → patch. Denied: nothing is written. Approved: the file is changed, the patch is journaled, and `git apply -R` restores it. |
| AGENTS.md stays true | [`AGENTS.md`](AGENTS.md) | `governance.test.ts` checks every bold value against the code; stdout hygiene; Project rules 1–3 |
| Transports | stdio (stderr-only logs) and Streamable HTTP on 127.0.0.1 with an Origin/Host guard, carried over from HW2 | `stdio.test.ts`, `http.test.ts` |

## Live Playwright tree audit (`npm run qa:snapshot`)

Captured on the fixture with Microsoft Edge headless:

```
http://127.0.0.1:52294/  status 200  11 tree nodes  violationCount 9
  [aria-tree] critical image-without-alt            img (tree line 7)
  [aria-tree] critical unlabeled-button             button (tree line 8)
  [aria-tree] serious  link-without-name            link (tree line 9)
  [aria-tree] critical missing-label                textbox (tree line 11)
  [aria-tree] moderate broken-heading:level-skip    heading "Latest evidence" (tree line 4)
  [axe] critical button-name                  .icon-like
  [axe] critical image-alt                    img
  [axe] critical label                        input
  [axe] serious  link-name                    a

http://127.0.0.1:52294/clean.html  status 200  9 tree nodes  violationCount 0
```

## Run

```bash
npm install
npm test             # 101 tests; no API key; launches Microsoft Edge headless
npm run typecheck
npm run qa:snapshot  # serves fixtures/site and prints the tree audit; or: npm run qa:snapshot -- <url on MCP_AUDIT_BASE_URL>
npm run start:stdio  # MCP over stdio (for Claude Code / any MCP host)
npm run start:http   # MCP over Streamable HTTP on http://127.0.0.1:4831/mcp
npm run agent:qa -- --route / --route /clean.html   # real model, interactive approval
```

Environment variables:

| Variable | Default |
|---|---|
| `MCP_WORKSPACE_ROOT` | `fixtures/site` |
| `MCP_AUDIT_BASE_URL` | `http://127.0.0.1:5231` (loopback only) |
| `MCP_HTTP_PORT` | 4831 |
| `MCP_BROWSER_CHANNEL` | `msedge`; also accepts `chrome` or `chromium` |

`agent:qa` uses `@ai-sdk/anthropic` with `claude-opus-5-6`. Override the model with `--model` or `QA_MODEL`. It reads `ANTHROPIC_API_KEY` and exits with a clear message if the key is missing. All tests use a scripted `MockLanguageModelV4`, so none of them calls a real model.

On Windows with `core.autocrlf=true`, revert a journaled patch with `git -c core.autocrlf=false apply -R <file>` to get the original bytes back (see `AI_AUDIT_FAILURE_5.md`, case 4).

MCP host config: the host must still gate `propose_a11y_patch` behind user approval.

```json
{ "mcpServers": { "mcp-dev-agent": { "command": "npx", "args": ["tsx", "src/stdio.ts"], "env": { "MCP_WORKSPACE_ROOT": "<app dir>", "MCP_AUDIT_BASE_URL": "http://127.0.0.1:5173" } } } }
```

See [`AI_AUDIT_FAILURE_5.md`](AI_AUDIT_FAILURE_5.md) for the failures found while building this homework and how each was fixed.
