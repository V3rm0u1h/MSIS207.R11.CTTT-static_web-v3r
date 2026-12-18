import { describe, expect, it } from 'vitest';
import { auditSnapshot, authSettled, extractSnapshotYaml, findRef, parseSnapshot } from './snapshotAudit.js';

const GOOD = `- banner [ref=e2]:
  - heading "#JUSTICEFORHIMASSTANVUU" [level=1] [ref=e3]
  - navigation "Account" [ref=e4]:
    - button "Sign in" [ref=e5] [cursor=pointer]
- main [ref=e6]:
  - heading "Evidence feed" [level=2] [ref=e7]
  - article "Alice Evidence" [ref=e8]:
    - button "Like Alice Evidence's evidence, 0 likes" [pressed=false] [ref=e9]
    - link "Source" [ref=e10] [cursor=pointer]:
      - /url: https://example.org
`;

const BAD = `- generic [ref=e1]:
  - main [ref=e2]:
    - heading "Feed" [level=1] [ref=e3]
    - heading "Deep" [level=3] [ref=e4]
    - button [ref=e5]:
      - img [ref=e6]
    - generic [ref=e7]: Like
    - dialog [ref=e8]:
      - textbox [ref=e9]
`;

describe('snapshot audit', () => {
  it('parses role, quoted name, attrs, ref and depth', () => {
    const nodes = parseSnapshot(GOOD);
    expect(nodes[3]).toMatchObject({ role: 'button', name: 'Sign in', ref: 'e5', depth: 2, attrs: ['cursor=pointer'] });
    expect(nodes.find((n) => n.role === 'heading')?.attrs).toEqual(['level=1']);
  });

  it('a well-formed tree passes', () => {
    expect(auditSnapshot(GOOD)).toEqual([]);
  });

  it('reports every planted live-DOM defect in tree order', () => {
    expect(auditSnapshot(BAD).map((f) => `${f.line}:${f.rule}`)).toEqual([
      '1:missing-landmark',
      '1:missing-landmark',
      '4:heading-level-skip',
      '5:interactive-without-name',
      '6:image-without-alt',
      '7:possible-clickable-generic',
      '8:dialog-without-name',
      '9:interactive-without-name',
    ]);
  });

  it('extracts the yaml block from an MCP response and finds refs', () => {
    const response = `### Page\n- Page URL: x\n### Snapshot\n\`\`\`yaml\n${GOOD}\`\`\`\n`;
    const yaml = extractSnapshotYaml(response);
    expect(findRef(yaml, 'button', 'Sign in')).toBe('e5');
    expect(findRef(yaml, 'button', /^Like /)).toBe('e9');
    expect(() => findRef(yaml, 'button', 'Nope')).toThrow(TypeError);
  });
});

describe('auth settle (CI race regression)', () => {
  // Captured shape of ex0 while Firebase auth is still resolving: the CI run on
  // 255b5fe snapshotted this state and failed with "No button named Sign in".
  const LOADING = `- banner [ref=e3]:
  - heading "#JUSTICEFORHIMASSTANVUU" [level=1] [ref=e4]
  - navigation "Account" [ref=e5]:
    - status [ref=e6]: Checking session…
- main [ref=e7]:
  - article "Audit Poster" [ref=e8]
`;

  it('a loading snapshot is not settled and has no Sign in ref yet', () => {
    expect(authSettled(LOADING)).toBe(false);
    expect(() => findRef(LOADING, 'button', 'Sign in')).toThrow(TypeError);
  });

  it('signed-out and signed-in snapshots are settled', () => {
    expect(authSettled(GOOD)).toBe(true);
    expect(authSettled('- navigation "Account":\n  - button "Sign out" [ref=e9]')).toBe(true);
  });
});
