import { realpath } from 'node:fs/promises';
import path from 'node:path';

/** A recoverable tool failure: returned to the model as an isError result it can correct. */
export class ToolFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ToolFailure';
  }
}

export const toPosix = (p: string): string => p.split(path.sep).join('/');

/**
 * Sandbox for every file a tool touches. Paths are resolved against the root;
 * anything that climbs out, directly or through a symlink, is refused.
 */
export class Workspace {
  readonly root: string;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  /** Resolves a workspace-relative path; throws OUTSIDE_WORKSPACE when it escapes. */
  resolve(relative: string): string {
    if (path.isAbsolute(relative)) throw new ToolFailure('OUTSIDE_WORKSPACE', `Use a workspace-relative path, not "${relative}"`);
    const target = path.resolve(this.root, relative);
    if (!this.contains(target)) throw new ToolFailure('OUTSIDE_WORKSPACE', `Path "${relative}" is outside the workspace`);
    return target;
  }

  /** Like resolve, then also checks the real path (symlinks) of an existing file. */
  async resolveExisting(relative: string): Promise<string> {
    const target = this.resolve(relative);
    let real: string;
    try {
      real = await realpath(target);
    } catch {
      throw new ToolFailure('NOT_FOUND', `No such file in the workspace: ${relative}`);
    }
    if (!this.contains(real, await realpath(this.root))) throw new ToolFailure('OUTSIDE_WORKSPACE', `Path "${relative}" links outside the workspace`);
    return target;
  }

  display(absolute: string): string {
    return toPosix(path.relative(this.root, absolute)) || '.';
  }

  private contains(target: string, root = this.root): boolean {
    const rel = path.relative(root, target);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  }
}
