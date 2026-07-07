/**
 * app/api/chat/route.ts
 *
 * Fully autonomous AI Agent with Tool Calling (Function Calling) loop.
 *
 * What it does:
 *   1. Authenticates the user.
 *   2. Validates request body and fetches/creates conversation.
 *   3. Enters the Agent loop (max 5 iterations):
 *      a. Calls OpenAI with dynamic tool definitions.
 *      b. Streams normal text response to client.
 *      c. If OpenAI outputs a tool_call, accumulates arguments.
 *      d. Executes tool locally, logs it in database, streams markdown notification.
 *      e. Appends assistant tool_call + tool result to message history.
 *      f. Repeats loop until OpenAI responds with pure text.
 *   4. Saves the complete assistant response (including tool logs) to the DB.
 *   5. Triggers long-term memory extraction asynchronously.
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getOpenAIClient } from '@/lib/openai/client';
import { SYSTEM_PROMPT } from '@/lib/openai/system-prompt';
import { prisma } from '@/lib/prisma';
import { buildMemoryContext, extractAndStoreMemory } from '@/lib/memory/memory-manager';
import { getToolDefinitions, executeTool } from '@/lib/tools/registry';
import type { ChatMessage } from '@/types/chat';
import type { ChatCompletionMessageParam, ChatCompletionChunk } from 'openai/resources/chat/completions';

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

  try {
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

  // ─── 4. Build Initial Message Context ────────────────────────────────────────
  const memoryContext = await buildMemoryContext(user.id, message).catch(() => '');
  const systemPromptWithMemory = SYSTEM_PROMPT + memoryContext;

  const openaiMessages: ChatCompletionMessageParam[] = [
    { role: 'system', content: systemPromptWithMemory },
    ...history
      .slice(-20)
      .filter((m) => ['user', 'assistant'].includes(m.role))
      .map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
    { role: 'user', content: message },
  ];

  // ─── 5. Create & Return ReadableStream ──────────────────────────────────────
  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();

      const send = (data: object | string) => {
        const line = `data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`;
        controller.enqueue(encoder.encode(line));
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

          // Call OpenAI Chat Completion with streaming and tools
          const responseStream = await getOpenAIClient().chat.completions.create({
            model: 'gpt-4o-mini',
            messages: openaiMessages,
            tools: getToolDefinitions(),
            tool_choice: 'auto',
            stream: true,
            temperature: 0.7,
            max_tokens: 2048,
          });

          let currentResponseText = '';
          interface TempToolCall {
            id: string;
            name: string;
            arguments: string;
          }
          const toolCallsMap = new Map<number, TempToolCall>();

          for await (const chunk of responseStream) {
            const choice = chunk.choices[0];
            const delta = choice?.delta;

            // Stream text content delta back to browser in real-time
            if (delta?.content) {
              currentResponseText += delta.content;
              fullContent += delta.content;
              send({ content: delta.content });
            }

            // Accumulate tool call deltas
            if (delta?.tool_calls) {
              for (const tcDelta of delta.tool_calls) {
                const index = tcDelta.index;
                const existing = toolCallsMap.get(index);

                if (!existing) {
                  toolCallsMap.set(index, {
                    id: tcDelta.id || '',
                    name: tcDelta.function?.name || '',
                    arguments: tcDelta.function?.arguments || '',
                  });
                } else {
                  if (tcDelta.id) existing.id = tcDelta.id;
                  if (tcDelta.function?.name) existing.name = tcDelta.function.name;
                  if (tcDelta.function?.arguments) existing.arguments += tcDelta.function.arguments;
                }
              }
            }

            // Keep track of token usage if reported
            if (chunk.usage) {
              promptTokens += chunk.usage.prompt_tokens;
              completionTokens += chunk.usage.completion_tokens;
            }
          }

          const toolCalls = Array.from(toolCallsMap.values());

          if (toolCalls.length === 0) {
            // No tool calls requested by the model — we are finished!
            break;
          }

          // OpenAI requested one or more tool calls.
          // Add the assistant's tool call message to history
          openaiMessages.push({
            role: 'assistant',
            content: currentResponseText || null,
            tool_calls: toolCalls.map((tc) => ({
              id: tc.id,
              type: 'function',
              function: {
                name: tc.name,
                arguments: tc.arguments,
              },
            })),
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

          // Process tool calls in parallel or sequence
          for (const tc of toolCalls) {
            let parsedArgs: Record<string, unknown> = {};
            try {
              parsedArgs = JSON.parse(tc.arguments || '{}');
            } catch {
              parsedArgs = {};
            }

            // 1. Stream tool calling status to the client (rendered inside the message bubble as markdown)
            const callingIndicator = `\n\n🔧 **Calling tool:** \`${tc.name}\` with arguments: \`${JSON.stringify(parsedArgs)}\`...\n`;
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
                    toolInput: tc.arguments,
                    status: 'RUNNING',
                  },
                });
                dbToolExecId = exec.id;
              } catch (dbErr) {
                console.warn('[chat/route] Failed to log tool execution start:', dbErr);
              }
            }

            // 2. Execute the tool
            const toolResult = await executeTool(tc.name, parsedArgs);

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

            // 4. Feed the tool result back into the OpenAI messages history
            openaiMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              content: toolResult.output,
            });
          }
        }

        // Loop finished. Signal stream completion
        send('[DONE]');
        controller.close();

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

            // Log token usage
            if (promptTokens > 0 || completionTokens > 0) {
              const totalTokens = promptTokens + completionTokens;
              const cost =
                (promptTokens / 1_000_000) * 0.15 +
                (completionTokens / 1_000_000) * 0.6;

              await prisma.aiLog.create({
                data: {
                  userId: user.id,
                  promptTokens,
                  completionTokens,
                  totalTokens,
                  model: 'gpt-4o-mini',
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
        console.error('[chat/route] OpenAI streaming error:', error);
        send({ content: '\n\n*Error: Failed to generate response. Please try again.*' });
        send('[DONE]');
        controller.close();
      }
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
