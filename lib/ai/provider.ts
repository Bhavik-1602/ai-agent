/**
 * lib/ai/provider.ts
 *
 * Why this file exists:
 *   Abstract base class defining the standard interface for all AI Providers.
 *   Every provider (Gemini, Ollama, OpenAI) must extend this class.
 */

import { UnifiedMessage, ProviderConfig, StreamChunk } from './types';

export abstract class AIProvider {
  /** Unique identifier for the provider (e.g. 'gemini', 'ollama') */
  abstract readonly id: string;

  /** Human-readable name of the provider (e.g. 'Google Gemini', 'Ollama Local') */
  abstract readonly name: string;

  /**
   * Stream completion chunks from the provider model.
   *
   * @param messages - Complete conversation history in unified format
   * @param config   - Configuration options (model, temperature, tools)
   */
  abstract generateContentStream(
    messages: UnifiedMessage[],
    config: ProviderConfig
  ): Promise<AsyncIterable<StreamChunk>>;
}
