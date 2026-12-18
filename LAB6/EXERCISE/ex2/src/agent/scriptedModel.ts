import type { LanguageModelV4GenerateResult } from '@ai-sdk/provider';
import { MockLanguageModelV4 } from 'ai/test';

/**
 * Deterministic stand-in for an LLM (no API key in CI). Each entry is one
 * model step: either tool calls or a final text answer. `input` may be a
 * function of the previous tool results so a script can react to what the
 * tools returned (e.g. use the ref from a real Playwright snapshot).
 */
export type ScriptStep =
  | { calls: Array<{ toolName: string; input: Record<string, unknown> | ((ctx: ScriptContext) => Record<string, unknown>) }> }
  | { text: string | ((ctx: ScriptContext) => string) };

export interface ScriptContext {
  /** Text of every tool result the model has seen so far, newest last. */
  toolOutputs: string[];
}

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

function collectToolOutputs(prompt: unknown): string[] {
  const out: string[] = [];
  if (!Array.isArray(prompt)) return out;
  for (const message of prompt as Array<{ role: string; content: unknown }>) {
    if (message.role !== 'tool' || !Array.isArray(message.content)) continue;
    for (const part of message.content as Array<{ type: string; output?: unknown }>) {
      if (part.type === 'tool-result') out.push(modelOutputText(part.output));
    }
  }
  return out;
}

/** Tool output as the model sees it ({ type: 'content' | 'text' | 'json' | ... }) -> plain text. */
function modelOutputText(output: unknown): string {
  const o = output as { type?: string; value?: unknown };
  if (o?.type === 'content' && Array.isArray(o.value)) {
    return (o.value as Array<{ type: string; text?: string }>).map((v) => v.text ?? `[${v.type}]`).join('\n');
  }
  if (typeof o?.value === 'string') return o.value;
  return JSON.stringify(o?.value ?? output);
}

export function scriptedModel(script: ScriptStep[], options: { repeatLast?: boolean } = {}) {
  let index = 0;
  const model = new MockLanguageModelV4({
    provider: 'scripted',
    modelId: 'qa-script',
    doGenerate: async (call): Promise<LanguageModelV4GenerateResult> => {
      const step = script[Math.min(index, script.length - 1)];
      if (step === undefined || (index >= script.length && !options.repeatLast)) {
        index += 1;
        return { content: [{ type: 'text', text: 'Script finished.' }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] };
      }
      const ctx: ScriptContext = { toolOutputs: collectToolOutputs(call.prompt) };
      const n = index;
      index += 1;
      if ('text' in step) {
        const text = typeof step.text === 'function' ? step.text(ctx) : step.text;
        return { content: [{ type: 'text', text }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] };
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
  return model;
}
