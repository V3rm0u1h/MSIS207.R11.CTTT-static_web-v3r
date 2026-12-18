import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_WORKSPACE } from '../config.js';
import { connectPlaywright, type McpConnection } from './mcpConnections.js';
import { createQaAgent } from './qaAgent.js';
import { runWithApprovals } from './runWithApprovals.js';
import { scriptedModel } from './scriptedModel.js';
import { serveStatic } from './staticSite.js';

let site: Awaited<ReturnType<typeof serveStatic>>;
let pw: McpConnection;

beforeAll(async () => {
  site = await serveStatic(DEFAULT_WORKSPACE);
  pw = await connectPlaywright({ browser: 'msedge', headless: true });
}, 60_000);
afterAll(async () => {
  await pw?.close();
  await site?.close();
});

describe('Playwright MCP (real @playwright/mcp, installed Edge, headless)', () => {
  it('exposes browser_snapshot and no vision tools', () => {
    const names = Object.keys(pw.tools);
    expect(names).toContain('browser_snapshot');
    expect(names).toContain('browser_navigate');
    expect(names.some((n) => n.includes('screen_') || n.includes('mouse_click_xy'))).toBe(false);
  });

  it('agent reads the accessibility tree: the planted clickable div is not a button', async () => {
    const model = scriptedModel([
      { calls: [{ toolName: 'browser_navigate', input: { url: `${site.origin}/index.html` } }] },
      { calls: [{ toolName: 'browser_snapshot', input: {} }] },
      { text: (ctx) => ctx.toolOutputs.at(-1) ?? '' },
    ]);
    const run = await runWithApprovals(createQaAgent({ model, tools: pw.tools }), 'audit the page', async () => false);
    expect(run.approvals).toEqual([]);
    expect(run.toolCalls).toEqual(['browser_navigate', 'browser_snapshot']);
    const snapshot = run.text;
    expect(snapshot).toContain('heading \\"Evidence feed\\" [level=1]');
    expect(snapshot).toMatch(/generic[^\n]*Like/);
    expect(snapshot).not.toMatch(/button \\"Like\\"/);
  }, 60_000);

  it('auto-denies navigation away from loopback without asking the human', async () => {
    const model = scriptedModel([
      { calls: [{ toolName: 'browser_navigate', input: { url: 'https://example.com/' } }] },
      { text: (ctx) => ctx.toolOutputs.at(-1) ?? '' },
    ]);
    let asked = 0;
    const run = await runWithApprovals(createQaAgent({ model, tools: pw.tools }), 'go', async () => {
      asked += 1;
      return true;
    });
    expect(asked).toBe(0);
    expect(run.text).toContain('loopback');
  }, 60_000);
});
