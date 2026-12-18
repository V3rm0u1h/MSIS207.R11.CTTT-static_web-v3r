# QA agent report (LAB6 ex2, self-healing loop)

- Page: http://127.0.0.1:<port>/index.html
- Model: scripted plan (MockLanguageModelV4, no API key)
- Steps used: 11 (cap 20 per generate call), approval rounds: 2
- Tool sequence: browser_navigate → browser_snapshot → lint_semantic_markup → apply_patch → browser_navigate → browser_snapshot → new_page → performance_start_trace → list_network_requests → list_console_messages

## 1. Accessibility tree (Playwright MCP `browser_snapshot`)

Before repair:
- `- generic [ref=e9]: Like`

After the approved repair:
- `- button "Like" [ref=f1e9]`

## 2. Source lint (lab6-webdev-tools `lint_semantic_markup`)

- `[{"rule":"clickable-div","line":17,"message":"Clickable <div> is not keyboard-focusable and has no role; use <button type=\"button\">.","snippet":"<div class=\"like\" onclick=\"like(1)\">Like</div>"}]}`

## 3. Performance (Chrome DevTools MCP trace)

- `- LCP: 141 ms`
- `- CLS: 0.00`

INP needs a real user interaction. A reload trace cannot measure it, so it is not reported.

## 4. Network waterfall: failed requests

- `reqid=4 GET http://127.0.0.1:<port>/feed.json [404]`

## 5. Console errors

- `msgid=2 [error] Failed to load resource: the server responded with a status of 404 (Not Found) (0 args)`

## 6. Human approvals

- `apply_patch: APPROVED`

## 7. Repair patch for review

```diff
--- a/fixtures/site/index.html
+++ b/fixtures/site/index.html
@@ -17,1 +17,1 @@
-          <div class="like" onclick="like(1)">Like</div>
+          <button type="button" class="like" onclick="like(1)">Like</button>
```

## Agent summary (model text, untrusted)

```text
QA run complete. See the evidence sections of the report.
```
