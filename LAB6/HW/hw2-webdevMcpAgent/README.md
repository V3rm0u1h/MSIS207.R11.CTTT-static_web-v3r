# LAB6 · HW2: Custom Web-Dev MCP Server & QA Agent

Work in progress. The full README comes with the final commit.

An MCP server (`@modelcontextprotocol/server` 2.6, protocol revision 2026-07-28) with three typed tools:

| Tool | Kind | What it does |
|---|---|---|
| `scan_env_secrets` | read-only | Two passes plus a `.env` check: a regex pass over raw text (provider keys, also in comments); an AST pass over JS/TS with `@babel/parser` (hardcoded secrets, `Bearer` literals, `VITE_*SECRET*` in client code, secrets passed to `console.*`); and `.env` files that are tracked or not git-ignored. Values are always redacted. |
| `audit_wcag_route` | read-only | Opens a route on the loopback app in Edge (Playwright), checks the accessibility tree (unnamed controls and images, landmarks, heading order) and runs axe-core with the WCAG 2.2 AA tags |
| `propose_a11y_patch` | **mutating** | Writes a unified diff to `.a11y-patches/`; the source file is untouched. It must be approved by a human. |

Transports:

- **stdio** (`npm run start:stdio`): stdout carries JSON-RPC frames only, and every log line goes to stderr as JSON.
- **Streamable HTTP** (`npm run start:http`): binds to 127.0.0.1, and a browser `Origin` must be exactly `http://127.0.0.1:<port>`.

```bash
npm install
npm test
```
