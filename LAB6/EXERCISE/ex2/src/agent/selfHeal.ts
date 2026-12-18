import type { LanguageModel, ToolSet } from 'ai';
import type { McpConnection } from './mcpConnections.js';
import { createQaAgent } from './qaAgent.js';
import { runWithApprovals, type ApprovalHandler, type QaRunResult } from './runWithApprovals.js';
import type { ScriptStep } from './scriptedModel.js';

export const LIKE_PATCH = {
  path: 'index.html',
  search: '<div class="like" onclick="like(1)">Like</div>',
  replace: '<button type="button" class="like" onclick="like(1)">Like</button>',
  reason: 'Clickable <div> has no role and no keyboard focus (Project rule 1, WCAG 2.1.1/4.1.2); use a native <button>.',
} as const;

export function qaPrompt(pageUrl: string): string {
  return [
    `Audit ${pageUrl} (source file index.html in the workspace).`,
    'Check the accessibility tree, the semantic markup, page performance (LCP), the network waterfall and console errors.',
    'Propose a repair patch for every UI/accessibility defect you can fix in index.html, then re-verify it.',
  ].join(' ');
}

/** Merge tool sets; a duplicate name across servers is a configuration error, not something to shadow silently. */
export function mergeTools(connections: McpConnection[]): ToolSet {
  const merged: ToolSet = {};
  for (const c of connections) {
    for (const [name, t] of Object.entries(c.tools)) {
      if (name in merged) throw new TypeError(`Tool "${name}" is exposed by more than one MCP server (${c.name})`);
      merged[name] = t;
    }
  }
  return merged;
}

/** chrome-devtools-mcp lists pages as "2: Title (http://...) [selected]"; take the selected one. */
export const pageIdFrom = (outputs: string[]): number => {
  for (let i = outputs.length - 1; i >= 0; i -= 1) {
    const m = /^(\d+): .*\[selected\]\s*$/m.exec(outputs[i] ?? '');
    if (m?.[1]) return Number(m[1]);
  }
  throw new TypeError('No selected DevTools page in the tool output; call new_page or list_pages first');
};

/** Deterministic plan used when no LLM key is configured (and in tests). Same tools a real model would call. */
export function scriptedQaPlan(pageUrl: string, withDevTools: boolean): ScriptStep[] {
  const steps: ScriptStep[] = [
    { calls: [{ toolName: 'browser_navigate', input: { url: pageUrl } }] },
    { calls: [{ toolName: 'browser_snapshot', input: {} }] },
    { calls: [{ toolName: 'lint_semantic_markup', input: { path: 'index.html' } }] },
    { calls: [{ toolName: 'apply_patch', input: { ...LIKE_PATCH } }] },
    { calls: [{ toolName: 'browser_navigate', input: { url: pageUrl } }] },
    { calls: [{ toolName: 'browser_snapshot', input: {} }] },
  ];
  if (withDevTools) {
    steps.push(
      { calls: [{ toolName: 'new_page', input: { url: pageUrl } }] },
      { calls: [{ toolName: 'performance_start_trace', input: (ctx) => ({ pageId: pageIdFrom(ctx.toolOutputs), reload: true, autoStop: true }) }] },
      { calls: [{ toolName: 'list_network_requests', input: (ctx) => ({ pageId: pageIdFrom(ctx.toolOutputs) }) }] },
      { calls: [{ toolName: 'list_console_messages', input: (ctx) => ({ pageId: pageIdFrom(ctx.toolOutputs) }) }] },
    );
  }
  steps.push({ text: 'QA run complete. See the evidence sections of the report.' });
  return steps;
}

export interface SelfHealReport extends QaRunResult {
  pageUrl: string;
  model: string;
}

export async function runSelfHealingQa(options: {
  model: LanguageModel;
  modelLabel: string;
  pageUrl: string;
  connections: McpConnection[];
  onApproval: ApprovalHandler;
}): Promise<SelfHealReport> {
  const agent = createQaAgent({ model: options.model, tools: mergeTools(options.connections) });
  const run = await runWithApprovals(agent, qaPrompt(options.pageUrl), options.onApproval);
  return { ...run, pageUrl: options.pageUrl, model: options.modelLabel };
}
