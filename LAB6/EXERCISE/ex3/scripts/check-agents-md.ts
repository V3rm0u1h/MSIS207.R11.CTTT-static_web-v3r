import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAgentsFiles, findAgentsFiles } from './agentsMd.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as { scripts?: Record<string, string> };
const files = await findAgentsFiles(root);
const problems = checkAgentsFiles(files, new Set(Object.keys(pkg.scripts ?? {})));

for (const f of files) process.stdout.write(`checked ${f.path}\n`);
if (problems.length > 0) {
  for (const p of problems) process.stderr.write(`AGENTS.md contract: ${p.file}: ${p.message}\n`);
  process.exit(1);
}
process.stdout.write('AGENTS.md contract OK\n');
