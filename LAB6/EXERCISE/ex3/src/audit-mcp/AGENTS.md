# AGENTS.md: src/audit-mcp (Sprint 3 audit MCP server)

This file overrides `../../AGENTS.md` for everything under `src/audit-mcp/`. Rules that are not restated here still apply from the root file.

## Commands

```bash
npm run audit:stdio   # start the server on stdio (AUDIT_ROOT=<dir to audit>)
npm run test          # includes the stdio and in-memory MCP tests
```

## Overrides

- **stdout is reserved for JSON-RPC frames.** Never `console.log`; use `createStderrLogger` from `log.ts`. ESLint `no-console` enforces this for this folder only.
- SDK: `@modelcontextprotocol/server` v2 with `zod/v4`. Never import the legacy `@modelcontextprotocol/sdk`.
- Register tools only with `server.registerTool(name, { description, inputSchema, outputSchema, annotations }, handler)`. Input schemas are `.strict()`.
- Error frame protocol: a found defect or bad input returns `{ isError: true, content: [{ type: 'text', text }] }` (plus `structuredContent` when a report exists). Never throw out of a handler, and never `process.exit`.
- Tools are read-only (`readOnlyHint: true`). Every path goes through `resolveInside()`, and nothing outside `AUDIT_ROOT` may be read.
- Never echo a secret. Previews go through `redact()`, and tests assert that the raw planted value is absent from the wire.
