/** stderr-only logger: stdout of the stdio server carries JSON-RPC frames and nothing else. */
export interface Logger {
  info(message: string, data?: unknown): void;
  warn(message: string, data?: unknown): void;
  error(message: string, data?: unknown): void;
}

export function createStderrLogger(scope: string, write: (line: string) => void = (l) => process.stderr.write(l)): Logger {
  const emit = (level: string, message: string, data?: unknown) => {
    write(`${JSON.stringify({ level, scope, message, time: new Date().toISOString(), ...(data === undefined ? {} : { data: data instanceof Error ? data.message : data }) })}\n`);
  };
  return { info: (m, d) => { emit('info', m, d); }, warn: (m, d) => { emit('warn', m, d); }, error: (m, d) => { emit('error', m, d); } };
}

export const silentLogger: Logger = { info() {}, warn() {}, error() {} };
