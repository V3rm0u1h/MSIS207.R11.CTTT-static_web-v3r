// Copied from LAB6/HW/hw2-webdevMcpAgent/src/agent (unchanged there).
import type { LanguageModelV4GenerateResult } from '@ai-sdk/provider';
import { MockLanguageModelV4 } from 'ai/test';

/**
 * Deterministic stand-in for an LLM, so agent governance is tested without an
 * API key. Each script entry is one model step: tool calls or a final answer.
 * Inputs may be computed from the tool results the "model" has seen so far.
 */
export interface ScriptContext {
  /** Text of every tool result in the prompt, oldest first. */
  toolOutputs: string[];
}

type Input = Record<string, unknown> | ((ctx: ScriptContext) => Record<string, unknown>);
export type ScriptStep = { calls: Array<{ toolName: string; input: Input }> } | { text: string | ((ctx: ScriptContext) => string) };

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

function partText(output: unknown): string {
  const o = output as { type?: string; value?: unknown } | null;
  if (o?.type === 'content' && Array.isArray(o.value)) return (o.value as Array<{ text?: string; type: string }>).map((v) => v.text ?? `[${v.type}]`).join('\n');
  if (typeof o?.value === 'string') return o.value;
  return JSON.stringify(o?.value ?? output);
}

function toolOutputs(prompt: unknown): string[] {
  if (!Array.isArray(prompt)) return [];
  const out: string[] = [];
  for (const message of prompt as Array<{ role: string; content: unknown }>) {
    if (message.role !== 'tool' || !Array.isArray(message.content)) continue;
    for (const part of message.content as Array<{ type: string; output?: unknown }>) if (part.type === 'tool-result') out.push(partText(part.output));
  }
  return out;
}

export function scriptedModel(script: readonly ScriptStep[], { repeatLast = false }: { repeatLast?: boolean } = {}) {
  let index = 0;
  return new MockLanguageModelV4({
    provider: 'scripted',
    modelId: 'qa-script',
    // eslint-disable-next-line @typescript-eslint/require-await -- the provider interface is async; the script is not
    doGenerate: async (call): Promise<LanguageModelV4GenerateResult> => {
      const n = index;
      index += 1;
      const step = n < script.length ? script[n] : repeatLast ? script[script.length - 1] : undefined;
      if (step === undefined) return { content: [{ type: 'text', text: 'Script finished.' }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] };
      const ctx: ScriptContext = { toolOutputs: toolOutputs(call.prompt) };
      if ('text' in step) {
        return { content: [{ type: 'text', text: typeof step.text === 'function' ? step.text(ctx) : step.text }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] };
      }
      return {
        content: step.calls.map((c, i) => ({
          type: 'tool-call' as const,
          toolCallId: `call-${n}-${i}`,
          toolName: c.toolName,
          input: JSON.stringify(typeof c.input === 'function' ? c.input(ctx) : c.input),
        })),
        finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
        usage,
        warnings: [],
      };
    },
  });
}
