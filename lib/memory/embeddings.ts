/**
 * lib/memory/embeddings.ts
 *
 * Why this file exists:
 *   Vector embeddings are the mathematical foundation of long-term memory.
 *   This file handles converting text into embedding vectors using OpenAI's
 *   text-embedding-3-small model, and performing similarity searches in
 *   the PostgreSQL database using the pgvector extension.
 *
 * What is an embedding?
 *   An embedding is a list of ~1536 floating-point numbers that represent
 *   the "semantic meaning" of a piece of text. Two pieces of text that mean
 *   similar things will have embeddings that are "close" in vector space,
 *   even if they use completely different words.
 *
 *   Example:
 *     "The user loves Italian food"  → [0.02, -0.15, 0.88, ...]
 *     "The person enjoys pasta"      → [0.03, -0.14, 0.87, ...]  ← similar!
 *     "The stock market is volatile" → [-0.72, 0.41, -0.33, ...] ← different
 *
 * Why pgvector?
 *   pgvector is a PostgreSQL extension that adds a `vector` column type and
 *   enables fast approximate nearest-neighbor (ANN) search using cosine
 *   similarity or Euclidean distance. This lets us retrieve the most
 *   semantically relevant memories in milliseconds.
 *
 * Why raw SQL for embeddings?
 *   Prisma marks `vector(1536)` as `Unsupported(...)` — it cannot generate
 *   typed client methods for custom PostgreSQL types. We must use
 *   `prisma.$queryRawUnsafe()` for any query that reads or compares
 *   the embedding column.
 */

import { getOpenAIClient } from '@/lib/openai/client';
import { prisma } from '@/lib/prisma';

/** The embedding model to use — 1536 dimensions, fast & cheap */
const EMBEDDING_MODEL = 'text-embedding-3-small';

/** Maximum number of memories to retrieve per query */
const MAX_MEMORIES = 5;

/** Minimum similarity threshold (0–1 cosine similarity) */
const MIN_SIMILARITY = 0.75;

/**
 * generateEmbedding
 *
 * Converts a string of text into a 1536-dimension float array.
 * OpenAI normalizes these embeddings, so cosine similarity is equivalent
 * to the dot product — pgvector uses this for `<=>` (cosine distance).
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  const response = await getOpenAIClient().embeddings.create({
    model: EMBEDDING_MODEL,
    input: text.replace(/\n/g, ' '), // Normalize whitespace for better embeddings
  });
  return response.data[0].embedding;
}

/**
 * storeMemory
 *
 * Saves a new memory with its embedding vector to the database.
 * Uses a raw SQL INSERT because Prisma does not support the `vector` type
 * in its generated client.
 *
 * @param userId  - The Supabase auth user ID
 * @param content - The text content of the memory
 */
export async function storeMemory(userId: string, content: string): Promise<void> {
  try {
    const embedding = await generateEmbedding(content);
    // Format the embedding as a PostgreSQL vector literal: '[0.1,0.2,...]'
    const embeddingStr = `[${embedding.join(',')}]`;

    await prisma.$executeRawUnsafe(
      `INSERT INTO memories (id, user_id, content, embedding, created_at)
       VALUES (gen_random_uuid(), $1::uuid, $2, $3::vector, NOW())`,
      userId,
      content,
      embeddingStr
    );
  } catch (error) {
    console.warn('[memory/embeddings] Failed to store memory:', error);
  }
}

/**
 * searchSimilarMemories
 *
 * Finds the most semantically relevant memories for a given query text.
 * Uses cosine distance (<=> operator in pgvector) to rank memories
 * by similarity to the query embedding.
 *
 * Returns up to MAX_MEMORIES results with similarity >= MIN_SIMILARITY.
 *
 * @param userId - The user whose memories to search
 * @param query  - The text to find similar memories for
 */
export async function searchSimilarMemories(
  userId: string,
  query: string
): Promise<Array<{ id: string; content: string; similarity: number }>> {
  try {
    const embedding = await generateEmbedding(query);
    const embeddingStr = `[${embedding.join(',')}]`;

    // Cosine distance = 1 - cosine_similarity
    // We convert: similarity = 1 - distance
    const results = await prisma.$queryRawUnsafe<
      Array<{ id: string; content: string; similarity: number }>
    >(
      `SELECT
         id::text,
         content,
         1 - (embedding <=> $1::vector) AS similarity
       FROM memories
       WHERE user_id = $2::uuid
         AND embedding IS NOT NULL
         AND 1 - (embedding <=> $1::vector) >= $3
       ORDER BY embedding <=> $1::vector
       LIMIT $4`,
      embeddingStr,
      userId,
      MIN_SIMILARITY,
      MAX_MEMORIES
    );

    return results;
  } catch (error) {
    console.warn('[memory/embeddings] Failed to search memories:', error);
    return [];
  }
}
