import type { Logger } from './types';

/** Server logs go to stderr (stdout stays free for tooling that pipes it). */
export const stderrLogger: Logger = {
  info: (message) => process.stderr.write(`[api] ${message}\n`),
  error: (message) => process.stderr.write(`[api] ERROR ${message}\n`),
};
