import type { CallToolResult } from '@modelcontextprotocol/server';
import type { Browser } from 'playwright';
import type { Logger } from '../server/log.js';
import { ToolFailure, type Workspace } from '../server/workspace.js';

/** Everything a tool module needs; createServer builds one per server instance. */
export interface ToolContext {
  ws: Workspace;
  log: Logger;
  /** The only origin audit_wcag_route may open (loopback). */
  auditBaseUrl: string;
  browserChannel: 'msedge' | 'chrome' | 'chromium';
  /** Tests share one browser; by default every audit launches and closes its own. */
  browser?: Browser;
}

/** Recoverable error frame: the model can read it and correct its next call. */
export function toolError(message: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: message }] };
}

/**
 * Success: structuredContent plus the same JSON in a text block, because some
 * hosts (the AI SDK MCP adapter among them) pass only `content` to the model.
 */
export function ok(structured: Record<string, unknown>, summary: string): CallToolResult {
  return { content: [{ type: 'text', text: `${summary}\n${JSON.stringify(structured)}` }], structuredContent: structured };
}

export async function guard(log: Logger, tool: string, run: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ToolFailure) {
      log.warn(`${tool} failed`, { code: error.code, message: error.message });
      return toolError(`${error.code}: ${error.message}`);
    }
    log.error(`${tool} crashed`, error);
    return toolError(`INTERNAL: ${tool} could not complete; see the server log (stderr)`);
  }
}
