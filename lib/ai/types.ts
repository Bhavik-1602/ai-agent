/**
 * lib/ai/types.ts
 *
 * Why this file exists:
 *   Defines unified, provider-agnostic TypeScript types for chat messages,
 *   generation configurations, and stream output chunks.
 */

export interface UnifiedFunctionCall {
  name: string;
  args: Record<string, any>;
}

export interface UnifiedFunctionResponse {
  name: string;
  response: Record<string, any>;
}

export interface UnifiedMessage {
  role: 'user' | 'assistant' | 'system';
  content?: string;
  functionCalls?: UnifiedFunctionCall[];
  functionResponses?: UnifiedFunctionResponse[];
}

export interface ProviderConfig {
  model: string;
  temperature?: number;
  maxTokens?: number;
  systemInstruction?: string;
  tools?: any[];
}

export interface StreamChunk {
  content?: string;
  functionCalls?: UnifiedFunctionCall[];
  promptTokens?: number;
  completionTokens?: number;
}
