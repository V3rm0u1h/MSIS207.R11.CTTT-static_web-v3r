/**
 * QA agent CLI with a real model:
 *   npm run agent:qa -- --route /
 * Needs ANTHROPIC_API_KEY (read by @ai-sdk/anthropic) and the app on
 * MCP_AUDIT_BASE_URL (default http://127.0.0.1:5241). Every applyPatch call
 * shows the full diff and needs a typed "y"; anything else denies it.
 */
import { parseArgs } from 'node:util';
import { anthropic } from '@ai-sdk/anthropic';
import { LoadAPIKeyError } from '@ai-sdk/provider';
import { readServerEnv } from '../mcp-audit-server/src/server';
import { terminalApproval } from './approvalPrompt';
import { loadMcpTools } from './mcpTools';
import { createQaAgent } from './qaAgent';
import { runWithApprovals } from './runWithApprovals';

/** The slide's 'anthropic/claude-3-5-sonnet-20241022' is a retired gateway id; the current Claude Opus is used. */
export const DEFAULT_MODEL = 'claude-opus-5-6';

const { values } = parseArgs({ options: { route: { type: 'string', multiple: true, default: ['/'] }, model: { type: 'string' } } });
const env = readServerEnv();
const modelId = values.model ?? process.env['QA_MODEL'] ?? DEFAULT_MODEL;
const tools = await loadMcpTools({ workspaceRoot: env.workspaceRoot, auditBaseUrl: env.auditBaseUrl, ...(env.browserChannel ? { browserChannel: env.browserChannel } : {}) });
try {
  const agent = createQaAgent(anthropic(modelId), tools);
  const prompt = `Audit these routes of the app at ${env.auditBaseUrl}: ${values.route.join(', ')}. Then scan the project for leaked secrets, and propose patches for defects you can locate.`;
  console.error(`[qa-agent] model ${modelId}, routes ${values.route.join(', ')}`);
  const run = await runWithApprovals(agent, prompt, terminalApproval());
  console.error(`[qa-agent] ${run.totalSteps} steps, ${run.approvals.length} approval(s): ${run.approvals.map((a) => `${a.toolName}=${a.approved ? 'approved' : 'denied'}`).join(', ') || 'none'}`);
  process.stdout.write(`${run.text}\n`);
} catch (error) {
  if (!LoadAPIKeyError.isInstance(error)) throw error;
  console.error('[qa-agent] no model credentials: set ANTHROPIC_API_KEY to run with a real model (tests use a scripted model and need none)');
  process.exitCode = 1;
} finally {
  await tools.close();
}
