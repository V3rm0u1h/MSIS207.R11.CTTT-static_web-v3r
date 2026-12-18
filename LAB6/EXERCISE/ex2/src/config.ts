import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as z from 'zod/v4';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_WORKSPACE = path.resolve(here, '..', 'fixtures', 'site');

const EnvSchema = z.object({
  MCP_WORKSPACE_ROOT: z.string().min(1).default(DEFAULT_WORKSPACE),
  MCP_HTTP_PORT: z.coerce.number().int().min(1).max(65535).default(4820),
  MCP_ALLOWED_ORIGINS: z.string().default('http://127.0.0.1:4820,http://localhost:4820'),
});

export type ServerEnv = z.infer<typeof EnvSchema>;

export function readEnv(env: NodeJS.ProcessEnv = process.env): ServerEnv {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    throw new TypeError(`Invalid MCP server environment: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
