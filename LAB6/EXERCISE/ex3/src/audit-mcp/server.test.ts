import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { EnvLeaksOutput, WcagOutput } from './createAuditServer.js';
import { PLANTED, connectAudit, makeLeakyProject } from './testHelpers.js';

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures');
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
});

describe('Sprint 3 audit MCP server', () => {
  it('registers exactly the two tools with input + output schemas, read-only', async () => {
    const conn = await connectAudit(fixtures);
    cleanups.push(conn.close);
    const { tools } = await conn.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['audit_wcag_buttons', 'check_env_leaks']);
    for (const t of tools) {
      expect(t.outputSchema?.type).toBe('object');
      expect(t.inputSchema.additionalProperties).toBe(false);
      expect(t.annotations?.readOnlyHint).toBe(true);
    }
  });

  it('planted secret -> isError: true + structuredContent with redacted previews', async () => {
    const p = await makeLeakyProject({ ignoreEnv: false });
    cleanups.push(p.dispose);
    const conn = await connectAudit(p.root);
    cleanups.push(conn.close);
    const res = await conn.client.callTool({ name: 'check_env_leaks', arguments: { path: '.' } });
    expect(res.isError).toBe(true);
    const data = EnvLeaksOutput.parse(res.structuredContent);
    expect(data.passed).toBe(false);
    expect(data.findings.some((f) => f.rule === 'aws-access-key-id')).toBe(true);
    const wire = JSON.stringify(res);
    for (const secret of Object.values(PLANTED)) expect(wire).not.toContain(secret);
  });

  it('planted unlabelled button -> isError: true + structuredContent', async () => {
    const conn = await connectAudit(fixtures);
    cleanups.push(conn.close);
    const res = await conn.client.callTool({ name: 'audit_wcag_buttons', arguments: { path: 'planted' } });
    expect(res.isError).toBe(true);
    const data = WcagOutput.parse(res.structuredContent);
    expect(data.findings.filter((f) => f.rule === 'button-missing-accessible-name')).toHaveLength(3);
  });

  it('clean target -> no isError, passed: true', async () => {
    const conn = await connectAudit(fixtures);
    cleanups.push(conn.close);
    const res = await conn.client.callTool({ name: 'audit_wcag_buttons', arguments: { path: 'clean' } });
    expect(res.isError).toBeFalsy();
    expect(WcagOutput.parse(res.structuredContent).passed).toBe(true);
  });

  it('path escape / missing path / bad args -> isError text, server keeps serving', async () => {
    const conn = await connectAudit(fixtures);
    cleanups.push(conn.close);
    for (const args of [{ path: '../..' }, { path: 'nope' }, { dir: 'x' }]) {
      const res = await conn.client.callTool({ name: 'check_env_leaks', arguments: args });
      expect(res.isError, JSON.stringify(args)).toBe(true);
    }
    const ok = await conn.client.callTool({ name: 'audit_wcag_buttons', arguments: { path: 'clean' } });
    expect(ok.isError).toBeFalsy();
  });
});
