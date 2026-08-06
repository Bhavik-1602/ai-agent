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
    const baseUrl = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
    const model = config.model || process.env.OLLAMA_MODEL || 'qwen2.5:3b';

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
            num_predict: 150, // Keep receptionist answers concise and fast
            num_ctx: 1024,    // Minimize RAM consumption and context evaluation latency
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

      const isOutOfMemory =
        errText.includes('out of memory') ||
        errText.includes('failed to allocate') ||
        errText.includes('unable to allocate') ||
        errText.includes('mem_buffer') ||
        errText.includes('0xc0000409') ||
        errText.includes('exit status 1');

      if (isOutOfMemory) {
        throw new Error(`
Your computer does not have enough free RAM/VRAM to load this model.

Since you are running on an 8 GB RAM laptop, loading larger models like "qwen2.5:3b" can crash your local Ollama daemon if there is not enough free memory.

Solutions:
1. Close other heavy applications (e.g. Google Chrome tabs, Photoshop, games) to free up RAM.
2. Use a smaller model like "qwen2.5:0.5b" (only ~350MB file size), which runs extremely fast on 8 GB systems and fully supports English, Gujarati, and Hindi.
3. Pull the smaller model by running "ollama run qwen2.5:0.5b" in your terminal, then select it in settings!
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
