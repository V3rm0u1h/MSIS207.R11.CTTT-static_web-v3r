import { describe, expect, it } from 'vitest';
import { PLANTED, makeLeakyProject } from '../testHelpers.js';
import { isPlaceholder, redact, scanEnvLeaks, scanText } from './envLeaks.js';

describe('scanText', () => {
  it('detects each planted provider key and redacts it', () => {
    const findings = scanText('a.ts', `const a = "${PLANTED.aws}";\nconst b = "${PLANTED.google}";`);
    expect(findings.map((f) => [f.rule, f.line])).toEqual([
      ['aws-access-key-id', 1],
      ['google-api-key', 2],
    ]);
    for (const f of findings) {
      expect(f.preview).toMatch(/^.{4}\*+$/);
      expect(JSON.stringify(f)).not.toContain(PLANTED.aws.slice(4));
    }
  });

  it('flags secret-named literals but not env lookups or placeholders', () => {
    const src = [
      `const clientSecret = "${PLANTED.envSecret}";`,
      'const apiKey = process.env.API_KEY;',
      'const token = "your-token-here-xxxx";',
      'const password = "changeme";',
      'const label = "a-very-long-but-harmless-string";',
    ].join('\n');
    expect(scanText('b.ts', src).map((f) => [f.rule, f.line])).toEqual([['hardcoded-secret-assignment', 1]]);
  });

  it('env files: VITE_ secrets are high, server secrets medium, placeholders ignored', () => {
    const env = `VITE_FIREBASE_API_KEY=demo-api-key\nVITE_STRIPE_SECRET=${PLANTED.envSecret}\nDB_PASSWORD=${PLANTED.envSecret}\nPORT=3000\n`;
    expect(scanText('.env', env).map((f) => [f.severity, f.rule, f.line])).toEqual([
      ['high', 'secret-in-browser-env', 2],
      ['medium', 'hardcoded-secret-assignment', 3],
    ]);
  });

  it('PEM private keys are found by header', () => {
    expect(scanText('k.pem.txt', '-----BEGIN RSA PRIVATE KEY-----\nMIIE...')[0]?.rule).toBe('private-key-block');
  });

  it('placeholder + redact helpers', () => {
    expect(isPlaceholder('demo-api-key')).toBe(true);
    expect(isPlaceholder('local-key')).toBe(true);
    expect(isPlaceholder(PLANTED.envSecret)).toBe(false);
    expect(redact('abcdefghijkl')).toBe('abcd********');
  });
});

describe('scanEnvLeaks (filesystem)', () => {
  it('planted project: every leak found, .env reported as not git-ignored', async () => {
    const p = await makeLeakyProject({ ignoreEnv: false });
    try {
      const report = await scanEnvLeaks(p.root, p.root);
      expect(report.passed).toBe(false);
      expect(report.envFiles).toEqual([{ file: '.env', gitignored: false }]);
      expect(report.findings.map((f) => `${f.severity}:${f.rule}:${f.file}:${f.line}`)).toEqual([
        'high:env-file-not-gitignored:.env:1',
        'medium:hardcoded-secret-assignment:.env:1',
        'high:secret-in-browser-env:.env:2',
        'high:google-api-key:src/maps.ts:1',
        'high:stripe-live-key:src/payments.ts:2',
        'high:aws-access-key-id:src/payments.ts:3',
      ]);
    } finally {
      await p.dispose();
    }
  });

  it('same project with .env git-ignored: the ignore finding disappears, source leaks remain', async () => {
    const p = await makeLeakyProject({ ignoreEnv: true });
    try {
      const report = await scanEnvLeaks(p.root, p.root);
      expect(report.envFiles).toEqual([{ file: '.env', gitignored: true }]);
      expect(report.findings.some((f) => f.rule === 'env-file-not-gitignored')).toBe(false);
      expect(report.findings.filter((f) => f.file.startsWith('src/'))).toHaveLength(3);
    } finally {
      await p.dispose();
    }
  });
});
