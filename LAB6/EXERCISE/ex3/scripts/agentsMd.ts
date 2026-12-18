import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

/**
 * AGENTS.md contract checker (AAIF standard, Exercise 3.1).
 *
 * Root AGENTS.md must cover the five sections agents rely on. Nested
 * AGENTS.md files only need to state what they override; the closest file
 * to an edited path wins. Every `npm run <script>` a file mentions must
 * exist in the nearest package.json, so the instructions cannot rot.
 */
export const REQUIRED_ROOT_SECTIONS = [
  'Setup',
  'Commands',
  'Code style',
  'Boundaries',
  'Pull requests',
] as const;

export interface AgentsFile {
  /** Path relative to the project root, forward slashes. */
  path: string;
  text: string;
}

export interface AgentsProblem {
  file: string;
  message: string;
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'test-results', 'playwright-report']);

export async function findAgentsFiles(root: string, dir = root): Promise<AgentsFile[]> {
  const out: AgentsFile[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) out.push(...(await findAgentsFiles(root, path.join(dir, entry.name))));
    } else if (entry.name === 'AGENTS.md') {
      const full = path.join(dir, entry.name);
      out.push({ path: path.relative(root, full).split(path.sep).join('/'), text: await readFile(full, 'utf8') });
    }
  }
  return out.sort((a, b) => a.path.split('/').length - b.path.split('/').length || a.path.localeCompare(b.path));
}

export function headings(markdown: string): string[] {
  return [...markdown.matchAll(/^#{1,3}\s+(.+?)\s*$/gm)].map((m) => (m[1] ?? '').trim());
}

export function referencedScripts(markdown: string): string[] {
  return [...new Set([...markdown.matchAll(/npm run ([a-z0-9:_-]+)/gi)].map((m) => m[1] ?? ''))].sort();
}

export function checkAgentsFiles(files: AgentsFile[], scripts: ReadonlySet<string>): AgentsProblem[] {
  const problems: AgentsProblem[] = [];
  const root = files.find((f) => f.path === 'AGENTS.md');
  if (!root) return [{ file: 'AGENTS.md', message: 'missing root AGENTS.md' }];

  const rootHeadings = headings(root.text).map((h) => h.toLowerCase());
  for (const section of REQUIRED_ROOT_SECTIONS) {
    if (!rootHeadings.some((h) => h.startsWith(section.toLowerCase()))) {
      problems.push({ file: root.path, message: `missing required section "${section}"` });
    }
  }
  for (const file of files) {
    for (const script of referencedScripts(file.text)) {
      if (!scripts.has(script)) problems.push({ file: file.path, message: `references "npm run ${script}" but package.json has no such script` });
    }
    if (file !== root && !/^#\s+/m.test(file.text)) {
      problems.push({ file: file.path, message: 'nested AGENTS.md needs a title stating its scope' });
    }
  }
  return problems;
}

/** Closest AGENTS.md wins: list the files that govern `target`, nearest first. */
export function governingAgentsFiles(files: AgentsFile[], target: string): string[] {
  const parts = target.split('/');
  const chain: string[] = [];
  for (let i = parts.length - 1; i >= 0; i -= 1) {
    const candidate = [...parts.slice(0, i), 'AGENTS.md'].join('/');
    if (files.some((f) => f.path === candidate)) chain.push(candidate);
  }
  return chain;
}
