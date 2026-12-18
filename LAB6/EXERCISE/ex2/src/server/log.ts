/**
 * Diagnostics logger for the MCP server.
 *
 * stdio rule: stdout carries JSON-RPC frames only. Every log line, debug
 * message and diagnostic goes to stderr, so a stray console.log can never
 * corrupt a frame the host is parsing.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface Logger {
  debug(message: string, data?: unknown): void;
  info(message: string, data?: unknown): void;
  warn(message: string, data?: unknown): void;
  error(message: string, data?: unknown): void;
}

export function createStderrLogger(
  scope: string,
  write: (line: string) => void = (line) => {
    process.stderr.write(line);
  },
): Logger {
  const emit = (level: LogLevel, message: string, data?: unknown): void => {
    const record: Record<string, unknown> = { level, scope, message, time: new Date().toISOString() };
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
