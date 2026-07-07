/**
 * lib/rag/extractor.ts
 *
 * Why this file exists:
 *   Retrieval-Augmented Generation (RAG) lets the AI answer questions based
 *   on uploaded files. This file contains helper functions to:
 *   1. Extract raw text from files (PDF, TXT, MD, etc.)
 *   2. Clean the text and split it into logical chunks (e.g. 500 characters)
 *   3. Generate embeddings for each chunk and save them to the database
 *
 * Why chunking is necessary:
 *   We cannot send a whole 50-page PDF into the OpenAI prompt on every call. It would
 *   consume massive tokens and exceed context windows. Instead, we break the PDF
 *   into small chunks, vector-index them, and retrieve only the 3-5 most relevant
 *   chunks using similarity search.
 */

import { storeMemory } from '@/lib/memory/embeddings';

/**
 * Extract text from a binary buffer based on the file type.
 */
export async function extractTextFromBuffer(
  buffer: Buffer,
  fileType: string
): Promise<string> {
  const normalizedType = fileType.toLowerCase();

  if (normalizedType.includes('pdf')) {
    // Dynamically require pdf-parse to avoid ESM default export issues
    const pdfParse = require('pdf-parse');
    const data = await pdfParse(buffer);
    return data.text;
  }

  if (
    normalizedType.includes('text') ||
    normalizedType.includes('plain') ||
    normalizedType.includes('markdown') ||
    normalizedType.includes('md')
  ) {
    return buffer.toString('utf8');
  }

  throw new Error(`Unsupported file type: ${fileType}`);
}

/**
 * Split a large document text into smaller overlapping chunks.
 * A small overlap ensures concepts aren't lost at chunk boundaries.
 *
 * @param text      - The full document text
 * @param chunkSize - Max size of each chunk
 * @param overlap   - Size of overlap between chunks
 */
export function chunkText(
  text: string,
  chunkSize: number = 800,
  overlap: number = 150
): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const chunks: string[] = [];
  let startIndex = 0;

  while (startIndex < normalized.length) {
    const endIndex = Math.min(startIndex + chunkSize, normalized.length);
    let chunk = normalized.substring(startIndex, endIndex);

    // Try to break at a space boundary so we don't cut words in half
    if (endIndex < normalized.length) {
      const lastSpace = chunk.lastIndexOf(' ');
      if (lastSpace > chunkSize * 0.7) {
        chunk = chunk.substring(0, lastSpace);
      }
    }

    chunks.push(chunk.trim());
    startIndex += chunk.length - overlap;
    
    // Safety exit to prevent infinite loops on malformed lengths
    if (chunk.length <= overlap) break;
  }

  return chunks;
}

/**
 * Index a document by extracting text, chunking, and saving each chunk
 * with its vector embedding in the memories table.
 */
export async function indexDocument(
  userId: string,
  fileName: string,
  buffer: Buffer,
  fileType: string
): Promise<{ chunksIndexed: number }> {
  const text = await extractTextFromBuffer(buffer, fileType);
  const chunks = chunkText(text);

  for (const chunk of chunks) {
    // Prefix each chunk with document source metadata so the AI has context
    const content = `[Document: ${fileName}] ${chunk}`;
    await storeMemory(userId, content);
  }

  return { chunksIndexed: chunks.length };
}
