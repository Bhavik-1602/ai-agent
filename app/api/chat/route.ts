/**
 * app/api/chat/route.ts
 *
 * Fully autonomous AI Agent supporting Multi-Provider AI Architecture (Gemini & Ollama).
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { aiManager } from '@/lib/ai/manager';
import { SYSTEM_PROMPT } from '@/lib/gemini/system-prompt';
import { prisma } from '@/lib/prisma';
import { buildMemoryContext, extractAndStoreMemory } from '@/lib/memory/memory-manager';
import { getToolDefinitions, executeTool } from '@/lib/tools/registry';
import { UnifiedMessage, UnifiedFunctionCall, UnifiedFunctionResponse } from '@/lib/ai/types';

export const runtime = 'nodejs';

function validateBody(body: unknown): {
  message: string;
  conversationId?: string;
  history: Array<{ role: string; content: string }>;
} | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (typeof b.message !== 'string' || b.message.trim() === '') return null;
  if (b.conversationId !== undefined && typeof b.conversationId !== 'string') return null;
  if (!Array.isArray(b.history)) return null;
  return {
    message: b.message.trim(),
    conversationId: b.conversationId as string | undefined,
    history: b.history as Array<{ role: string; content: string }>,
  };
}

function generateTitle(message: string): string {
  const cleaned = message.replace(/\n/g, ' ').trim();
  return cleaned.length > 60 ? cleaned.slice(0, 57) + '...' : cleaned;
}

export async function POST(request: Request) {
  // ─── 1. Authenticate ────────────────────────────────────────────────────────
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // ─── 2. Parse & Validate Request Body ───────────────────────────────────────
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const validated = validateBody(rawBody);
  if (!validated) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const { message, conversationId: existingConversationId, history } = validated;

  // ─── 3. Create or Retrieve Conversation ─────────────────────────────────────
  let conversationId = existingConversationId;
  let activeProvider = 'gemini';
  let activeModel = 'gemini-2.5-flash';
  console.log('Provider:', activeProvider);
  console.log('Model:', activeModel);

  try {
    // Ensure profile row exists for first-time users
    const profile = await prisma.profile.upsert({
      where: { id: user.id },
      update: { email: user.email ?? '' },
      create: {
        id: user.id,
        email: user.email ?? '',
        displayName: (user.user_metadata?.full_name as string) ?? null,
        avatarUrl: (user.user_metadata?.avatar_url as string) ?? null,
      },
    });
    activeProvider = profile.activeProvider;
    activeModel = profile.activeModel;

    if (!conversationId) {
      const conversation = await prisma.conversation.create({
        data: {
          userId: user.id,
          title: generateTitle(message),
        },
      });
      conversationId = conversation.id;
    } else {
      const existing = await prisma.conversation.findUnique({
        where: { id: conversationId, userId: user.id },
      });
      if (!existing) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
      }
    }

    // Save the User Message
    await prisma.message.create({
      data: {
        conversationId: conversationId!,
        senderType: 'USER',
        content: message,
      },
    });
  } catch (dbError) {
    console.warn('[chat/route] Database operation failed:', dbError);
    if (!conversationId) {
      conversationId = crypto.randomUUID();
    }
  }

  // Resolve dynamic provider and model config from database profile
  let provider = aiManager.getProvider(activeProvider);
  const allowedModels = aiManager.getAvailableModels(provider.id);
  const defaultModel = provider.id === 'ollama' ? process.env.OLLAMA_MODEL || 'qwen3:4b' : process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  let model = activeModel;

  if (!allowedModels.includes(model)) {
    console.warn(
      `[chat/route] Invalid saved model for provider ${provider.id}: ${model}. Falling back to ${defaultModel}.`
    );
    model = defaultModel;
  }

  // ─── 4. Build Initial Messages Context ───────────────────────────────
  const memoryContext = await buildMemoryContext(user.id, message).catch(() => '');
  
  // Use a simplified, lightweight system prompt for local Ollama models to prevent context overload
  const localSystemPrompt = `You are a helpful local AI assistant running on the user's own machine.
- Always respond in the same language used by the user.
- If the user writes in Latin-script Gujarati (e.g., "km che", "kem cho"), respond in Gujarati.
- Never output Bengali text unless explicitly asked for Bengali.
- Do not say you are offline, disconnected, or that you need to connect to a new server.
- Do not ask the user to connect to any server or mention network status.
- Keep responses concise and direct.`;
  let currentSystemPrompt = provider.id === 'ollama' ? localSystemPrompt : SYSTEM_PROMPT;
  let systemPromptWithMemory = currentSystemPrompt + memoryContext;

  // Map history to our Unified message structure
  const unifiedContents: UnifiedMessage[] = [
    ...history
      .slice(-20)
      .filter((m) => ['user', 'assistant'].includes(m.role))
      .map((m) => ({
        role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
        content: m.content,
      })),
    {
      role: 'user',
      content: message,
    },
  ];

  // Load registered tools definitions
  const activeTools = getToolDefinitions();

  // ─── 5. Create & Return ReadableStream ──────────────────────────────────────
  let isClosed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();

      const send = (data: object | string) => {
        if (isClosed) return;
        try {
          const line = `data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(line));
        } catch (err) {
          console.warn('[chat/route] Failed to enqueue chunk (client likely disconnected):', err);
          isClosed = true;
        }
      };

      send({ conversationId });

      let fullContent = '';
      let loopCount = 0;
      const maxLoops = 5; // Guard against infinite tool-calling loops
      let promptTokens = 0;
      let completionTokens = 0;

      try {
        while (loopCount < maxLoops) {
          loopCount++;

          // Call provider stream completion. If Ollama reports the model is missing,
          // try to query the local Ollama daemon for available models and retry once
          // using the first available model. This prevents hard failures when a
          // user's saved model isn't pulled locally.
          let responseStream;
          let attemptedModel = model;
          let didRetryWithAlternateModel = false;

          try {
            responseStream = await provider.generateContentStream(unifiedContents, {
              model: attemptedModel,
              systemInstruction: systemPromptWithMemory,
              tools: activeTools,
              temperature: 0.7,
              maxTokens: 2048,
            });
          } catch (genErr: any) {
            const errMsg = genErr?.message || String(genErr);

            const isOllamaConnectionError =
              provider.id === 'ollama' && (
                errMsg.includes('Unable to connect to Ollama') ||
                errMsg.includes('fetch failed') ||
                errMsg.includes('timeout') ||
                errMsg.includes('aborted') ||
                errMsg.includes('ECONNREFUSED')
              );

            if (isOllamaConnectionError && !didRetryWithAlternateModel) {
              console.warn('[chat/route] Ollama is offline. Falling back to Gemini.');
              provider = aiManager.getProvider('gemini');
              attemptedModel = 'gemini-2.5-flash';
              didRetryWithAlternateModel = true;
              currentSystemPrompt = SYSTEM_PROMPT;
              systemPromptWithMemory = currentSystemPrompt + memoryContext;

              send({
                content: `\n\n*[Info] Local Ollama is offline. Falling back to Google Gemini (${attemptedModel})...*\n\n`,
              });

              responseStream = await provider.generateContentStream(unifiedContents, {
                model: attemptedModel,
                systemInstruction: systemPromptWithMemory,
                tools: activeTools,
                temperature: 0.7,
                maxTokens: 2048,
              });
            } else if (provider.id === 'ollama' && /not found|404|model\s+'?\w+/i.test(errMsg) && !didRetryWithAlternateModel) {
              try {
                const baseUrl = process.env.OLLAMA_URL || 'http://localhost:11434';
                const modelsRes = await fetch(`${baseUrl}/v1/models`);
                if (modelsRes.ok) {
                  const modelsJson = await modelsRes.json().catch(() => null);
                  const items = Array.isArray(modelsJson)
                    ? modelsJson
                    : Array.isArray(modelsJson?.data)
                    ? modelsJson.data
                    : [];
                  const candidates: string[] = items
                    .map((m: any) => m.id || m.model || m.name || (typeof m === 'string' ? m : null))
                    .filter(Boolean);

                  if (candidates.length > 0) {
                    const fallback = candidates[0];
                    didRetryWithAlternateModel = true;
                    attemptedModel = fallback;

                    send({ content: `\n\n[Info] Model "${model}" not found on Ollama. Falling back to available model "${fallback}" and retrying...\n\n` });

                    responseStream = await provider.generateContentStream(unifiedContents, {
                      model: attemptedModel,
                      systemInstruction: systemPromptWithMemory,
                      tools: activeTools,
                      temperature: 0.7,
                      maxTokens: 2048,
                    });
                  } else {
                    throw genErr;
                  }
                } else {
                  throw genErr;
                }
              } catch (fallbackErr) {
                throw genErr;
              }
            } else {
              throw genErr;
            }
          }

          let currentResponseText = '';
          const toolCalls: UnifiedFunctionCall[] = [];

          for await (const chunk of responseStream) {
            // Stream text content delta back to browser in real-time
            if (chunk.content) {
              currentResponseText += chunk.content;
              fullContent += chunk.content;
              send({ content: chunk.content });
            }

            // Accumulate tool calls if model requested any
            if (chunk.functionCalls) {
              for (const call of chunk.functionCalls) {
                toolCalls.push(call);
              }
            }

            // Track tokens usage metrics
            if (chunk.promptTokens) {
              promptTokens = chunk.promptTokens;
            }
            if (chunk.completionTokens) {
              completionTokens = chunk.completionTokens;
            }
          }

          if (toolCalls.length === 0) {
            // No function calls — final response completed
            break;
          }

          // Provider requested one or more tool calls.
          // Add the model's tool calls to the contents list
          unifiedContents.push({
            role: 'assistant',
            content: currentResponseText,
            functionCalls: toolCalls,
          });

          // Save assistant message placeholder containing tool calls to database
          let dbAssistantMessageId: string | null = null;
          try {
            if (conversationId) {
              const msg = await prisma.message.create({
                data: {
                  conversationId,
                  senderType: 'ASSISTANT',
                  content: currentResponseText || `Calling tool(s)...`,
                },
              });
              dbAssistantMessageId = msg.id;
            }
          } catch (dbErr) {
            console.warn('[chat/route] Failed to save tool-request message:', dbErr);
          }

          const functionResponseParts: UnifiedFunctionResponse[] = [];

          // Process tool calls
          for (const tc of toolCalls) {
            // 1. Stream tool calling status to the client
            const callingIndicator = `\n\n🔧 **Calling tool:** \`${tc.name}\` with arguments: \`${JSON.stringify(tc.args)}\`...\n`;
            send({ content: callingIndicator });
            fullContent += callingIndicator;

            // Log tool execution start in DB
            let dbToolExecId: string | null = null;
            if (dbAssistantMessageId) {
              try {
                const exec = await prisma.toolExecution.create({
                  data: {
                    messageId: dbAssistantMessageId,
                    toolName: tc.name,
                    toolInput: JSON.stringify(tc.args),
                    status: 'RUNNING',
                  },
                });
                dbToolExecId = exec.id;
              } catch (dbErr) {
                console.warn('[chat/route] Failed to log tool execution start:', dbErr);
              }
            }

            // 2. Execute the tool
            const toolResult = await executeTool(tc.name, tc.args);

            // 3. Stream tool completion results to the client
            const resultIndicator = `\n⏮️ **Tool Result:**\n\`\`\`json\n${toolResult.output}\n\`\`\`\n\n`;
            send({ content: resultIndicator });
            fullContent += resultIndicator;

            // Log tool execution completion in DB
            if (dbToolExecId) {
              try {
                await prisma.toolExecution.update({
                  where: { id: dbToolExecId },
                  data: {
                    toolOutput: toolResult.output,
                    status: toolResult.status,
                  },
                });
              } catch (dbErr) {
                console.warn('[chat/route] Failed to log tool execution complete:', dbErr);
              }
            }

            // Parse response string to pass a structured JSON object to functionResponse
            let resultObj: any;
            try {
              resultObj = JSON.parse(toolResult.output);
            } catch {
              resultObj = { result: toolResult.output };
            }

            // Add functionResponse part
            functionResponseParts.push({
              name: tc.name,
              response: resultObj,
            });
          }

          // 4. Feed the tool results back into the message contents
          unifiedContents.push({
            role: 'user',
            functionResponses: functionResponseParts,
          });
        }

        // Loop finished. Signal stream completion
        send('[DONE]');
        if (!isClosed) {
          try {
            controller.close();
          } catch {}
          isClosed = true;
        }

        // ─── Save Assistant Message & Log Usage (after stream completes) ───
        try {
          if (conversationId && fullContent) {
            await prisma.conversation.update({
              where: { id: conversationId },
              data: { updatedAt: new Date() },
            });

            // Save the complete assistant response including the whole tool execution logs
            await prisma.message.create({
              data: {
                conversationId: conversationId,
                senderType: 'ASSISTANT',
                content: fullContent,
                tokenCount: completionTokens || null,
              },
            });

            // Log token usage for analytics using active provider metrics
            if (promptTokens > 0 || completionTokens > 0) {
              const totalTokens = promptTokens + completionTokens;

              // Calculate cost estimate (fallback for Ollama is $0.00 since it is free/local!)
              const isGemini = provider.id === 'gemini';
              const cost = isGemini
                ? (promptTokens / 1_000_000) * 0.075 + (completionTokens / 1_000_000) * 0.3
                : 0.0;

              await prisma.aiLog.create({
                data: {
                  userId: user.id,
                  promptTokens,
                  completionTokens,
                  totalTokens,
                  model: `${provider.name} (${model})`,
                  cost,
                },
              });
            }
          }
        } catch (postStreamError) {
          console.warn('[chat/route] Post-stream DB save failed:', postStreamError);
        }

        // ─── Extract & Store Long-Term Memories ────────────────────────────
        extractAndStoreMemory(user.id, message, fullContent).catch((err) =>
          console.warn('[chat/route] Memory extraction failed:', err)
        );
      } catch (error) {
        console.error('[chat/route] Stream execution error:', error);
        let errMsg = error instanceof Error ? error.message : String(error);
        if (provider.id === 'ollama' && (
          errMsg.includes('Unable to connect to Ollama') ||
          errMsg.includes('fetch failed') ||
          errMsg.includes('timeout') ||
          errMsg.includes('aborted') ||
          errMsg.includes('ECONNREFUSED')
        )) {
          errMsg = 'Ollama is not running. Please start the Ollama server or choose another AI provider.';
        }
        send({ content: `\n\n*Error (${provider.name}): ${errMsg}*` });
        send('[DONE]');
        if (!isClosed) {
          try {
            controller.close();
          } catch {}
          isClosed = true;
        }
      }
    },
    cancel() {
      isClosed = true;
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
