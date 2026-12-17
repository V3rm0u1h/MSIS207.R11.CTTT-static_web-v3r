# AI Failure Audit — LAB5 HW 2

## Project
Agentic WebMCP Evidence & Chat Copilot: `LAB5/HW/hw2-webmcpCopilot`.

- **Client:** Vite + React 19 + Zod 4.
- **API:** `server/`, Express 5 + Mongoose 8 + Zod 4.
- **WebMCP tools:** `queryEvidenceTelemetry`, `compareBanTimeline` and
  `draftCommunityAppeal`.
- **Safety measures:** a page-owned consent dialog, a sanitized and flagged
  chat stream (SSE), `/llms.txt` and `/robots.txt`.

It continues HW1 (`LAB5/HW/hw1-telemetryReels`, which provides the data,
case file and reels) and the WebMCP work in `LAB5/EXERCISE/ex3` (the dev shim
and the consent-dialog pattern). Neither was modified. Slide 27
(`useWebMcpTools` and the consent gate) is the code contract.

All code was written with an AI assistant. Each case below is a **real
defect in that AI-generated code or its tests**, found during the work and
backed by the command that exposed it. Problems in the brief or the slides
are listed separately.

How the evidence was produced:

- **API tests:** `cd server && npm test` (Jest, supertest and
  mongodb-memory-server). 36 tests.
- **Client tests:** `npx vitest run` (jsdom). 62 tests.
- **Browser tests:** `npx playwright test`. 12 tests run in the installed
  Microsoft Edge at 375 px against the real API. A simulated agent calls
  `navigator.modelContext.callTool`, and the suite includes axe WCAG 2.2 AA
  scans.
- **Mutation checks:** a guard was removed on purpose to confirm that a test
  fails.

| # | Failure | Area | Found by | Status |
| --- | --- | --- | --- | --- |
| 01 | The markup detector flagged harmless text such as `<->` and `data: 60 fps` | `sanitize.js` (`hasMarkupOrLink`) | Unit test | Fixed |
| 02 | `compareBanTimeline` treated an approximate date as an exact phase boundary | `analysis.js` (`phaseOf`) | Screenshot review → new test | Fixed |
| 03 | Consent tests leaked unhandled promise rejections | Tests | Vitest "Unhandled Errors" | Fixed |
| 04 | An e2e locator matched two fields ("Message" and "Chat messages") | Tests | Playwright strict mode | Fixed |

---

## 1. Failure Case 01 — A sanitizer that rejected legitimate appeals

### AI-generated mistake
The first version of the markup-and-link detector, which both the server
and client use to refuse markup or links in appeal summaries and chat lines,
was:

```js
const MARKUP_OR_LINK = /<[^>]*>|\b(?:https?|javascript|data):|\bwww\./i;
```

### Why it was incorrect
`<[^>]*>` matches **any** text between a `<` and a later `>`. An ordinary
sentence such as "fair <-> proportional? no: 3 < 4" was treated as HTML. The
unit test caught it:

```
● sanitizeText › detects markup and links
Tests:       1 failed, 31 passed, 32 total
```

A second problem was found while fixing the first: `data:` with no
character after it also matched ordinary prose such as "Telemetry data: 60
fps on every clip". In an appeal about telemetry, that sentence is likely,
and the appeal would be refused with a confusing 400. A safety filter that
blocks honest input pushes users toward evasive phrasing and adds no
security.

### Fix
Tags must now start like a real tag (`<\/?[a-z!][^>]*>`), and URL schemes
must be followed immediately by a non-space character (`(?:https?|javascript|data):\S`):

```js
const MARKUP_OR_LINK = /<\/?[a-z!][^>]*>|\b(?:https?|javascript|data):\S|\bwww\./i;
```

New tests cover both cases: `<->` and "data: 60 fps" pass, while
`data:text/html,…` and `<img …>` are still refused. The client copy is
identical, and a Vitest test runs both sanitizers on the same inputs to keep
them in step.

---

## 2. Failure Case 02 — An approximate date used as a precise boundary

### AI-generated mistake
`phaseOf()` split clips into "before the first notice / between the notices /
after the exclusion / after the ruling". The split used the `first-notice`
timeline entry, dated `2026-09-18`.

### Why it was incorrect
That date is **not** sourced. The case file (HW1) says
`dateLabel: "17–19 Sep 2026 (exact date not reported)"`, and `2026-09-18` is
only a sort key. The tool still told agents, without any qualification, that
`himass-d2-a` (18 Sep) was recorded "between the notices". That is a
statement the sources cannot support, and an agent would repeat it as fact.
The unit tests did not catch it, because their own fixture used the same
invented date. It was found while reviewing the Copilot screenshot ("Between
the notices (5 days before…)").

### Fix
Each `officialLog` entry now carries `approximate: true` when the source
gives only a range. `phaseOf` uses only exactly dated entries as boundaries:
the 19 Sep exclusion and the 23 Sep ruling. The phases are now
`before-exclusion`, `after-exclusion` and `after-ruling`. A new test, "never
uses the approximately dated first notice as a phase boundary", fails
against the old code (an 18 Sep clip was reported as `between-notices`) and
passes now.

---

## 3. Failure Case 03 — Consent tests that leaked rejections

### AI-generated mistake
The dialog tests started an agent call, drove the dialog, and only then
attached `await expect(call).rejects…`:

```js
await act(async () => { call = mc.callTool("draftCommunityAppeal", …); });
… dispatch "cancel" …
await expect(call).rejects.toThrow("Action canceled by user");
```

### Why it was incorrect
The promise rejected inside `act()`, before any handler was attached.
Vitest reported it even though every assertion passed:

```
⎯⎯⎯⎯⎯⎯ Unhandled Errors ⎯⎯⎯⎯⎯⎯
Error: Action canceled by user
      Tests  57 passed (57)
     Errors  2 errors
```

In CI this fails the run. It also hides real unhandled rejections from the
tool code behind expected ones.

### Fix
A `settle()` helper turns the call into `{ value } | { error }` the moment it
starts, and the tests assert on `error.message`. The run is now clean, with
`Tests 57 passed`, `Errors` absent.

---

## 4. Failure Case 04 — An ambiguous e2e locator

`page.getByLabel("Message")` matched both the chat input labelled "Message"
and the `<ol aria-label="Chat messages">`, because label matching is a
case-insensitive substring match by default:

```
Error: locator.fill: Error: strict mode violation: getByLabel('Message') resolved to 2 elements
```

Fixed with `{ exact: true }` for "Name" and "Message".

### Mutation checks that the final suites catch

| Guard changed on purpose | Result |
| --- | --- |
| `if (approved !== true)` → `if (approved === false)` (a non-boolean "yes" would approve) | `× cancel (or anything but true) rejects …` |
| first notice used as a phase boundary again | `× never uses the approximately dated first notice …` |
| `z.strictObject` → `z.object` (extra keys accepted) | `× invalid input returns isError …` (`bypassConsent: true`) |

---

## Specification issues (brief and slides — not AI failures)

| Source | Issue | What was done |
| --- | --- | --- |
| Slide 27 | `parameters: { roomId: 'string', … }` is not a JSON Schema, and `readOnlyHint` sits at the top level | `inputSchema` is generated from the Zod schema (`z.toJSONSchema`, strict), and `annotations: { readOnlyHint }` follows the WebMCP draft |
| Slide 27 | `client.requestUserInteraction({ reason })` is not checked. If it returned `false`, the code would still post. | The tool calls `client.requestUserInteraction(callback)`, where the callback opens the page's dialog. Anything other than `true` throws `Action canceled by user`, and a missing client fails closed |
| Slide 27 | `return api.post('/chat', params)` forwards the agent's raw parameters | The tool validates and sanitizes the input first, and the server validates it again with the same strict contract |
| Brief | "compareBanTimeline … official server ban log timestamps": no server log has been published, only dated notices | The tool compares against the sourced notice dates, marks approximate dates, and labels the clip timestamps as sample data |
| Brief | "Part 2, Slide 31" was not among the slides provided (23–27) | Followed slide 27 and the HW2 brief |

## Project Rules check (`LAB5/HW/Project_Rule.md`)

| Rule | Enforcement | Test |
| --- | --- | --- |
| 1 Zero Div-Soup | The dialog uses `<dl>`/`<blockquote>`/`<menu>`; the chat is an `<ol>` of `<li>`; the copilot uses a `<table>` with `<caption>` and `<th scope>` | Rule source checks in `App.test.jsx` and `ReelCard.test.jsx` (comments stripped) |
| 2 Typeguards | Strict Zod schemas on the client and server, `ConsentDialog` props, `requestConsent`, `parseStreamEvent`, response guards in each API client | "rejects …" tests on both sides |
| 3 XSS-safe | Agent text, chat lines and titles are rendered as text; markup and links are refused on write | `<img onerror>` in chat and in the consent body renders literally; `document.querySelector("img")` is null |
| 4 One-direction mounting | One consent queue → one dialog at a time; the chat merges by `_id` in time order | "two agent calls queue: one dialog at a time"; chat order test |
