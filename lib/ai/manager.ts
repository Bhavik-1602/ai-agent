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
    const provider = this.providers.get(providerId.toLowerCase());
    if (!provider) {
      console.warn(`[AIProviderManager] Provider "${providerId}" not found. Falling back to Google Gemini.`);
      return this.providers.get('gemini')!;
    }
    return provider;
  }

  /**
   * Retrieves the active AI provider based on process.env.AI_PROVIDER
   */
  getActiveProvider(): AIProvider {
    const providerId = (process.env.AI_PROVIDER || 'gemini').toLowerCase();
    const provider = this.providers.get(providerId);
    
    if (!provider) {
      // Graceful fallback to Gemini
      console.warn(`[AIProviderManager] Provider "${providerId}" not found. Falling back to Google Gemini.`);
      return this.providers.get('gemini')!;
    }
    
    return provider;
  }

  /**
   * Retrieves the active model identifier based on config
   */
  getActiveModel(): string {
    const providerId = (process.env.AI_PROVIDER || 'gemini').toLowerCase();
    
    if (providerId === 'ollama') {
      return process.env.OLLAMA_MODEL || 'qwen3:4b';
    }
    
    // Default Gemini model
    return process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  }

  /**
   * Returns list of supported models per provider (used for settings UI)
   */
  getAvailableModels(providerId: string): string[] {
    const id = providerId.toLowerCase();
    if (id === 'ollama') {
      return ['qwen3:1b', 'qwen3:4b', 'qwen3:8b', 'gemma3:4b', 'llama3', 'mistral'];
    }
    if (id === 'gemini') {
      return ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'];
    }
    return [];
  }
}

// Export singleton instance
export const aiManager = new AIProviderManager();
export { AIProvider };
