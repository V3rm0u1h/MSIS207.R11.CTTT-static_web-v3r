/**
 * npm run agent:qa -- [--approve | --deny] [--no-devtools] [--model scripted|gemini]
 *
 * Self-healing QA run: serves a copy of the target site on 127.0.0.1, starts
 * our MCP server over Streamable HTTP, connects Playwright MCP and Chrome
 * DevTools MCP, runs the bounded agent, asks a human before any patch and
 * writes reports/qa-report.md + reports/repair.patch. The committed fixture
 * is never modified: the agent works on a temp copy.
 */
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { google } from '@ai-sdk/google';
import type { LanguageModel } from 'ai';
import * as z from 'zod/v4';
import { DEFAULT_WORKSPACE } from '../config.js';
import { createHttpServer } from '../http/createHttpServer.js';
import { parseAllowedOrigins } from '../http/originGuard.js';
import { createStderrLogger } from '../server/log.js';
import { closeAll, connectChromeDevTools, connectPlaywright, connectWebDevToolsHttp, type McpConnection } from './mcpConnections.js';
import { lineDiff, renderReport } from './report.js';
import type { ApprovalHandler } from './runWithApprovals.js';
import { scriptedModel } from './scriptedModel.js';
import { runSelfHealingQa, scriptedQaPlan } from './selfHeal.js';
import { serveStatic } from './staticSite.js';

const reportsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'reports');
const log = createStderrLogger('qa-cli');

const { values } = parseArgs({
  options: {
    approve: { type: 'boolean', default: false },
    deny: { type: 'boolean', default: false },
    'no-devtools': { type: 'boolean', default: false },
    model: { type: 'string' },
    target: { type: 'string', default: DEFAULT_WORKSPACE },
  },
});

const Env = z.object({
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().min(1).optional(),
  GEMINI_MODEL: z.string().min(1).default('gemini-flash-latest'),
});
const env = Env.parse(process.env);
const modelKind = z.enum(['scripted', 'gemini']).parse(values.model ?? (env.GOOGLE_GENERATIVE_AI_API_KEY ? 'gemini' : 'scripted'));
if (modelKind === 'gemini' && !env.GOOGLE_GENERATIVE_AI_API_KEY) {
  throw new TypeError('--model gemini needs GOOGLE_GENERATIVE_AI_API_KEY in the environment');
}
if (values.approve && values.deny) throw new TypeError('Pass only one of --approve / --deny');

const approval: ApprovalHandler = async (req) => {
  if (values.approve || values.deny) {
    log.info(`auto-${values.approve ? 'approve' : 'deny'} ${req.toolName}`);
    return values.approve;
  }
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const answer = await rl.question(`\nAgent wants to run ${req.toolName}:\n${JSON.stringify(req.input, null, 2)}\nApprove? [y/N] `);
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
};

const workdir = await mkdtemp(path.join(os.tmpdir(), 'lab6-ex2-qa-'));
await cp(path.resolve(values.target), workdir, { recursive: true });
const before = await readFile(path.join(workdir, 'index.html'), 'utf8');
const site = await serveStatic(workdir);
const mcpHttp = createHttpServer({ workspaceRoot: workdir, allowedOrigins: parseAllowedOrigins(site.origin), logger: log, port: 0 });
const address = await mcpHttp.listen();
const connections: McpConnection[] = [];

try {
  connections.push(await connectWebDevToolsHttp(`http://127.0.0.1:${address.port}/mcp`));
  connections.push(await connectPlaywright({ headless: true }));
  if (!values['no-devtools']) connections.push(await connectChromeDevTools({ headless: true }));

  const pageUrl = `${site.origin}/index.html`;
  const model: LanguageModel =
    modelKind === 'gemini' ? google(env.GEMINI_MODEL) : scriptedModel(scriptedQaPlan(pageUrl, !values['no-devtools']));
  const report = await runSelfHealingQa({
    model,
    modelLabel: modelKind === 'gemini' ? `${env.GEMINI_MODEL} (@ai-sdk/google)` : 'scripted plan (MockLanguageModelV4, no API key)',
    pageUrl,
    connections,
    onApproval: approval,
  });

  const after = await readFile(path.join(workdir, 'index.html'), 'utf8');
  const diff = lineDiff('fixtures/site/index.html', before, after);
  await mkdir(reportsDir, { recursive: true });
  const markdown = renderReport(report, diff).replace(/127\.0\.0\.1:\d+/g, '127.0.0.1:<port>');
  await writeFile(path.join(reportsDir, 'qa-report.md'), markdown, 'utf8');
  if (diff) await writeFile(path.join(reportsDir, 'repair.patch'), `${diff}\n`, 'utf8');
  else await rm(path.join(reportsDir, 'repair.patch'), { force: true });
  log.info('report written', { report: 'reports/qa-report.md', patch: diff ? 'reports/repair.patch' : null, steps: report.totalSteps });
} finally {
  await closeAll(connections);
  await new Promise((r) => mcpHttp.server.close(() => r(undefined)));
  await site.close();
  await rm(workdir, { recursive: true, force: true });
}
