import { describe, expect, it } from 'vitest';
import { decideApproval, isLoopbackUrl } from './approvalPolicy.js';

describe('approval policy', () => {
  it('apply_patch always needs a human', () => {
    expect(decideApproval('apply_patch', { path: 'index.html' })).toBe('user-approval');
  });
  it('read-only analysis and snapshot tools run without approval', () => {
    for (const t of ['inspect_component', 'lint_semantic_markup', 'browser_snapshot', 'take_snapshot', 'list_network_requests', 'performance_stop_trace']) {
      expect(decideApproval(t, {}), t).toBe('not-applicable');
    }
  });
  it('unknown and browser-mutating tools default to user-approval (allowlist, not denylist)', () => {
    for (const t of ['browser_click', 'browser_type', 'browser_evaluate', 'browser_file_upload', 'evaluate_script', 'some_new_tool']) {
      expect(decideApproval(t, {}), t).toBe('user-approval');
    }
  });
  it('navigation is limited to loopback; anything else is auto-denied', () => {
    expect(decideApproval('browser_navigate', { url: 'http://127.0.0.1:5173/' })).toBe('not-applicable');
    expect(decideApproval('navigate_page', { type: 'reload' })).toBe('not-applicable');
    expect(decideApproval('browser_navigate', { url: 'https://attacker.example/' })).toMatchObject({ type: 'denied' });
    expect(decideApproval('new_page', { url: 'file:///C:/Windows/win.ini' })).toMatchObject({ type: 'denied' });
    expect(decideApproval('browser_navigate', {})).toMatchObject({ type: 'denied' });
  });
  it('isLoopbackUrl rejects lookalikes', () => {
    expect(isLoopbackUrl('http://127.0.0.1.evil.example/')).toBe(false);
    expect(isLoopbackUrl('http://localhost@evil.example/')).toBe(false);
    expect(isLoopbackUrl('http://[::1]:3000/')).toBe(true);
  });
});
