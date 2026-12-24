# AI_AUDIT_FAILURE_5: HW5 3-tool MCP Dev Agent & Playwright QA

Scope: `LAB6/HW/hw5-mcpDevAgent`. This is a copy of `LAB6/HW/hw2-webdevMcpAgent`, which stays unchanged (`git status` shows nothing modified there). Commits:

- **C1** `2095ef6`: per-tool modules (`registerScanEnvSecretsTool`, `registerWcagTool`, `registerA11yPatchTool`); `audit_wcag_route` takes `{ url }` and returns `violationCount`; the missing-label and broken-heading rules.
- **C2** `a3cd36b`: `propose_a11y_patch` applies edits and JSX refactors directly; an explicit `toolApproval` entry for every tool.
- **C3**: the config-file secret rule, the contract test suite, `qa:snapshot`, AGENTS.md, README and this file (the commit that adds this file).

This file lists only failures that actually happened while building HW5, each with its evidence. Cases 1 and 2 are defects in the AI-generated sample code on the HW5 contract slide, found when that code was checked against the installed libraries. Cases 3–5 are defects in Claude's own output during this homework.

Some failure categories that did **not** happen:

- **The mutating tool running autonomously**: never generated. A mutation that flips `propose_a11y_patch` to `'not-applicable'` fails 2 tests in `contract.test.ts`.
- **stdout logging in the stdio server**: never generated. `stdio.test.ts` and `governance.test.ts` guard it.

Format: **(1) Prompt issued → (2) Faulty AI output → (3) Architectural root cause → (4) Verified manual fix (commit + tests).**

---

## Failure 1: the contract's `page.accessibility.snapshot()` crashes on Playwright 1.66

1. **Prompt issued.** HW5 slide, `mcp-dev-agent/tools/auditWcag.ts`: "Inspect DOM accessibility tree snapshot", implemented as
   ```ts
   const snapshot = await page.accessibility.snapshot();
   ```
2. **Faulty AI output.** The sample uses an API that the installed Playwright (1.66.1) no longer has. Probe run against Microsoft Edge headless:
   ```
   page.accessibility = undefined
   ```
   so the sample's first line inside the tool throws `TypeError: Cannot read properties of undefined (reading 'snapshot')`. Every call to tool 2 would come back as an error.
3. **Root cause.** The slide's code was written against the old `page.accessibility` API. Playwright deprecated it and then removed it in favour of ARIA snapshots (`locator.ariaSnapshot()`), which return a YAML-like role/name tree. The sample's `parseA11ySnapshot(snapshot)` assumed the old JSON node tree, so it fails on two counts: the call and the shape.
4. **Verified fix (C1).**
   - `auditInBrowser` reads `page.locator('body').ariaSnapshot()`.
   - `parseAriaSnapshot` turns each `- role "name" [attr=value]` line into `{ role, name, attrs, depth, line }`.
   - `auditTree` applies the contract's rules to those nodes: `unlabeled-button`, `missing-label`, `broken-heading:*`.
   - Tests: `auditWcag.test.ts` (parser units, including escaped quotes; the real Edge run finds `unlabeled-button`, `missing-label`, `broken-heading:level-skip`, `image-without-alt`, `link-without-name` on the fixture, and 0 violations on `clean.html`).
   - `npm run qa:snapshot` output is in the README.

## Failure 2: the contract's sample opens any URL and leaks the browser when navigation fails

1. **Prompt issued.** Same sample:
   ```ts
   inputSchema: z.object({ url: z.string().url() }),
   const browser = await chromium.launch({ headless: true });
   const page = await browser.newPage();
   await page.goto(url);
   const snapshot = await page.accessibility.snapshot();
   await browser.close();
   ```
2. **Faulty AI output.** Two defects, both checked directly:
   - `z.string().url()` accepts every URL a prompt-injected agent could send:
     ```
     file:///C:/Windows/win.ini true
     http://169.254.169.254/latest/meta-data/ true
     javascript:alert(1) true
     http://evil.example/ true
     ```
     That turns an "autonomous, read-only" tool into an SSRF and local-file reader: it can read cloud metadata or intranet hosts, and the accessibility tree returns their text to the model.
   - `browser.close()` runs only on the success path. Any `goto` failure (DNS, refused port, timeout) or snapshot error leaves a headless Chromium process running for every failed call.
3. **Root cause.** The sample treats "read-only" as "safe". But a read-only tool that fetches arbitrary URLs is still an exfiltration channel, and the tool runs **autonomously** under the contract, with no human to catch a malicious URL. Resource cleanup is written as straight-line code instead of `try/finally`.
4. **Verified fix (C1).**
   - Schema: `z.url({ protocol: /^https?$/ })`, plus `checkAuditUrl`, which requires the configured loopback origin and no embedded credentials.
   - Launch and cleanup: `auditWcagRoute` closes its own browser in `finally`, and the context closes in an inner `finally`.
   - Tests: `auditWcag.test.ts` refuses 8 URLs (other host, other port, `https:` on the same host, `localhost`, `user:pw@`, `169.254.169.254`, `file:`, `javascript:`) plus a non-URL.
   - "closes its own browser even when navigation fails" spies on `chromium.launch` and asserts both launched browsers report `isConnected() === false`, after a 404 and after a refused navigation.
   - `contract.test.ts` asserts the advertised schema has `format: "uri"`.

## Failure 3: the leak test assumed the wrong Chromium error for a dead port

1. **Prompt issued.** C1, prove the browser is closed after a failed navigation: "audit a URL nothing listens on and expect an error".
2. **Faulty AI output.** Claude wrote
   ```ts
   const dead = 'http://127.0.0.1:9/';
   await expect(auditWcagRoute(dead, { baseUrl: dead, channel: 'msedge' })).rejects.toThrow(/UNREACHABLE|could not open/i);
   ```
   The run failed:
   ```
   × closes its own browser even when navigation fails (no leaked Chromium) 4884ms
   AssertionError: expected [Function] to throw error matching /UNREACHABLE|could not open/i but got
   'Could not load http://127.0.0.1:9/: page.goto: net::ERR_UNSAFE_PORT at http://127.0.0.1:9/'
   ```
   The test also only checked the error message. It would have passed with the leak still there, because it never looked at the browser.
3. **Root cause.** The expected error text was guessed instead of read from the tool, which reports `NAVIGATION_FAILED: Could not load …`. Chromium blocks port 9 (discard) as an "unsafe port" before connecting at all. The assertion also tested a message, not the property it claimed to test (no leaked process).
4. **Verified fix (C1).**
   - The test matches the tool's real error (`/NAVIGATION_FAILED|Could not load/`).
   - It wraps `chromium.launch` with `vi.spyOn` to capture every browser the tool launches, and asserts `launched.map((b) => b.isConnected())` equals `[false, false]`.
   - `auditWcag.test.ts` passes. Removing the `finally { await browser.close() }` makes it fail.

## Failure 4: "`git apply -R` restores the original" was false on a Windows checkout

1. **Prompt issued.** C2, tool 3 must apply changes directly, so each change has to be reversible. Claude added a journal (`.a11y-patches/*.patch`) and a test: "the journal is a real git patch: git apply -R restores the original byte for byte".
2. **Faulty AI output.** The test and the journal header both said `git apply -R <patch>`. Two tests failed:
   ```
   × the journal is a real git patch: git apply -R restores the original byte for byte 263ms
   × approved: the change is applied to the source, journaled, and reversible 2084ms
   AssertionError: expected '// Fixture component with planted acc…' to be '// Fixture component with planted acc…'
   ```
   The fixture is LF. This machine has `core.autocrlf=true` (global), so `git apply` wrote the reverted file back with CRLF. The text matched; the bytes did not. HW2's forward `git apply` test had hidden the same issue because it only checked `toContain`.
3. **Root cause.** `git apply` runs the working-tree line-ending conversion, so a reverse apply is only byte-exact when autocrlf is off. A "revert" that silently rewrites every line ending would show as a whole-file diff in review. Moving from "propose" (HW2) to "apply" (HW5) made this matter.
4. **Verified fix (C2).**
   - The revert tests run `git -c core.autocrlf=false apply -R`, and the README documents that command for Windows users.
   - The tool itself never converts line endings: it matches CRLF files when the model sends LF ("keeps CRLF files CRLF when the model sends LF").
   - Tests: `a11yPatch.test.ts` and `qaFlow.int.test.ts` assert `toBe(before)`, byte for byte, after the reverse apply.

## Failure 5: the explicit approval policy made the project's own secret scanner report itself

1. **Prompt issued.** HW5 contract: tools 1–2 "autonomous execution permitted", tool 3 "BLOCKED". In C2 Claude made that explicit in code:
   ```ts
   export const TOOL_APPROVAL = {
     scan_env_secrets: 'not-applicable',
     audit_wcag_route: 'not-applicable',
     propose_a11y_patch: 'user-approval',
   } as const ...;
   ```
2. **Faulty AI output.** Running tool 1 on this project and on the whole repository (C3 check) flagged the new code as a leaked credential:
   ```
   .: 40 files, findings=["hardcoded-secret:src/agent/qaAgent.test.ts:22","hardcoded-secret:src/agent/qaAgent.ts:12"]
   ```
   The key `scan_env_secrets` matches the secret-name pattern (`secret`), and `'not-applicable'` is a 14-character string literal with no whitespace that is not a known placeholder. So the AST rule called it a hardcoded secret. A QA agent that reports its own governance file as a leak teaches users to ignore high-severity findings.
3. **Root cause.** The rule judged a value only by its key name and its length. It did not consider whether the value looks like a credential. Enum-style identifiers (`kebab-case` / `snake_case` words) are policy values, not secrets. The same blind spot existed in the new config-file rule.
4. **Verified fix (C3).**
   - New `isEnumWord` (`/^[a-z]+(?:[-_][a-z]+)+$/`), applied in the AST rule and the config rule.
   - Tests in `scanEnvSecrets.test.ts`:
     - A policy map keyed by `scan_env_secrets` / `rotate_api_token` is not reported, but a real-looking `apiSecret` value in the same file still is.
     - `"client_secret": "user-approval"` is ignored while `"apiToken": "Tk_…"` is reported.
     - "this project itself scans clean" runs tool 1 over `src/` and expects zero findings.
