# LAB6 · Exercise 3: AGENTS.md, verification CI gates, Sprint 3 audit agent

## 3.1 AGENTS.md standard + automated verification pipeline

| Piece | Where |
|---|---|
| Project contract for AI agents | [`AGENTS.md`](AGENTS.md): setup, commands, code style, Project rules, boundaries, PR rules |
| Hierarchy | Nested `AGENTS.md` files override the root for their subtree (closest wins). `scripts/agentsMd.ts › governingAgentsFiles` resolves the chain. |
| Contract checker | `npm run check:agents` fails if a required section is missing or if any `npm run x` named in an AGENTS.md does not exist |
| Static types | `npm run typecheck` (`tsc --noEmit`, strict). TypeScript is pinned to 6.0 because typescript-eslint 8 supports `<6.1` only. |
| Lint | `npm run lint`: ESLint 10 flat config + `typescript-eslint` strictTypeChecked, `no-eval`/`no-new-func`, `no-console` in MCP stdio code, `--max-warnings=0` |
| Vitest | `npm run test` |
| Bug-reproduction gate | `npm run check:regression`: a change to `src/`/`scripts/` without a test change, or a `fix:` commit without a test, fails |
| GitHub Actions | `.github/workflows/lab6-ex3-verify.yml` (repo root, the only place GitHub reads workflows). It runs only for changes under `LAB6/EXERCISE/ex3/**`. |

DORA's point here: AI speeds up code generation, and without these gates the change-failure rate goes up (the "instability tax"). Every gate above runs both locally (`npm run verify`) and in CI.
