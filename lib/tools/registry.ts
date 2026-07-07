/**
 * lib/tools/registry.ts
 *
 * Why this file exists:
 *   The tool registry is the central "phone book" of all available tools.
 *   It serves two purposes:
 *
 *   1. getToolDefinitions() — Returns the array of tool schemas that get
 *      sent to OpenAI's API so the model knows what tools exist.
 *
 *   2. executeTool() — When OpenAI decides to call a tool, we look it up
 *      by name in the registry and run its execute() function.
 *
 *   Adding a new tool to the system is as simple as:
 *     1. Create a file in lib/tools/ that exports an AgentTool
 *     2. Import it here and add it to the TOOLS array
 *     That's it — the agent can now use the new tool.
 */

import type { AgentTool, ToolExecutionResult } from './types';
import type { ChatCompletionTool } from 'openai/resources/chat/completions';

// ─── Import all tool implementations ───────────────────────────────────────────
import { calculatorTool } from './implementations/calculator';
import { getCurrentTimeTool } from './implementations/get-current-time';
import { webSearchTool } from './implementations/web-search';
import { createNoteTool, readNotesTool } from './implementations/notes';

// ─── Register all tools ────────────────────────────────────────────────────────
const TOOLS: AgentTool[] = [
  calculatorTool,
  getCurrentTimeTool,
  webSearchTool,
  createNoteTool,
  readNotesTool,
];

// Build a lookup map for O(1) tool access by name
const toolMap = new Map<string, AgentTool>();
for (const tool of TOOLS) {
  const name = (tool.definition as any).function.name;
  toolMap.set(name, tool);
}

/**
 * Returns all tool definitions in OpenAI's expected format.
 * This array is passed directly to `tools` in the chat completions call.
 */
export function getToolDefinitions(): ChatCompletionTool[] {
  return TOOLS.map((t) => t.definition);
}

/**
 * Execute a tool by name with the given arguments.
 * Handles errors, measures execution time, and returns a structured result.
 *
 * @param toolName - The name of the tool (as output by OpenAI)
 * @param args     - The parsed arguments object
 */
export async function executeTool(
  toolName: string,
  args: Record<string, unknown>
): Promise<ToolExecutionResult> {
  const tool = toolMap.get(toolName);
  const startTime = Date.now();

  if (!tool) {
    return {
      toolName,
      input: args,
      output: `Error: Unknown tool "${toolName}". Available tools: ${[...toolMap.keys()].join(', ')}`,
      status: 'FAILED',
      durationMs: Date.now() - startTime,
    };
  }

  try {
    const output = await tool.execute(args);
    return {
      toolName,
      input: args,
      output,
      status: 'SUCCESS',
      durationMs: Date.now() - startTime,
    };
  } catch (error) {
    return {
      toolName,
      input: args,
      output: `Error executing tool "${toolName}": ${error instanceof Error ? error.message : String(error)}`,
      status: 'FAILED',
      durationMs: Date.now() - startTime,
    };
  }
}
