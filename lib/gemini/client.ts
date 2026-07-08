/**
 * lib/gemini/client.ts
 *
 * Why this file exists:
 *   Initializes the official Google Gen AI client singleton dynamically at runtime.
 *   This avoids build-time errors since environment variables are not available during Next.js static builds.
 */

import { GoogleGenAI } from '@google/genai';

let _client: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  if (!_client) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY environment variable is not set.');
    }
    _client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return _client;
}
