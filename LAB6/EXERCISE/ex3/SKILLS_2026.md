# Exercise 3.2: Job-winning web developer skills in 2026 (self-assessment with evidence)

The slide's framing, with figures as the course slide quotes them (Stack Overflow 2026, GitHub Octoverse 2026, Stanford Aug 2026):

- AI has commoditised basic CRUD boilerplate and simple CSS. Stanford reports a **−19%** drop in entry-level hiring (ages 22–25) for AI-exposed software roles.
- **69.3%** of developers have run into plausible-looking but incorrect AI code (the "vibe coding" trap).
- What still differentiates a developer is **verification**.

The table maps each of the 6 high-verification differentiators to work in this repository that a reviewer can check, and states the gaps honestly.

| # | Differentiator | Evidence in this repo | How it is verified | Gap / next step |
|---|---|---|---|---|
| 1 | **Strict typing & runtime schemas** (TS strict + Zod) | `ex2/src/server/createServer.ts` (Zod v4 input/output schemas, `.strict()`), `ex3/src/audit-mcp/createAuditServer.ts`, `ex3/tsconfig.json` (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) | `npm run typecheck` in CI. Tests send unknown keys and expect `isError` (`ex2/src/server/server.test.ts`, `ex3/src/audit-mcp/server.test.ts`) | none |
| 2 | **Modern component architecture** (React 19 / Next 15 / server-vs-client boundaries) | `ex0` (React 19 `createRoot`, native `<dialog>`, keyed feed), which is audited here, not edited | `ex3` Playwright MCP snapshot audit: named controls, landmarks, single h1, 0 console warnings (`reports/sprint1-feed-audit.md`) | No Next.js / React Server Components in LAB6; server/client split is only Express API vs Vite SPA |
| 3 | **Robust backend & security** (PostgreSQL, OAuth 2.1, XSS/CSRF) | `ex2/src/http/originGuard.ts` (exact-origin 403, 127.0.0.1 bind, DNS-rebinding Host check), workspace sandbox, `check_env_leaks` (secrets, `VITE_*SECRET*`, un-ignored `.env`) | `ex2/src/http/http.test.ts` (Origin matrix), `ex3/src/audit-mcp/tools/envLeaks.test.ts` (planted leaks, redaction never echoes the value) | LAB6 uses MongoDB, not PostgreSQL; no OAuth 2.1 server here |
| 4 | **Automated CI/CD & observability** | `.github/workflows/lab6-ex3-verify.yml`: AGENTS.md contract, tsc, ESLint, Vitest, bug-reproduction gate, Playwright E2E with report artifact | `npm run verify` locally (all green); the same steps run in CI | No Sentry/OpenTelemetry. Observability is structured stderr JSON logs only |
| 5 | **AI verification discipline** | `ex2/AI_AUDIT_FAILURE_2.md`, `ex3/AI_AUDIT_FAILURE_3.md`: real AI failures, each with the test that caught it; `check:regression` gate | Each audit case names the failing test or command and the commit with the fix | none |
| 6 | **MCP tooling & accessibility** (custom MCP, WCAG 2.2 AA, EU Accessibility Act) | `ex2` MCP v2 server (stdio + Streamable HTTP) and the bounded ToolLoopAgent over Playwright/DevTools MCP; `ex3` audit MCP (`check_env_leaks`, `audit_wcag_buttons`) | Live MCP integration tests (`ex2/src/agent/*.int.test.ts`, `ex3/e2e/sprint1-feed-audit.spec.ts`) with a negative control on a planted-defect page | The WCAG coverage is targeted (names, keyboard, landmarks, headings), not a full axe-core audit. ex0's own e2e uses axe |

## What the commoditised list looks like in this repo

- **"Basic CRUD boilerplate"**: the AI wrote it quickly. The time went into checking it: Origin rules, schema strictness, isError paths.
- **"Vibe coding trap"**: seen first-hand. ex2 Case 4 (a DevTools trace that measured `about:blank`) and ex3 Case 2 (a static rule disproved by the live accessibility tree) both looked correct until a test ran against reality.
