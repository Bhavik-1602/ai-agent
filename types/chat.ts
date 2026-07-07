/**
 * types/chat.ts
 *
 * Central TypeScript type definitions for the entire chat system.
 * Keeping types in a dedicated file ensures consistency across
 * components, hooks, and API route handlers.
 */

export type MessageRole = 'user' | 'assistant' | 'system';

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: Date;
  tokenCount?: number;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
  messages?: ChatMessage[];
}

// The shape of a streaming delta from the OpenAI API
export interface StreamDelta {
  content?: string | null;
  role?: MessageRole;
}
