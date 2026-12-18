import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateChangeSet } from './regressionGate.js';

/** Usage: BASE_REF=origin/main npm run check:regression (CI passes the PR base). */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = process.env.BASE_REF ?? 'origin/main';
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

const mergeBase = git('merge-base', base, 'HEAD');
const files = git('diff', '--name-only', '--relative', mergeBase, 'HEAD', '--', '.').split('\n').filter(Boolean);
const subjects = git('log', '--format=%s', `${mergeBase}..HEAD`, '--', '.').split('\n').filter(Boolean);
const result = evaluateChangeSet(files, subjects);

process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
if (!result.ok) process.exit(1);
