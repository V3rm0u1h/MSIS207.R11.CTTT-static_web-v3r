import { readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** A recoverable tool failure: reported to the host as `isError: true`, never thrown over the wire. */
export class ToolFailure extends Error {
  constructor(
    readonly code: 'NOT_FOUND' | 'OUTSIDE_WORKSPACE' | 'NOT_A_FILE' | 'TOO_LARGE' | 'PATCH_NO_MATCH' | 'PATCH_AMBIGUOUS',
    message: string,
  ) {
    super(message);
    this.name = 'ToolFailure';
  }
}

export const MAX_FILE_BYTES = 256 * 1024;

/**
 * Sandbox for every file the tools touch. Paths are resolved against the
 * root and rejected if they climb out of it (../, absolute paths, other drives).
 */
export class Workspace {
  readonly root: string;

  constructor(root: string) {
    if (typeof root !== 'string' || root.trim() === '') {
      throw new TypeError('Workspace root must be a non-empty string');
    }
    this.root = path.resolve(root);
  }

  resolve(relative: string): string {
    const target = path.resolve(this.root, relative);
    const rel = path.relative(this.root, target);
    if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new ToolFailure('OUTSIDE_WORKSPACE', `Path "${relative}" is outside the workspace root`);
    }
    return target;
  }

  /** Workspace-relative path with forward slashes, for stable output. */
  display(absolute: string): string {
    return path.relative(this.root, absolute).split(path.sep).join('/');
  }

  async read(relative: string): Promise<{ absolute: string; text: string }> {
    const absolute = this.resolve(relative);
    let info;
    try {
      info = await stat(absolute);
    } catch {
      throw new ToolFailure('NOT_FOUND', `File "${relative}" does not exist in the workspace`);
    }
    if (!info.isFile()) throw new ToolFailure('NOT_A_FILE', `"${relative}" is not a regular file`);
    if (info.size > MAX_FILE_BYTES) {
      throw new ToolFailure('TOO_LARGE', `"${relative}" is ${info.size} bytes; the limit is ${MAX_FILE_BYTES}`);
    }
    return { absolute, text: await readFile(absolute, 'utf8') };
  }

  async write(absolute: string, text: string): Promise<void> {
    await writeFile(absolute, text, 'utf8');
  }
}
