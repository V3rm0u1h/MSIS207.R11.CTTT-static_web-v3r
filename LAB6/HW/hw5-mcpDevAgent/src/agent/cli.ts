/**
 * QA agent CLI (real model). Example:
 *   npm run agent:qa -- --route / --route /clean.html
 * Needs ANTHROPIC_API_KEY (read by @ai-sdk/anthropic) and the app served on
 * MCP_AUDIT_BASE_URL (default http://127.0.0.1:5231). Every
 * propose_a11y_patch call is shown in full and needs a typed "y".
 */
import { parseArgs } from 'node:util';
import { anthropic } from '@ai-sdk/anthropic';
import { LoadAPIKeyError } from '@ai-sdk/provider';
import { readEnv } from '../config.js';
import { createStderrLogger } from '../server/log.js';
import { terminalApproval } from './approvalPrompt.js';
import { connectQaServer } from './mcpConnection.js';
import { createQaAgent } from './qaAgent.js';
import { runWithApprovals } from './runWithApprovals.js';

export const DEFAULT_MODEL = 'claude-opus-5-6';

const log = createStderrLogger('qa-agent');
const { values } = parseArgs({ options: { route: { type: 'string', multiple: true, default: ['/'] }, model: { type: 'string' } } });
const env = readEnv();
const modelId = values.model ?? process.env.QA_MODEL ?? DEFAULT_MODEL;

const mcp = await connectQaServer({ workspaceRoot: env.MCP_WORKSPACE_ROOT, auditBaseUrl: env.MCP_AUDIT_BASE_URL, browserChannel: env.MCP_BROWSER_CHANNEL });
try {
  const agent = createQaAgent({ model: anthropic(modelId), tools: mcp.tools });
  const urls = values.route.map((r) => new URL(r, env.MCP_AUDIT_BASE_URL).toString());
  const prompt = `Audit these pages: ${urls.join(', ')}. Then scan the workspace for exposed secrets, and propose patches for accessibility defects you can locate in source files.`;
  log.info('qa run started', { model: modelId, routes: values.route, workspace: env.MCP_WORKSPACE_ROOT });
  const run = await runWithApprovals(agent, prompt, terminalApproval());
  log.info('qa run finished', { steps: run.totalSteps, rounds: run.rounds, approvals: run.approvals.map((a) => ({ tool: a.toolName, approved: a.approved })) });
  process.stdout.write(`${run.text}\n`);
} catch (error) {
  if (!LoadAPIKeyError.isInstance(error)) throw error;
  log.error('no model credentials: set ANTHROPIC_API_KEY to run the QA agent with a real model (tests use a scripted model and need none)');
  process.exitCode = 1;
} finally {
  await mcp.close();
}
