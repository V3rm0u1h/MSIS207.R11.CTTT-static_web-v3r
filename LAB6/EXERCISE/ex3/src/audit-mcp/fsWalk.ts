import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

export class AuditInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuditInputError';
  }
}

export const SKIP_DIRS: ReadonlySet<string> = new Set([
  'node_modules', '.git', 'dist', 'build', 'coverage', '.next', 'test-results', 'playwright-report', '.playwright-mcp',
]);

/** Resolve `relative` inside `root`; anything that climbs out is rejected. */
export function resolveInside(root: string, relative: string): string {
  const base = path.resolve(root);
  const target = path.resolve(base, relative);
  const rel = path.relative(base, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new AuditInputError(`Path "${relative}" is outside the audit root`);
  return target;
}

export const toPosix = (p: string) => p.split(path.sep).join('/');

/** Depth-first, sorted walk so findings come out in a stable source order. */
export async function walkFiles(start: string, accept: (file: string) => boolean, limit = 5000): Promise<string[]> {
  let info;
  try {
    info = await stat(start);
  } catch {
    throw new AuditInputError(`Path "${start}" does not exist`);
  }
  if (info.isFile()) return accept(start) ? [start] : [];
  const out: string[] = [];
  const visit = async (dir: string): Promise<void> => {
    const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (out.length >= limit) return;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) await visit(full);
      } else if (entry.isFile() && accept(full)) {
        out.push(full);
      }
    }
  };
  await visit(start);
  return out;
}
