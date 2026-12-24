# AI_AUDIT_FAILURE2: HW2 Custom Web-Dev MCP Server & QA Agent

Scope: `LAB6/HW/hw2-webdevMcpAgent`. It is a new project; `LAB6/EXERCISE/ex2` and `ex3` were read only for SDK API shapes and are unchanged. Commits:

- **C1** `849b111`: the MCP server, its three typed tools, and the stdio and Streamable HTTP transports.
- **C2** `1f8e97a`: the governed `ToolLoopAgent`, the approval loop, the terminal prompt, the CLI and the end-to-end test.
- **C3**: AGENTS.md, the governance and Project-rule contract tests, README and this file (the commit that adds this file).

This file lists only failures that actually happened while the AI (Claude) built this homework. Each comes with its error output as evidence. The rubric's typical failure categories were checked against what really happened:

- **stdout logging in a stdio server**: not generated. It is guarded by `stdio.test.ts`, and a mutation that sends logs to stdout fails it.
- **Origin check accepting `localhost` or a missing port**: not generated. A mutation that allows `localhost` fails 2 tests.
- **Unbounded agent loop / mutating tool without approval**: not generated. Mutations that remove `stopWhen` or `toolApproval` fail 1 and 4 tests.

Those categories are therefore **not** claimed. The real failures follow, in the 4-part format: **(1) Prompt issued → (2) Faulty AI output → (3) Architectural root cause → (4) Verified manual fix (commit + tests).**

Verification stack (no API key, no cloud):

- A scripted `MockLanguageModelV4` drives the real `ToolLoopAgent`.
- The project's own MCP server is spawned over stdio by `@ai-sdk/mcp`.
- Microsoft Edge (Playwright) and axe-core audit a loopback static server.
- `git apply --check` validates the generated patches.

---

## Failure 1: the approval loop dropped the result of the very call the human approved

1. **Prompt issued.** HW2 governance: `toolApproval: { propose_a11y_patch: 'user-approval' }`. A human approves the mutating call, and the run must report what happened as evidence for that reviewer.
2. **Faulty AI output.** `runWithApprovals` (C2, before the fix) collected evidence from the steps of each `generate()` call:
   ```ts
   for (const step of result.steps) {
     for (const call of step.toolCalls) run.toolCalls.push(call.toolName);
     for (const r of step.toolResults) run.toolResults.push({ toolName: r.toolName, output: outputText(r.output) });
   }
   ```
   The end-to-end test (agent → real MCP stdio server → Edge → patch), approved branch, crashed:
   ```
   × approved: the patch file is written, the source is untouched, and the diff applies 2172ms
   TypeError: Cannot read properties of undefined (reading 'output')
   ```
   A debug dump of the run showed what had happened:
   ```
   {"calls":["audit_wcag_route","scan_env_secrets","propose_a11y_patch"],
    "results":["audit_wcag_route","scan_env_secrets"],
    "text":"Report: 3 tool results. wrote .a11y-patches/…-PostCard.tsx-7b0c4c28.patch (+1 -1); not applied","rounds":2}
   ```
   The patch was written and the model saw the result, but the report for the human left out the only mutation of the run.
3. **Root cause.** In AI SDK 7 an approval pauses the loop. When `generate()` resumes with the `tool-approval-response`, the approved tool executes **before the first step** of the new call. Its `tool-result` is therefore added to `responseMessages`, but it belongs to no `step`. The code assumed every tool execution happens inside a step, and that holds for every tool except an approved one. The same blind spot hid denials: an `execution-denied` result was also missing from the evidence.
4. **Verified fix (C2 `1f8e97a`).**
   - Tool results are now collected from `result.responseMessages` (`role: 'tool'`, `type: 'tool-result'`).
   - `execution-denied` is rendered as `DENIED: <reason>`.
   - Tests:
     - `qaAgent.test.ts` "approved: the patch tool runs once…" now asserts `run.toolResults` equals `[{ toolName: 'propose_a11y_patch', output: '1' }]`.
     - `qaFlow.int.test.ts` asserts that the approved run reports the patch file, and that the denied run ends with `DENIED: Denied by a human reviewer; do not retry` and has no `.a11y-patches/` directory.
   - Mutation: going back to collecting from steps makes the unit test fail.

## Failure 2: the approval prompt hung forever when stdin closed

1. **Prompt issued.** "`propose_a11y_patch` [MUTATING] … gated behind explicit human approval". The CLI asks a human on the terminal, and anything other than an explicit yes must count as no.
2. **Faulty AI output.**
   ```ts
   const rl = createInterface({ input, output, terminal: false });
   const answer = await rl.question('Approve writing this patch file? [y/N] ');
   return /^(y|yes)$/i.test(answer.trim());
   ```
   The test "denies when stdin closes without an answer" never finished:
   ```
   × denies when stdin closes without an answer 30015ms
   Tests  1 failed | 12 passed (13)
   ```
3. **Root cause.** `readline/promises` `question()` settles only when a line arrives. If the stream ends first (Ctrl+D, a closed pipe, a parent process exiting), the promise stays pending forever. The surrounding `try/catch` was written for a rejection that never comes. In the agent this means a run waiting on a mutating call would hang instead of being denied. The tool would not run, but the session would be stuck with no decision.
4. **Verified fix (C2 `1f8e97a`).**
   - What changed: `question()` races `rl.once('close')`, which resolves `null`, and `null` means "deny". A non-interactive stdin denies without asking.
   - Tests in `approvalPrompt.test.ts` (13): only `y`/`Y`/`yes`/` YES ` approve; `''`, `n`, `no`, `sure`, `yy` and `y please` deny; a closed stdin denies in milliseconds; a non-TTY stdin denies with the message "stdin is not interactive: denied".

---

## Test-harness faults (AI-written tests or fixtures that were wrong, not the tools)

| # | Evidence | Cause | Fix |
|---|----------|-------|-----|
| T1 | `regex pass: provider keys…` → `expected false to be true`; the redaction test → `.toMatch() expects to receive a string, but got undefined` | The fake AWS key id had **17** characters after `AKIA`; real ids have exactly 16, so the scanner was right to ignore it | 16 characters |
| T2 | Same test still failing; a probe printed `github 39 []` | The fake GitHub token had **35** characters after `ghp_`; the format needs ≥ 36 | 36 characters. Fake secrets are assembled from fragments at runtime, so no token-shaped string is committed (it would also trip GitHub push protection). |
| T3 | `a forged Host header is refused` → `expected 200 to be 403` | `fetch()` silently drops a custom `Host` header (a forbidden request header in undici), so the server saw the real host | Raw `node:http` request with `host: evil.example:<port>` → 403 |
| T4 | C3 `Rule 2: strict compiler, no any…` failed on `src/governance.test.ts` | The rule's own regex literal (`/\bas any\b|…/`) matched itself | Strip regex literals before the rule scans. Mutation: injecting `: any`, `el.innerHTML =` and `console.log` into `a11yPatch.ts` fails 3 rule tests. |
| T5 | CLI without credentials printed a raw `AI_LoadAPIKeyError` stack | A missing key is a normal setup state, not a crash | The CLI catches `LoadAPIKeyError.isInstance`, logs one JSON line to stderr and exits 1 |

## Verification of guards (mutation checks)

| Guard | Mutation | Result |
|---|---|---|
| Origin = `http://127.0.0.1:<port>` only | `localhost` allowed | 2 `http.test.ts` tests fail |
| stdio logs on stderr | logger writes to stdout | `stdio.test.ts` fails |
| Secret redaction | `redact = (v) => v` | `never returns a full secret` fails |
| `toolApproval: { propose_a11y_patch: 'user-approval' }` | removed | 4 `qaAgent.test.ts` tests fail |
| `stopWhen: isStepCount(15)` | removed | runaway test fails: **20** steps (the SDK default) instead of 15 |
| Evidence from `responseMessages` | collected from steps | the approved-run test fails |
| AGENTS.md ↔ code | `MAX_STEPS = 16` | `governance.test.ts` fails |

## Spec notes

- **"Part 2, Slide 31 blueprint"** was not among the provided slides. The design follows the HW2 slide's own lines, each mapped to code and tests in `README.md`.
- **`isStepCount(15)`** is correct for the installed `ai` 7.1.20, which exports both `isStepCount` and the older `stepCountIs`. The slide's name is used.
- **`toolApproval` as a per-tool map**: any tool the map does not list runs with **no** approval. An MCP server that later adds a mutating tool would therefore get it executed unapproved. `createQaAgent` refuses any tool outside the server's three, so adding one forces a change to the map, AGENTS.md and a test.
- **"Validates Origin against 127.0.0.1"** is taken literally: `http://localhost:<port>` is refused. A rebinding attacker controls what a hostname resolves to, but cannot make a page's origin the IP literal. Clients without an Origin header (CLI hosts) are served, and the Host header is validated as well.
- **"Uncommitted .env"**: a `.env` that git does not track is reported as high severity when it is not git-ignored (the next `git add .` commits it), and as info when it is ignored. A tracked `.env` is high severity with "rotate and remove from history".
- **"Generates a unified diff patch"** plus **[MUTATING]**: the tool writes the patch file (its only side effect) and never edits the source, so approval is about a reviewable artifact, and `git apply` stays a separate human step.
- **AGENTS.md "at the repository root"** conflicts with the coursework rule to work only inside `LAB6/HW` without touching shared root files. It sits at the HW2 project root, with a note in the file.

## Final verification (C3)

| Check | Result |
|---|---|
| `npm test` | **10 files, 74 tests passed**: unit tests, the real MCP stdio/HTTP servers, Microsoft Edge + axe, `git apply --check`, and the agent end-to-end with a scripted model |
| `npm run typecheck` (TS strict, `exactOptionalPropertyTypes`) | clean |
| Live model | **not run**: no credentials were used. The CLI's missing-key path was run and exits 1 with a clear message. |
