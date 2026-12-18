import { tool } from 'ai';
import * as z from 'zod/v4';
import { describe, expect, it } from 'vitest';
import type { McpConnection } from './mcpConnections.js';
import { lineDiff, renderReport } from './report.js';
import { mergeTools, pageIdFrom } from './selfHeal.js';

const fakeConn = (name: string, tools: string[]): McpConnection =>
  ({
    name,
    client: undefined as never,
    tools: Object.fromEntries(tools.map((t) => [t, tool({ inputSchema: z.object({}), execute: async () => t })])),
    close: async () => {},
  }) as McpConnection;

describe('self-heal helpers', () => {
  it('mergeTools refuses duplicate tool names across servers instead of shadowing', () => {
    expect(Object.keys(mergeTools([fakeConn('a', ['x']), fakeConn('b', ['y'])]))).toEqual(['x', 'y']);
    expect(() => mergeTools([fakeConn('a', ['x']), fakeConn('b', ['x'])])).toThrow(TypeError);
  });

  it('pageIdFrom reads the selected DevTools page, titles with spaces included', () => {
    const out = '## Pages\n1: about:blank\n2: QA fixture: evidence feed (http://127.0.0.1:5/index.html) [selected]\n';
    expect(pageIdFrom([out])).toBe(2);
    expect(() => pageIdFrom(['nothing'])).toThrow(TypeError);
  });

  it('lineDiff shows only the changed lines', () => {
    expect(lineDiff('f', 'a\nb\nc', 'a\nB\nc')).toBe('--- a/f\n+++ b/f\n@@ -2,1 +2,1 @@\n-b\n+B');
    expect(lineDiff('f', 'same', 'same')).toBe('');
    expect(lineDiff('f', 'a\r\nb\r\n', 'a\r\nB\r\n')).toBe('--- a/f\n+++ b/f\n@@ -2,1 +2,1 @@\n-b\n+B');
  });

  it('model text cannot break out of its fenced block in the report', () => {
    const md = renderReport(
      { text: '```\n# Injected heading\n```', totalSteps: 1, rounds: 1, approvals: [], toolCalls: [], toolResults: [], pageUrl: 'u', model: 'm' },
      '',
    );
    const tail = md.slice(md.indexOf('## Agent summary'));
    expect(tail.match(/^```/gm)).toHaveLength(2);
  });
});
