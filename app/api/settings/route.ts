/**
 * app/api/settings/route.ts
 *
 * Why this file exists:
 *   Handles fetching and saving the user's AI settings (active provider & model)
 *   in the database (Supabase PostgreSQL).
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { aiManager } from '@/lib/ai/manager';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const profile = await prisma.profile.findUnique({
      where: { id: user.id },
      select: {
        activeProvider: true,
        activeModel: true,
      },
    });

    return NextResponse.json({
      provider: profile?.activeProvider || 'gemini',
      model: profile?.activeModel || 'gemini-2.5-flash',
    });
  } catch (err) {
    console.error('[settings/api] GET failed:', err);
    return NextResponse.json({ error: 'Failed to retrieve settings' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { provider, model } = body;

    if (typeof provider !== 'string' || typeof model !== 'string') {
      return NextResponse.json({ error: 'Invalid settings fields' }, { status: 400 });
    }

    // Validate that the provider is supported
    const allowedProviders = ['gemini', 'ollama'];
    if (!allowedProviders.includes(provider.toLowerCase())) {
      return NextResponse.json({ error: `Provider "${provider}" is not supported.` }, { status: 400 });
    }

    // Validate model is supported by provider
    let allowedModels = aiManager.getAvailableModels(provider);

    // For Ollama, try to query the local Ollama daemon models
    if (provider.toLowerCase() === 'ollama') {
      try {
        const baseUrl = process.env.OLLAMA_URL || 'http://localhost:11434';
        const res = await fetch(`${baseUrl}/v1/models`).catch(() => null);
        if (res && res.ok) {
          const modelsJson = await res.json().catch(() => null);
          const items = Array.isArray(modelsJson)
            ? modelsJson
            : Array.isArray(modelsJson?.data)
            ? modelsJson.data
            : [];
          if (items.length > 0) {
            const names = items
              .map((m: any) => m.id || m.model || m.name || (typeof m === 'string' ? m : null))
              .filter(Boolean) as string[];
            if (names.length > 0) {
              allowedModels = names;
            }
          }
        }
      } catch (err) {
        // Ignored, fallback to static models validation below
      }
    }

    // Fallback: if model is not in allowedModels, check if it's in our static allowed models list
    const staticModels = aiManager.getAvailableModels(provider);
    const isValidModel = allowedModels.includes(model) || staticModels.includes(model);

    if (!isValidModel) {
      return NextResponse.json({ error: `Model "${model}" is not available for provider "${provider}". If using Ollama, pull or run the model locally (e.g. \"ollama pull ${model}\" or \"ollama run ${model}\").` }, { status: 400 });
    }

    // Update settings in database
    await prisma.profile.update({
      where: { id: user.id },
      data: {
        activeProvider: provider.toLowerCase(),
        activeModel: model,
      },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[settings/api] POST failed:', err);
    return NextResponse.json({ error: 'Failed to save settings' }, { status: 500 });
  }
}
