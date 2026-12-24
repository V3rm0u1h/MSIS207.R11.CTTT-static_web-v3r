import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as z from 'zod/v4';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(here, '..');
export const DEFAULT_WORKSPACE = path.join(PROJECT_ROOT, 'fixtures', 'site');

/** Loopback-only base URL for audit_wcag_route: the agent can never be pointed at another host. */
export const LoopbackUrl = z
  .url({ protocol: /^https?$/ })
  .refine((u) => ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(u).hostname), { error: 'must be a loopback URL' });

const EnvSchema = z.object({
  MCP_WORKSPACE_ROOT: z.string().min(1).default(DEFAULT_WORKSPACE),
  MCP_AUDIT_BASE_URL: LoopbackUrl.default('http://127.0.0.1:5231'),
  MCP_HTTP_PORT: z.coerce.number().int().min(1).max(65535).default(4831),
  MCP_BROWSER_CHANNEL: z.enum(['msedge', 'chrome', 'chromium']).default('msedge'),
});

export type ServerEnv = z.infer<typeof EnvSchema>;

export function readEnv(env: NodeJS.ProcessEnv = process.env): ServerEnv {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) throw new TypeError(`Invalid MCP server environment: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}
