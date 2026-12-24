import { realpathSync } from 'node:fs';
import path from 'node:path';

/** A recoverable tool failure: becomes an `isError: true` result the model can read and correct. */
export class ToolFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ToolFailure';
  }
}

/** Every path a tool touches is resolved inside this root (symlinks followed), or refused. */
export class Workspace {
  readonly root: string;
  constructor(root: string) {
    this.root = realpathSync(path.resolve(root));
  }

  resolve(relative: string): string {
    if (path.isAbsolute(relative)) throw new ToolFailure('OUTSIDE_WORKSPACE', 'Use a path relative to the workspace root');
    const full = path.resolve(this.root, relative);
    const inside = (p: string) => p === this.root || p.startsWith(this.root + path.sep);
    if (!inside(full)) throw new ToolFailure('OUTSIDE_WORKSPACE', `${relative} is outside the workspace`);
    let real: string;
    try {
      real = realpathSync(full);
    } catch {
      throw new ToolFailure('NOT_FOUND', `${relative} does not exist in the workspace`);
    }
    // Re-checked after resolving symlinks: a link inside may point outside.
    if (!inside(real)) throw new ToolFailure('OUTSIDE_WORKSPACE', `${relative} is outside the workspace`);
    return real;
  }

  display(full: string): string {
    return path.relative(this.root, full).split(path.sep).join('/') || '.';
  }
}
