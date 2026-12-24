/**
 * stdio rule: stdout carries JSON-RPC frames and nothing else. Every log line
 * goes to stderr as one JSON object, so a diagnostic can never corrupt a frame.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface Logger {
  debug(message: string, data?: unknown): void;
  info(message: string, data?: unknown): void;
  warn(message: string, data?: unknown): void;
  error(message: string, data?: unknown): void;
}

export function createStderrLogger(scope: string, write: (line: string) => void = (line) => void process.stderr.write(line)): Logger {
  const emit = (level: LogLevel, message: string, data?: unknown): void => {
    const record: Record<string, unknown> = { time: new Date().toISOString(), level, scope, message };
    if (data !== undefined) record.data = data instanceof Error ? data.message : data;
    write(`${JSON.stringify(record)}\n`);
  };
  return {
    debug: (m, d) => emit('debug', m, d),
    info: (m, d) => emit('info', m, d),
    warn: (m, d) => emit('warn', m, d),
    error: (m, d) => emit('error', m, d),
  };
}

export const silentLogger: Logger = { debug() {}, info() {}, warn() {}, error() {} };
