import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { connectInMemory, tempWorkspace } from '../test/helpers.js';
import { InspectOutput, LintOutput, PatchOutput } from './createServer.js';
import type { Logger } from './log.js';

let ws: Awaited<ReturnType<typeof tempWorkspace>>;
let conn: Awaited<ReturnType<typeof connectInMemory>>;
const logs: string[] = [];
const capture: Logger = {
  debug: (m) => logs.push(m),
  info: (m) => logs.push(m),
  warn: (m) => logs.push(m),
  error: (m) => logs.push(m),
};

beforeEach(async () => {
  logs.length = 0;
  ws = await tempWorkspace();
  conn = await connectInMemory(ws.root, capture);
});
afterEach(async () => {
  await conn.close();
  await ws.dispose();
});

describe('strict tool registration', () => {
  it('lists exactly the three tools, each with input AND output JSON Schema', async () => {
    const { tools } = await conn.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['apply_patch', 'inspect_component', 'lint_semantic_markup']);
    for (const tool of tools) {
      expect(tool.description?.length).toBeGreaterThan(20);
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.outputSchema?.type).toBe('object');
      expect(tool.inputSchema.additionalProperties).toBe(false);
    }
  });

  it('marks apply_patch destructive and the analysers read-only', async () => {
    const { tools } = await conn.client.listTools();
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    expect(byName.apply_patch?.annotations?.destructiveHint).toBe(true);
    expect(byName.inspect_component?.annotations?.readOnlyHint).toBe(true);
    expect(byName.lint_semantic_markup?.annotations?.readOnlyHint).toBe(true);
  });
});

describe('structured output', () => {
  it('inspect_component returns structuredContent that matches its outputSchema', async () => {
    const result = await conn.client.callTool({ name: 'inspect_component', arguments: { path: 'Comment.tsx' } });
    expect(result.isError).toBeFalsy();
    const data = InspectOutput.parse(result.structuredContent);
    // the same JSON is mirrored into the text block for content-only hosts
    const text = (result.content as Array<{ type: string; text: string }>)[0]?.text ?? '';
    expect(JSON.parse(text.slice(text.indexOf('\n') + 1))).toEqual(data);
    expect(data).toMatchObject({ path: 'Comment.tsx', divCount: 4, semanticCount: 0, divRatio: 1 });
  });

  it('lint_semantic_markup reports the planted clickable div and dangerouslySetInnerHTML', async () => {
    const html = LintOutput.parse(
      (await conn.client.callTool({ name: 'lint_semantic_markup', arguments: { path: 'index.html' } })).structuredContent,
    );
    expect(html.passed).toBe(false);
    expect(html.findings.map((f) => [f.rule, f.line])).toEqual([['clickable-div', 17]]);

    const tsx = LintOutput.parse(
      (await conn.client.callTool({ name: 'lint_semantic_markup', arguments: { path: 'Comment.tsx' } })).structuredContent,
    );
    expect(tsx.findings.map((f) => f.rule)).toEqual(['div-soup', 'unsafe-html-sink']);
  });
});

describe('error frame protocol (isError, never a crash)', () => {
  it('missing file -> isError result with a readable message', async () => {
    const result = await conn.client.callTool({ name: 'inspect_component', arguments: { path: 'nope.html' } });
    expect(result.isError).toBe(true);
    expect(result.content).toEqual([{ type: 'text', text: expect.stringMatching(/^NOT_FOUND: /) }]);
    expect(result.structuredContent).toBeUndefined();
  });

  it('path traversal -> isError OUTSIDE_WORKSPACE, nothing read', async () => {
    for (const p of ['../package.json', '..\\..\\secret.txt', path.resolve('/etc/passwd')]) {
      const result = await conn.client.callTool({ name: 'inspect_component', arguments: { path: p } });
      expect(result.isError, p).toBe(true);
      expect(JSON.stringify(result.content)).toContain('OUTSIDE_WORKSPACE');
    }
  });

  it('schema violation (extra/missing args) -> isError result, server keeps serving', async () => {
    const bad = await conn.client.callTool({ name: 'inspect_component', arguments: { file: 'index.html' } });
    expect(bad.isError).toBe(true);
    const good = await conn.client.callTool({ name: 'inspect_component', arguments: { path: 'index.html' } });
    expect(good.isError).toBeFalsy();
  });

  it('ambiguous / missing patch target -> isError and the file is untouched', async () => {
    const before = await readFile(path.join(ws.root, 'Comment.tsx'), 'utf8');
    const ambiguous = await conn.client.callTool({
      name: 'apply_patch',
      arguments: { path: 'Comment.tsx', search: '<div', replace: '<section', reason: 'test ambiguity' },
    });
    expect(ambiguous.isError).toBe(true);
    expect(JSON.stringify(ambiguous.content)).toContain('PATCH_AMBIGUOUS');
    const missing = await conn.client.callTool({
      name: 'apply_patch',
      arguments: { path: 'Comment.tsx', search: 'not-in-file', replace: 'x', reason: 'test no match' },
    });
    expect(JSON.stringify(missing.content)).toContain('PATCH_NO_MATCH');
    expect(await readFile(path.join(ws.root, 'Comment.tsx'), 'utf8')).toBe(before);
    expect(logs).toContain('apply_patch failed');
  });
});

describe('apply_patch', () => {
  it('matches an LF multi-line search against a CRLF file and keeps CRLF', async () => {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(path.join(ws.root, 'crlf.html'), '<main>\r\n  <div onclick="x()">Go</div>\r\n</main>\r\n');
    const result = await conn.client.callTool({
      name: 'apply_patch',
      arguments: {
        path: 'crlf.html',
        search: '<main>\n  <div onclick="x()">Go</div>',
        replace: '<main>\n  <button type="button" onclick="x()">Go</button>',
        reason: 'crlf test',
      },
    });
    expect(result.isError).toBeFalsy();
    expect(await readFile(path.join(ws.root, 'crlf.html'), 'utf8')).toBe(
      '<main>\r\n  <button type="button" onclick="x()">Go</button>\r\n</main>\r\n',
    );
  });

  it('replaces a unique snippet and the lint finding disappears', async () => {
    const result = await conn.client.callTool({
      name: 'apply_patch',
      arguments: {
        path: 'index.html',
        search: '<div class="like" onclick="like(1)">Like</div>',
        replace: '<button type="button" class="like" onclick="like(1)">Like</button>',
        reason: 'clickable div is not keyboard reachable',
      },
    });
    expect(PatchOutput.parse(result.structuredContent).applied).toBe(true);
    const lint = LintOutput.parse(
      (await conn.client.callTool({ name: 'lint_semantic_markup', arguments: { path: 'index.html' } })).structuredContent,
    );
    expect(lint.passed).toBe(true);
  });
});
