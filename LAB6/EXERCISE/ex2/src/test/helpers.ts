import { cp, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { DEFAULT_WORKSPACE } from '../config.js';
import { createWebDevServer } from '../server/createServer.js';
import type { Logger } from '../server/log.js';

export const silentLogger: Logger = { debug() {}, info() {}, warn() {}, error() {} };

/** Copy the fixture site to a temp dir so apply_patch never edits the committed fixture. */
export async function tempWorkspace(): Promise<{ root: string; dispose: () => Promise<void> }> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'lab6-ex2-'));
  await cp(DEFAULT_WORKSPACE, root, { recursive: true });
  return { root, dispose: () => rm(root, { recursive: true, force: true }) };
}

export async function connectInMemory(workspaceRoot: string, logger: Logger = silentLogger) {
  const server = createWebDevServer({ workspaceRoot, logger });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: 'ex2-test', version: '1.0.0' });
  await client.connect(clientSide);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}
