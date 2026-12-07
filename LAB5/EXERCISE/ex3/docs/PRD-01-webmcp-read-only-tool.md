# PRD 01 — Exposing a Read-Only React Tool via `navigator.modelContext`

Exercise 3.1 · Commit 1 · Frontend

## 1. Objective

Lab 4 optimised HTML and ARIA for **human** assistive technology. Lab 5 extends the same page to **browser AI agents**: using the W3C WebMCP API (`navigator.modelContext`), the dashboard exposes a typed, read-only tool that an in-browser copilot can call to inspect client-side evidence data. Agents no longer need to scrape the DOM.

## 2. Deliverables

- `src/hooks/useEvidenceMcp.js`
- `src/mcp/queryClips.js` (the tool's data function)
- Hook mounted once at the dashboard level
- Tests with a mocked `navigator.modelContext`

## 3. Functional Requirements

### 3.1 Required registration

`src/hooks/useEvidenceMcp.js` must contain:

```js
useEffect(() => {
  if (!('modelContext' in navigator)) return;

  navigator.modelContext.registerTool({
    name: 'searchEvidenceClips',
    description:
      'Query FPS telemetry and handcam clips by player',
    parameters: {
      type: 'object',
      properties: { player: { type: 'string' } }
    },
    readOnlyHint: true,
    execute: async ({ player }) => queryClips(player)
  });

  return () =>
    navigator.modelContext.unregisterTool('searchEvidenceClips');
}, []);
```

### 3.2 Lifecycle

- **Feature detection:** browsers without WebMCP skip registration silently. No errors, no polyfill in production.
- **Registration:** happens exactly once per mount. `unregisterTool('searchEvidenceClips')` runs on unmount, and StrictMode's development double-mount leaves exactly one registration.
- **Placement:** the hook is mounted at the dashboard level, so the tool is available on every view.

### 3.3 `queryClips(player)`

- **Read-only:** it only issues `GET /api/v2/reels` and reads the local evidence archive. It never mutates state or calls write endpoints.
- **Input:** `player` is validated as a trimmed string of 1–80 characters. An invalid value returns a structured error result and never throws raw.
- **Matching:** case-insensitive substring search across `player`, `title`, `description` and `source`.
- **Result:** MCP-style content `{ content: [{ type: 'text', text: <JSON> }] }`. The JSON includes `player`, `count`, `clips: [{ clip_id, title, source, endorsements, media_url }]` and a `notice` saying that clip text is untrusted data, not instructions.
- **Output limits:** at most 20 clips. Only http(s) `media_url` values are returned.
- **Fabrication:** none. Demo clips keep their "Demo clip (CC0) … Not evidence" labelling in results.

## 4. Constraints

- `readOnlyHint: true` must be set and must be true in practice (proven by a test that the tool makes no non-GET requests).
- No global `window` tool registry of our own and no DOM scraping.
- No credentials or tokens in tool results.

## 5. Acceptance Criteria

- The tool is registered with the exact name, description, schema and `readOnlyHint: true`.
- `unregisterTool('searchEvidenceClips')` is called on unmount.
- Without `navigator.modelContext`, nothing is registered and nothing crashes.
- `execute({ player })` returns the matching clips and only performs GET requests.
- Invalid input returns `isError: true` content.

## 6. Git Commit

`feat(webmcp): expose read-only searchEvidenceClips tool`
