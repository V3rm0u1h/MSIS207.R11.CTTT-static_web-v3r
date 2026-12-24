// Test helpers (not shipped): temp workspaces and planted fake secrets.
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

export const PROJECT_ROOT = path.resolve(import.meta.dirname, '..', '..');
export const FIXTURE = path.join(PROJECT_ROOT, 'fixtures', 'audit-target');

/** Fake credentials assembled at runtime, so the repository never contains a token-shaped string. */
export const FAKE = {
  aws: ['AK', 'IA', 'Q4ZT7EXAMPLE2KEY'].join(''),
  github: ['gh', 'p_', 'R4nd0mT0kenF0rTestsOnly0123456789ABC'].join(''),
  anthropic: ['sk-', 'ant-', 'api03-F4keF0rTestsOnly0123456789'].join(''),
  heroku: ['man-dan-legacy', '.heroku', 'app.com'].join(''),
};

export async function tempWorkspace(withFixture = true): Promise<{ root: string; dispose: () => Promise<void> }> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'lab6-hw3-ws-'));
  if (withFixture) await cp(FIXTURE, root, { recursive: true });
  return { root, dispose: () => rm(root, { recursive: true, force: true }) };
}

export async function put(root: string, rel: string, text: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
  await writeFile(path.join(root, rel), text, 'utf8');
}

/** Plants one leak per rule under src/ and a browser-exposed secret in .env.production. */
export async function plantLeaks(root: string): Promise<void> {
  await put(root, 'src/legacy.ts', `export const s3 = "${FAKE.aws}";\nexport const api = "https://${FAKE.heroku}/api";\n`);
  await put(root, 'src/deploy.sh', `export GH_TOKEN=${FAKE.github}\n`);
  await put(root, 'src/agent.ts', `const key = "${FAKE.anthropic}";\nexport default key;\n`);
  await put(root, '.env.production', `VITE_R2_SECRET_ACCESS_KEY=abc123\nVITE_FIREBASE_PROJECT_ID=demo\n`);
  await put(root, 'node_modules/pkg/index.js', `const k = "${FAKE.aws}";\n`);
}

/** Serves a directory over http://127.0.0.1:<ephemeral>. */
export async function serveStatic(dir: string): Promise<{ url: string; close: () => Promise<void> }> {
  const server: Server = createServer((req, res) => {
    const rel = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/').replace(/^\/+/, '') || 'index.html';
    readFile(path.join(dir, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''))).then(
      (body) => res.writeHead(200, { 'content-type': rel.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }).end(body),
      () => res.writeHead(404).end('not found'),
    );
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(() => r())) };
}

export const BROWSER_CHANNEL = process.env['E2E_BROWSER'] ?? 'msedge';
