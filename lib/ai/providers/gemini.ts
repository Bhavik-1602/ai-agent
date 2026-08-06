/**
 * lib/ai/providers/gemini.ts
 *
 * Why this file exists:
 *   Google Gemini API provider implementation.
 *   Maps unified message formats to Gemini's expected SDK structures
 *   and streams chunks back.
 */

import { AIProvider } from '../provider';
import { UnifiedMessage, ProviderConfig, StreamChunk } from '../types';
import { getGeminiClient } from '@/lib/gemini/client';

export class GeminiProvider extends AIProvider {
  readonly id = 'gemini';
  readonly name = 'Google Gemini';

  async generateContentStream(
    messages: UnifiedMessage[],
    config: ProviderConfig
  ): Promise<AsyncIterable<StreamChunk>> {
    // 1. Map history to Gemini's expected multi-turn format
    const geminiContents = messages.map((m) => {
      const parts: any[] = [];

      if (m.content) {
        // Strip out internal fallback warnings from history so they are not repeated
        const cleanContent = m.content.replace(/\[Info\] Model[\s\S]*?retrying\.\.\.\s*/gi, '');
        if (cleanContent) {
          parts.push({ text: cleanContent });
        }
      }

      if (m.functionCalls) {
        for (const fc of m.functionCalls) {
          parts.push({
            functionCall: {
              name: fc.name,
              args: fc.args,
            },
          });
        }
      }

      if (m.functionResponses) {
        for (const fr of m.functionResponses) {
          parts.push({
            functionResponse: {
              name: fr.name,
              response: fr.response,
            },
          });
        }
      }

      return {
        role: (m.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
        parts,
      };
    });

    // 2. Map tool definitions to Gemini format
    const geminiTools = config.tools
      ? [
          {
            functionDeclarations: config.tools.map((t: any) => ({
              name: t.function.name,
              description: t.function.description,
              parameters: t.function.parameters,
            })),
          },
        ]
      : undefined;

    // 3. Call generateContentStream
    const responseStream = await getGeminiClient().models.generateContentStream({
      model: config.model || 'gemini-2.0-flash',
      contents: geminiContents,
      config: {
        systemInstruction: config.systemInstruction,
        tools: geminiTools,
        temperature: config.temperature ?? 0.7,
        maxOutputTokens: config.maxTokens ?? 2048,
      },
    });

    // 4. Return async generator yielding standard StreamChunks
    return (async function* () {
      for await (const chunk of responseStream) {
        const streamChunk: StreamChunk = {};

        if (chunk.text) {
          streamChunk.content = chunk.text;
        }

        if (chunk.functionCalls) {
          streamChunk.functionCalls = chunk.functionCalls.map((fc: any) => ({
            name: fc.name,
            args: fc.args,
          }));
        }

        if (chunk.usageMetadata) {
          streamChunk.promptTokens = chunk.usageMetadata.promptTokenCount;
          streamChunk.completionTokens = chunk.usageMetadata.candidatesTokenCount;
        }

        yield streamChunk;
      }
    })();
  }
}
