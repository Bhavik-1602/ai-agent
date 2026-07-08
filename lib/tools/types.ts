/**
 * lib/tools/types.ts
 *
 * Why this file exists:
 *   OpenAI's Function Calling (Tool Calling) feature lets the AI model
 *   decide when it needs to call an external function to fulfill a request.
 *   Instead of generating a text answer, the model outputs a structured
 *   JSON object specifying WHICH function to call and WITH WHAT arguments.
 *
 *   This file defines the TypeScript interfaces for our tool system:
 *   - ToolDefinition: how a tool is described to OpenAI
 *   - ToolFunction: the actual executable function
 *   - ToolResult: what a tool returns after execution
 *
 * How OpenAI Tool Calling works (the "agent loop"):
 *
 *   1. You send messages + tool definitions to OpenAI
 *   2. The model MAY respond with a normal text message (done!)
 *      OR it may respond with a "tool_call" — e.g.:
 *        { name: "calculate", arguments: '{"expression":"2+2"}' }
 *   3. You execute the function locally and get a result
 *   4. You send the result back to OpenAI as a "tool" role message
 *   5. The model sees the result and generates the final answer
 *   6. Steps 2-5 may repeat if the model needs multiple tools!
 *
 * This loop is what makes an "agent" — it can REASON about what tool
 * to call, OBSERVE the result, and DECIDE what to do next.
 */


/**
 * A tool definition that registers with our tool system.
 * Each tool has:
 *   - metadata (name, description, JSON schema for parameters)
 *   - execute() function that runs the actual tool logic
 */
/**
 * A tool definition that registers with our tool system.
 */
export interface AgentTool {
  /** The tool definition (specifying name, description, parameters schema) */
  definition: {
    type: 'function';
    function: {
      name: string;
      description: string;
      parameters: {
        type: string;
        properties: Record<string, any>;
        required?: string[];
      };
    };
  };

  /**
   * Execute the tool with the parsed arguments.
   * @param args - The arguments object parsed from Gemini's output.
   * @returns The tool result as a string.
   */
  execute: (args: Record<string, any>) => Promise<string>;
}

/**
 * The result of a single tool execution, used for logging and display.
 */
export interface ToolExecutionResult {
  toolName: string;
  input: Record<string, unknown>;
  output: string;
  status: 'SUCCESS' | 'FAILED';
  durationMs: number;
}
