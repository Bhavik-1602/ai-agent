/**
 * lib/memory/memory-manager.ts
 *
 * Why this file exists:
 *   The raw embedding utilities (embeddings.ts) handle the low-level
 *   vector operations. This file provides the HIGH-LEVEL memory logic:
 *
 *   1. extractAndStoreMemory()
 *      After each AI response, we ask GPT to decide if the conversation
 *      contains any new long-term facts worth remembering about the user
 *      (name, preferences, skills, goals, etc.). If yes, it extracts them
 *      as compact fact sentences and stores each one with its embedding.
 *
 *   2. buildMemoryContext()
 *      Before generating a response, we search for memories relevant to
 *      the current user message. If found, we inject them into the system
 *      prompt so the AI can use them to personalize its response.
 *
 * This creates a two-pass memory loop:
 *
 *   User message arrives
 *        │
 *        ▼
 *   [BEFORE] searchSimilarMemories(user_message)
 *        │  inject relevant memories into system prompt
 *        ▼
 *   OpenAI generates response (with memory context)
 *        │
 *        ▼
 *   [AFTER] extractAndStoreMemory(user_msg + ai_response)
 *        │  identify new facts → store with embedding
 *        ▼
 *   Next conversation has richer context ♻️
 */

import { getGeminiClient } from '@/lib/gemini/client';
import { storeMemory, searchSimilarMemories } from '@/lib/memory/embeddings';

/**
 * buildMemoryContext
 *
 * Searches for memories relevant to the current user message and formats
 * them as a string block to inject into the system prompt.
 *
 * Returns an empty string if no relevant memories are found or if the
 * memory system is unavailable.
 *
 * @param userId       - The user whose memories to search
 * @param userMessage  - The current user message to find context for
 */
export async function buildMemoryContext(
  userId: string,
  userMessage: string
): Promise<string> {
  const memories = await searchSimilarMemories(userId, userMessage);

  if (memories.length === 0) return '';

  const memoryLines = memories
    .map((m) => `- ${m.content}`)
    .join('\n');

  return `\n\n## Relevant Long-Term Memories About This User\nUse these facts to personalize your response:\n${memoryLines}\n`;
}

/**
 * extractAndStoreMemory
 *
 * After a conversation exchange, uses Gemini to identify any new long-term
 * facts about the user that are worth remembering. Each fact is stored
 * as an independent memory with a vector embedding.
 *
 * This runs AFTER streaming completes, so it doesn't block the response.
 *
 * Examples of things worth remembering:
 *   - "User's name is Bhavik"
 *   - "User is learning TypeScript and Next.js"
 *   - "User prefers concise, code-heavy explanations"
 *   - "User is building an AI agent project"
 *
 * Examples of things NOT worth remembering:
 *   - "User asked what 2+2 is"
 *   - "User wants to know the weather"
 *
 * @param userId        - The user to store memories for
 * @param userMessage   - The user's message in the exchange
 * @param aiResponse    - The AI's response in the exchange
 */
export async function extractAndStoreMemory(
  userId: string,
  userMessage: string,
  aiResponse: string
): Promise<void> {
  try {
    const extractionPrompt = `You are a memory extraction assistant. Analyze this conversation exchange and extract any long-term facts about the USER that are worth remembering for future conversations.

## Rules:
- Only extract PERSONAL facts about the user (name, role, skills, preferences, goals, projects)
- Do NOT extract general knowledge, code snippets, or temporary context
- Each fact must be a single, self-contained sentence starting with "The user..."
- Return ONLY a JSON object containing a "facts" key with an array of fact strings, e.g. {"facts": ["The user's name is Bhavik"]}
- If nothing is worth remembering, return {"facts": []}
- Maximum 3 facts per exchange

## Conversation Exchange:
User: ${userMessage.slice(0, 500)}
AI: ${aiResponse.slice(0, 500)}

## Output (JSON only):`;

    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY not configured.');
    }
    const response = await getGeminiClient().models.generateContent({
      model: 'gemini-2.0-flash',
      contents: extractionPrompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0,
        maxOutputTokens: 256,
      },
    });

    const raw = response.text ?? '{"facts":[]}';

    // Parse the response — expects { "facts": [...] }
    let facts: string[] = [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        facts = parsed;
      } else if (Array.isArray(parsed.facts)) {
        facts = parsed.facts;
      }
    } catch {
      return; // Malformed JSON — skip silently
    }

    // Store each extracted fact as an independent memory with its embedding
    for (const fact of facts) {
      if (typeof fact === 'string' && fact.trim().length > 10) {
        await storeMemory(userId, fact.trim());
      }
    }
  } catch (error) {
    // Non-critical — log and continue
    console.warn('[memory/manager] Failed to extract memories:', error);
  }
}
