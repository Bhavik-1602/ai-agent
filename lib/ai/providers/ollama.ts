/**
 * lib/ai/providers/ollama.ts
 *
 * Why this file exists:
 *   Ollama local API provider implementation.
 *   Streams chat completions from a local Ollama server.
 */

import { AIProvider } from '../provider';
import { UnifiedMessage, ProviderConfig, StreamChunk } from '../types';

export class OllamaProvider extends AIProvider {
  readonly id = 'ollama';
  readonly name = 'Ollama Local';

  async generateContentStream(
    messages: UnifiedMessage[],
    config: ProviderConfig
  ): Promise<AsyncIterable<StreamChunk>> {
    const baseUrl = process.env.OLLAMA_URL || 'http://localhost:11434';
    const model = config.model || process.env.OLLAMA_MODEL || 'qwen3:4b';

    // 1. Map messages to Ollama format
    const ollamaMessages = messages.map((m) => {
      // Map system instruction to system message
      if (m.role === 'system') {
        return {
          role: 'system',
          content: m.content || '',
        };
      }

      // If the message has tool calling info, represent it as assistant text logs
      // Strip out internal fallback warnings from history so they are not repeated
      let content = m.content
        ? m.content.replace(/\[Info\] Model[\s\S]*?retrying\.\.\.\s*/gi, '')
        : '';
      if (m.functionCalls) {
        content +=
          '\n' +
          m.functionCalls
            .map((f) => `🔧 Calling tool: ${f.name} with args ${JSON.stringify(f.args)}`)
            .join('\n');
      }
      if (m.functionResponses) {
        content +=
          '\n' +
          m.functionResponses
            .map((r) => `⏮️ Tool Result: ${JSON.stringify(r.response)}`)
            .join('\n');
      }

      return {
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content,
      };
    });

    // If a system instruction is supplied in config, prepended as a system message
    if (config.systemInstruction) {
      ollamaMessages.unshift({
        role: 'system',
        content: config.systemInstruction,
      });
    }

    // 2. Query Ollama Chat API
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: ollamaMessages,
          options: {
            temperature: config.temperature ?? 0.7,
          },
          stream: true,
        }),
        signal: AbortSignal.timeout(120000),// Abort and throw error if Ollama doesn't respond in 5s
      });
    } catch (err: any) {
      throw new Error(
        `Unable to connect to Ollama (${baseUrl}).

Possible reasons:
- Ollama is not running
- Incorrect OLLAMA_URL
- Firewall is blocking localhost
- Network connection failed

Original Error: ${err?.message || err}`
      );
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');

      if (errText.includes('out of memory')) {
        throw new Error(`
Your GPU does not have enough VRAM to load this model.

Solutions:
1. Use a smaller model (gemma3:1b)
2. Run Ollama on CPU
3. Close GPU-intensive applications
4. Upgrade to a GPU with more VRAM
`);
      }

      // If the error indicates the model was not found, try to fetch available models
      // and provide a helpful diagnostic message including how to pull/run the model locally.
      let modelListNote = '';
      try {
        const modelNotFound = response.status === 404 || /model\s+'?\w+/i.test(errText) || /not found/i.test(errText);
        if (modelNotFound) {
          const modelsRes = await fetch(`${baseUrl}/v1/models`);
          if (modelsRes.ok) {
            const modelsJson = await modelsRes.json().catch(() => null);
            const items = Array.isArray(modelsJson)
              ? modelsJson
              : Array.isArray(modelsJson?.data)
              ? modelsJson.data
              : [];
            if (items.length > 0) {
              const names = items
                .map((m: any) => m.id || m.model || m.name || (typeof m === 'string' ? m : JSON.stringify(m)))
                .slice(0, 20)
                .join(', ');
              modelListNote = `\nAvailable models: ${names}\n\nTip: pull or run the desired model locally:\n  ollama pull <model>\n  ollama run <model>`;
            }
          }
        }
      } catch (e) {
        // ignore diagnostics failure
      }

      throw new Error(
        `Ollama API Error (${response.status})\n\n${errText || response.statusText}${modelListNote}`
      );
    }

    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error('Ollama response body is not readable.');
    }

    const decoder = new TextDecoder();
    let buffer = '';

    // 3. Return async generator
    return (async function* () {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');

          // Keep the last partial line in the buffer
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (!line.trim()) continue;

            try {
              const parsed = JSON.parse(line);

              if (parsed.error) {
                throw new Error(parsed.error);
              }

              const streamChunk: StreamChunk = {};

              if (parsed.message?.content) {
                streamChunk.content = parsed.message.content;
              }

              // Capture token consumption metadata when done
              if (parsed.done) {
                streamChunk.promptTokens = parsed.prompt_eval_count || 0;
                streamChunk.completionTokens = parsed.eval_count || 0;
              }

              yield streamChunk;
            } catch (jsonErr) {
              console.warn('[ollama] Failed to parse stream line:', jsonErr);
            }
          }
        }
      } finally {
        reader.releaseLock();
      }
    })();
  }
}
