import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createAuditServer } from './createAuditServer.js';
import { silentLogger, type Logger } from './log.js';

/**
 * Secret-shaped strings are assembled at runtime so no literal key ever
 * lands in git (and GitHub push protection is never tripped by a fixture).
 */
export const PLANTED = {
  aws: ['AKIA', 'Q3EXAMPLEZ7K4PL2'].join(''),
  stripe: ['sk', '_live_', '4eC39HqLyjWDarjtT1zdp7dc'].join(''),
  google: ['AIza', 'SyD-planted-0123456789abcdefghijklm'].join(''),
  envSecret: ['s3cr3t', '-db-password-9f8e7d'].join(''),
};

export async function makeLeakyProject(options: { ignoreEnv: boolean }): Promise<{ root: string; dispose: () => Promise<void> }> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'lab6-ex3-leaky-'));
  await mkdir(path.join(root, 'src'), { recursive: true });
  await writeFile(path.join(root, '.gitignore'), options.ignoreEnv ? 'node_modules/\n.env\n.env.*\n!.env.example\n' : 'node_modules/\n');
  await writeFile(
    path.join(root, 'src', 'payments.ts'),
    [
      'export const region = "us-east-1";',
      `const STRIPE_SECRET_KEY = "${PLANTED.stripe}";`,
      `export const awsKeyId = "${PLANTED.aws}";`,
      'export const apiKey = process.env.API_KEY;',
      'export const token = "your-token-here-xxxx";',
      'export { STRIPE_SECRET_KEY };',
      '',
    ].join('\n'),
  );
  await writeFile(path.join(root, 'src', 'maps.ts'), `export const mapsKey = "${PLANTED.google}";\n`);
  await writeFile(path.join(root, '.env'), `DB_PASSWORD=${PLANTED.envSecret}\nVITE_CLIENT_SECRET=${PLANTED.envSecret}\nPORT=3000\n`);
  await writeFile(path.join(root, '.env.example'), 'DB_PASSWORD=\nVITE_CLIENT_SECRET=changeme\n');
  return { root, dispose: () => rm(root, { recursive: true, force: true }) };
}

export async function connectAudit(root: string, logger: Logger = silentLogger) {
  const server = createAuditServer({ root, logger });
  const [c, s] = InMemoryTransport.createLinkedPair();
  await server.connect(s);
  const client = new Client({ name: 'ex3-test', version: '1.0.0' });
  await client.connect(c);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}
