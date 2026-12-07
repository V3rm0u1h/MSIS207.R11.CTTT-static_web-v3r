# PRD 02 — Human-in-the-Loop Consent for State-Mutating Agent Tools

Exercise 3.2 · Commit 2 · Frontend

## 1. Objective

Allow a browser agent to post a public appeal to a chat room, but **only after the human explicitly approves the exact text**. This defends against prompt injection: a malicious clip description or chat message cannot make an agent post on the user's behalf without the user seeing and confirming it.

## 2. Deliverables

- `src/mcp/sendSupportMessage.js`
- `src/hooks/useSupportMessageMcp.js` (registration + teardown)
- `src/components/ConsentDialog.jsx` (accessible confirmation modal)
- `src/mcp/devModelContext.js` (development-only WebMCP shim)
- Tests

## 3. Functional Requirements

### 3.1 Required execute body

`src/mcp/sendSupportMessage.js` must contain:

```js
execute: async ({ roomId, message }) => {
  // Enforce Human Confirmation Modal for State Mutation
  const confirmed = await navigator.modelContext
    .requestUserInteraction({
      type: 'confirm',
      prompt: `Post public appeal to room ${roomId}: "${message}"?`
    });

  if (!confirmed) throw new Error('Action canceled by user');
  return await postMessageToApi(roomId, message);
}
```

### 3.2 Safety rules

- **No network before confirmation.** Nothing is sent until `requestUserInteraction` resolves `true`.
- **Cancel:** `false` throws `Action canceled by user` and makes zero requests.
- **Fail closed:** if `requestUserInteraction` is missing or throws, nothing is posted.
- **Validation after approval:** `postMessageToApi` validates again before sending. `roomId` must be one of the known rooms and `message` a trimmed string of 1–1000 characters. A signed-in user is required, and the user's own Firebase ID token is used.
- **Schema:** the tool declares `readOnlyHint: false`, and its parameters schema constrains `roomId` (enum) and `message` (`maxLength: 1000`).
- **Displaying the appeal:** the consent dialog shows the prompt as **text** (XSS-safe) in full, so the user sees exactly what will be posted.

### 3.3 Registration

`useSupportMessageMcp()` registers `sendSupportMessage` once (feature-detected, like PRD 01) and calls `unregisterTool('sendSupportMessage')` on unmount.

### 3.4 Development shim

Real browsers do not ship WebMCP yet. `devModelContext.js` installs a minimal `navigator.modelContext` **only** when `import.meta.env.DEV` is true and `VITE_WEBMCP_DEV_SHIM=true`. It provides:

- `registerTool` and `unregisterTool`, backed by a `Map`
- `listTools()` and `callTool(name, args)`, for a simulated agent
- `requestUserInteraction({ type: 'confirm', prompt })`, which opens `ConsentDialog` and resolves `true` or `false`

The shim never replaces a native `navigator.modelContext`.

### 3.5 Consent dialog (WCAG 2.2)

- Native `<dialog>` opened with `showModal()`. It has `aria-labelledby` and `aria-describedby`, and focus moves into it.
- Escape counts as Cancel.
- Buttons: "Approve and post" and "Cancel". Both are at least 44×44 px with visible focus.
- The default focus is **Cancel**, so a stray Enter cannot approve.

## 4. Constraints

- No auto-approval, no "remember my choice", and no approval inside the tool itself.
- No posting with any identity other than the signed-in user's token.
- The shim is excluded from production builds.

## 5. Acceptance Criteria

- Approve: exactly one POST with the confirmed text.
- Cancel, a missing API or a thrown API: zero requests, and the error propagates to the agent.
- Injection-style text is displayed literally in the dialog and is never executed.
- The tool is registered with `readOnlyHint: false`, and unregistered on unmount.

## 6. Git Commit

`feat(webmcp): gate sendSupportMessage behind human consent`
