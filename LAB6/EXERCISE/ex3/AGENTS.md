# AGENTS.md: LAB6 Exercise 3 (audit & QA tooling)

Instructions for AI coding agents (Copilot, Codex, Gemini CLI, Cursor, Claude, Windsurf) that work in `LAB6/EXERCISE/ex3`. This directory is the project root for these rules. A nested `AGENTS.md` overrides this file for its subtree: **the closest file wins**.

## Setup

- Node 22+ (CI uses 22). Run `npm ci` in `LAB6/EXERCISE/ex3`, never in the repo root.
- No secrets are needed. Do not create `.env` files. Tests generate their own planted fixtures in temp directories.

## Commands

Run the whole gate before you say a task is done:

```bash
npm run verify            # everything below, in CI order
npm run check:agents      # this file's contract (sections + scripts exist)
npm run typecheck         # tsc --noEmit, strict, zero errors
npm run lint              # ESLint flat config, --max-warnings=0
npm run test              # Vitest unit + regression tests
npm run check:regression  # source change without a test change fails (BASE_REF=origin/main)
npm run test:e2e          # Playwright E2E: boots ex0's local stack, Playwright MCP snapshot audit
npm run audit:feed        # same audit against an already running ex0 stack, writes reports/
```

## Code style

- TypeScript strict: `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` stay on. Do not use `any`, and do not put `// @ts-ignore` in place of a real fix.
- ESM only (`"type": "module"`), with `.js` suffixes in relative imports (NodeNext).
- Validate every external input (tool arguments, env, file contents treated as data) with Zod v4 (`zod/v4`). Throw `TypeError` for bad configuration (Project rule 2).
- Small pure functions with tests next to them as `*.test.ts`.

## Project rules (LAB6/EXERCISE/Project_Rule.md)

1. Zero div-soup: any UI or fixture markup uses semantic elements, and interactive elements are `<button>`/`<a href>`, never a clickable `<div>`.
2. Strict typeguards: reject invalid input before it is used.
3. XSS-safe: no `innerHTML`, `dangerouslySetInnerHTML` or `eval`/`new Function`. Untrusted text stays text, including tool output written into reports.
4. Single-direction output: findings and report sections are emitted in source order, with no duplicates and no orphans.

## Boundaries

- **Always:** run `npm run verify` before committing; add a failing bug-reproduction test before fixing a bug.
- **Ask first:** adding a dependency, changing `.github/workflows/lab6-ex3-verify.yml`, touching any folder outside `LAB6/EXERCISE/ex3`, or starting long-running stacks on ports 5201/4201/6201/9201 (shared with ex0's own e2e).
- **Never:** edit `LAB2`–`LAB5`, `LAB6/EXERCISE/ex0`–`ex2` (they are audit targets: read, never write); commit `.env`, keys or tokens; weaken a lint rule or delete a test to make a gate pass; run `git push --force`.

## Security

- Secret-like strings in fixtures are built at runtime and never committed as literals, apart from documented, public example values.
- Reports redact secret values to a 4-character prefix.

## Pull requests

- Conventional commits: `feat(lab6-ex3): …`, `fix(…): …`, `docs(…): …`.
- A `fix:` commit must include the test that reproduces the bug (`npm run check:regression` enforces this).
- The PR description lists the commands run and their results. CI must be green: AGENTS.md contract, typecheck, lint, unit, regression gate.
