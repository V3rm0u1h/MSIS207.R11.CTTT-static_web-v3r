import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { DEFAULT_WORKSPACE } from '../config.js';
import { createQaServer, type ServerOptions } from '../server/createServer.js';
import { silentLogger } from '../server/log.js';

export const exec = promisify(execFile);

/** Copy of the fixture site in a temp dir, so mutating tools never touch committed fixtures. */
export async function tempWorkspace(source = DEFAULT_WORKSPACE): Promise<{ root: string; dispose: () => Promise<void> }> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'lab6-hw5-'));
  await cp(source, root, { recursive: true });
  return { root, dispose: () => rm(root, { recursive: true, force: true }) };
}

/**
 * Fake credentials assembled at runtime from fragments: the repository never
 * contains a string that matches a provider token pattern.
 */
export const FAKE = {
  aws: ['AK', 'IA', 'Q4ZT7EXAMPLE2KEY'].join(''),
  google: ['AI', 'za', 'SyD3mo', 'K3yF0rTe5tsOnly0123456789abcd'].join(''),
  github: ['gh', 'p_', 'R4nd0mT0kenF0rTestsOnly0123456789ABC'].join(''),
  hardcoded: ['s3cr3t', 'V4lue', 'F0rT3sts99'].join(''),
  bearer: ['eyTok', 'enValue', 'ForTests1234567'].join(''),
};

/** A workspace with one planted leak per rule, as a git repository with one tracked .env. */
export async function plantedWorkspace(): Promise<{ root: string; dispose: () => Promise<void> }> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'lab6-hw5-leaky-'));
  const put = async (rel: string, text: string) => {
    await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
    await writeFile(path.join(root, rel), text);
  };
  await put('.gitignore', 'node_modules\n.env.local\n');
  await put('src/config.ts', `// legacy key kept "for reference": ${FAKE.aws}\nexport const firebase = { apiKey: "${FAKE.google}" };\n`);
  await put('src/client.ts', [
    `const apiSecret = "${FAKE.hardcoded}";`,
    `const apiKey = process.env.API_KEY;`,
    `const token = "changeme-placeholder";`,
    `export const headers = { Authorization: "Bearer ${FAKE.bearer}" };`,
    `export const leaked = import.meta.env.VITE_STRIPE_SECRET_KEY;`,
    `export const fine = import.meta.env.VITE_FIREBASE_PROJECT_ID;`,
    `console.log("debug", apiSecret);`,
    `export { apiKey, token };`,
  ].join('\n'));
  await put('scripts/deploy.sh', `export GH_TOKEN=${FAKE.github}\n`);
  await put('config/app.json', `{\n  "name": "demo",\n  "oauth": {\n    "clientSecret": "${FAKE.hardcoded}",\n    "clientId": "public-client-id"\n  }\n}\n`);
  await put('config/db.yml', `database:\n  password: changeme\n  token_ttl: 3600\n  api_key: \${DB_API_KEY}\n`);
  await put('.env', `API_SECRET=${FAKE.hardcoded}\n`);
  await put('.env.local', `DB_PASSWORD=${FAKE.hardcoded}\n`);
  await put('.env.production', `VITE_PAYMENT_SECRET=${FAKE.hardcoded}\n`);
  await put('.env.example', 'API_SECRET=\n');
  await exec('git', ['init', '-q', root]);
  await exec('git', ['-C', root, 'add', '.env.production']);
  return { root, dispose: () => rm(root, { recursive: true, force: true }) };
}

export async function connectInMemory(options: Partial<ServerOptions> & { workspaceRoot: string }) {
  const server = createQaServer({ auditBaseUrl: 'http://127.0.0.1:9', logger: silentLogger, ...options });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: 'hw5-test', version: '1.0.0' });
  await client.connect(clientSide);
  return { client, close: async () => { await client.close(); await server.close(); } };
}
