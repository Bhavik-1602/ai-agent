/**
 * lib/openai/client.ts
 *
 * Why lazy initialization:
 *   Next.js evaluates server modules at BUILD TIME to collect page data.
 *   If we instantiate OpenAI eagerly at the top level, it throws
 *   "Missing credentials" because OPENAI_API_KEY is a runtime env var,
 *   not available during the build step.
 *
 *   The solution is a lazy getter: the client is only created the first
 *   time getOpenAIClient() is called — which only happens inside a
 *   route handler at runtime, never during the build.
 */

import OpenAI from 'openai';

let _client: OpenAI | null = null;

export function getOpenAIClient(): OpenAI {
  if (!_client) {
    if (!process.env.OPENAI_API_KEY) {
      throw new Error('OPENAI_API_KEY environment variable is not set.');
    }
    _client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return _client;
}
