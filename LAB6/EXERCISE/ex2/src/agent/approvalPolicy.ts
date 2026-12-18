/**
 * Human-in-the-loop policy for the QA agent.
 *
 * Allowlist, not denylist: only tools that cannot change state run without
 * a human. Anything else, including tools an MCP server adds later,
 * stops at 'user-approval'. Browser navigation is limited to loopback so a
 * prompt-injected page cannot send the agent somewhere else.
 */
export type ApprovalStatus =
  | 'not-applicable'
  | 'user-approval'
  | { type: 'denied'; reason: string };

/** Read-only tools from our server, Playwright MCP and Chrome DevTools MCP. */
export const READ_ONLY_TOOLS: ReadonlySet<string> = new Set([
  // lab6-webdev-tools
  'inspect_component',
  'lint_semantic_markup',
  // @playwright/mcp
  'browser_snapshot',
  'browser_console_messages',
  'browser_network_requests',
  'browser_wait_for',
  'browser_close',
  'browser_resize',
  // chrome-devtools-mcp
  'take_snapshot',
  'list_console_messages',
  'get_console_message',
  'list_network_requests',
  'get_network_request',
  'performance_start_trace',
  'performance_stop_trace',
  'performance_analyze_insight',
  'list_pages',
  'lighthouse_audit',
]);

/** Tools that write to disk; always a human decision. */
export const STATE_MUTATING_TOOLS: ReadonlySet<string> = new Set(['apply_patch']);

const NAVIGATION_TOOLS: ReadonlySet<string> = new Set(['browser_navigate', 'navigate_page', 'new_page']);

export function isLoopbackUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

export function decideApproval(toolName: string, input: unknown): ApprovalStatus {
  if (STATE_MUTATING_TOOLS.has(toolName)) return 'user-approval';
  if (NAVIGATION_TOOLS.has(toolName)) {
    const url = typeof input === 'object' && input !== null ? (input as { url?: unknown }).url : undefined;
    // navigate_page may also be called with { type: 'reload' } and no url.
    if (url === undefined && toolName === 'navigate_page') return 'not-applicable';
    return isLoopbackUrl(url)
      ? 'not-applicable'
      : { type: 'denied', reason: `Navigation is limited to loopback URLs; got ${String(url)}` };
  }
  if (READ_ONLY_TOOLS.has(toolName)) return 'not-applicable';
  return 'user-approval';
}
