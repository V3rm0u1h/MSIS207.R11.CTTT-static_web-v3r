import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import * as z from 'zod/v4';
import { EnvLeaksOutput, WcagOutput } from '../audit-mcp/createAuditServer.js';
import { auditSnapshot, authSettled, extractSnapshotYaml, findRef, summarizeRoles, type SnapshotFinding } from './snapshotAudit.js';

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const FeedAuditConfig = z.object({
  feedUrl: z.url().default('http://localhost:5201'),
  emulatorUrl: z.url().default('http://127.0.0.1:9201'),
  apiUrl: z.url().default('http://127.0.0.1:4201'),
  emulatorApiKey: z.string().min(1).default('demo-api-key'),
  browser: z.enum(['msedge', 'chrome', 'chromium']).default('msedge'),
  ex0Root: z.string().min(1).default(path.resolve(pkgRoot, '..', 'ex0')),
});
export type FeedAuditConfig = z.infer<typeof FeedAuditConfig>;

export interface SnapshotState {
  state: string;
  roles: Record<string, number>;
  findings: SnapshotFinding[];
  yaml: string;
}

export interface FeedAuditResult {
  feedUrl: string;
  states: SnapshotState[];
  console: { errors: number; warnings: number };
  envLeaks: z.infer<typeof EnvLeaksOutput>;
  envLeaksIsError: boolean;
  wcag: z.infer<typeof WcagOutput>;
  wcagIsError: boolean;
  passed: boolean;
}

const textOf = (r: { content?: unknown }) =>
  (Array.isArray(r.content) ? (r.content as Array<{ type: string; text?: string }>) : []).map((c) => c.text ?? '').join('\n');

async function stdioClient(args: string[], env?: Record<string, string>): Promise<Client> {
  const client = new Client({ name: 'lab6-ex3-feed-audit', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args, stderr: 'ignore', ...(env ? { env: { ...(process.env as Record<string, string>), ...env } } : {}) }),
  );
  return client;
}

async function signUp(cfg: FeedAuditConfig, displayName: string) {
  const email = `${displayName.toLowerCase().replace(/\W+/g, '')}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const password = 'audit-2026-pass';
  const res = await fetch(`${cfg.emulatorUrl}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${cfg.emulatorApiKey}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, displayName, returnSecureToken: true }),
  });
  if (!res.ok) throw new TypeError(`Auth emulator signUp failed (${res.status}); is the ex0 stack running?`);
  const body = z.object({ idToken: z.string().min(1) }).parse(await res.json());
  return { email, password, displayName, idToken: body.idToken };
}

/** Sprint 3 brief: "Execute a Playwright MCP snapshot audit against your Sprint 1 Social Feed to verify live DOM accessibility". */
export async function runFeedAudit(input: Partial<FeedAuditConfig> = {}): Promise<FeedAuditResult> {
  const cfg = FeedAuditConfig.parse(input);
  const poster = await signUp(cfg, 'Audit Poster');
  const viewer = await signUp(cfg, 'Audit Viewer');

  // Seed one post through the real API so post cards (Like/Verify/Share) are in the tree.
  const form = new FormData();
  form.set('caption', `Sprint 3 accessibility audit probe ${new Date().toISOString()}`);
  const created = await fetch(`${cfg.apiUrl}/api/posts`, { method: 'POST', headers: { authorization: `Bearer ${poster.idToken}` }, body: form });
  if (created.status !== 201) throw new TypeError(`Seeding a post failed with ${created.status}`);

  const pw = await stdioClient([
    path.join(pkgRoot, 'node_modules', '@playwright', 'mcp', 'cli.js'),
    '--browser', cfg.browser, '--headless', '--isolated', '--image-responses', 'omit',
    '--output-dir', path.join(os.tmpdir(), 'lab6-ex3-playwright-mcp'),
  ]);
  const states: SnapshotState[] = [];
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await pw.callTool({ name, arguments: args });
    if (r.isError) throw new TypeError(`${name} failed: ${textOf(r).slice(0, 300)}`);
    return textOf(r);
  };
  const capture = async (state: string, requireLandmarks?: string[]) => {
    const response = await call('browser_snapshot', {});
    const yaml = extractSnapshotYaml(response);
    states.push({
      state,
      roles: summarizeRoles(yaml),
      findings: auditSnapshot(yaml, requireLandmarks ? { requireLandmarks } : {}),
      yaml,
    });
    return yaml;
  };

  const walkFeed = async (): Promise<{ errors: number; warnings: number }> => {
    await call('browser_navigate', { url: cfg.feedUrl });
    await call('browser_wait_for', { text: 'Audit Poster', time: 20 });
    // The feed can render before Firebase auth resolves (slow CI runners): poll until it settles.
    for (let attempt = 0; !authSettled(extractSnapshotYaml(await call('browser_snapshot', {}))); attempt += 1) {
      if (attempt >= 30) throw new TypeError('ex0 auth state did not settle within 30 s ("Checking session…" still shown)');
      await call('browser_wait_for', { time: 1 });
    }
    const signedOut = await capture('1. signed out: feed + stories');

    await call('browser_click', { target: findRef(signedOut, 'button', 'Sign in'), element: 'Sign in button' });
    const dialog = await capture('2. sign-in dialog open');
    await call('browser_fill_form', {
      fields: [
        { name: 'Email', type: 'textbox', target: findRef(dialog, 'textbox', 'Email'), value: viewer.email },
        { name: 'Password', type: 'textbox', target: findRef(dialog, 'textbox', 'Password'), value: viewer.password },
      ],
    });
    await call('browser_press_key', { key: 'Enter' });
    await call('browser_wait_for', { text: 'Signed in as', time: 20 });
    const signedIn = await capture('3. signed in: upload form + reactions');
    // Prove the reaction controls are reachable by role + name before declaring success.
    findRef(signedIn, 'button', /^Like Audit Poster's evidence/);
    findRef(signedIn, 'button', /^Verify Audit Poster's evidence/);
    const consoleText = await call('browser_console_messages', { level: 'warning', all: true });
    const counts = /Errors: (\d+), Warnings: (\d+)/.exec(consoleText);
    if (!counts) throw new TypeError(`Unexpected browser_console_messages output: ${consoleText.slice(0, 200)}`);
    return { errors: Number(counts[1]), warnings: Number(counts[2]) };
  };

  let consoleSeen: { errors: number; warnings: number };
  try {
    consoleSeen = await walkFeed();
  } finally {
    await pw.close();
  }
  const audit = await stdioClient([path.join(pkgRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(pkgRoot, 'src', 'audit-mcp', 'stdio.ts')], {
    AUDIT_ROOT: cfg.ex0Root,
  });
  try {
    const env = await audit.callTool({ name: 'check_env_leaks', arguments: { path: '.' } });
    const wcag = await audit.callTool({ name: 'audit_wcag_buttons', arguments: { path: 'src' } });
    const result = {
      feedUrl: cfg.feedUrl,
      states,
      console: consoleSeen,
      envLeaks: EnvLeaksOutput.parse(env.structuredContent),
      envLeaksIsError: env.isError === true,
      wcag: WcagOutput.parse(wcag.structuredContent),
      wcagIsError: wcag.isError === true,
    };
    const snapshotErrors = states.flatMap((s) => s.findings).filter((f) => f.severity === 'error').length;
    const consoleClean = consoleSeen.errors === 0 && consoleSeen.warnings === 0;
    return { ...result, passed: snapshotErrors === 0 && consoleClean && result.envLeaks.passed && result.wcag.passed };
  } finally {
    await audit.close();
  }
}
