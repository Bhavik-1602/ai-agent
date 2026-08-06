/**
 * lib/ai/manager.ts
 *
 * Why this file exists:
 *   AI Provider Manager.
 *   Resolves the active AI Provider and Active Model dynamically based on
 *   configuration (environment variables) without changing any code.
 */

import { AIProvider } from './provider';
import { GeminiProvider } from './providers/gemini';
import { OllamaProvider } from './providers/ollama';

class AIProviderManager {
  private providers = new Map<string, AIProvider>();

  constructor() {
    // Register available providers
    this.registerProvider(new GeminiProvider());
    this.registerProvider(new OllamaProvider());
  }

  registerProvider(provider: AIProvider) {
    this.providers.set(provider.id, provider);
  }

  /**
   * Retrieves a specific registered AI provider by ID
   */
  getProvider(providerId: string): AIProvider {
    const provider = this.providers.get(providerId);
    if (!provider) {
      throw new Error(`[AIProviderManager] Provider "${providerId}" not registered.`);
    }
    return provider;
  }

  /**
   * Retrieves the active AI provider based on process.env.AI_PROVIDER
   */
  getActiveProvider(): AIProvider {
    const providerId = process.env.AI_PROVIDER || 'gemini';
    return this.getProvider(providerId);
  }

  /**
   * Retrieves the active model identifier based on config
   */
  getActiveModel(): string {
    const providerId = process.env.AI_PROVIDER || 'gemini';
    if (providerId === 'ollama') {
      return process.env.OLLAMA_MODEL || 'qwen2.5:3b';
    }
    return process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  }

  /**
   * Returns list of supported models per provider (used for settings UI)
   */
  getAvailableModels(providerId: string): string[] {
    if (providerId === 'ollama') {
      return ['qwen2.5:0.5b', 'qwen2.5:3b', 'llama3:8b', 'gemma2:2b', 'qwen3:1b'];
    }
    return ['gemini-2.0-flash', 'gemini-2.5-pro'];
  }
}

// Export singleton instance
export const aiManager = new AIProviderManager();
export { AIProvider };
