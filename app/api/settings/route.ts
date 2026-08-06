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

    const activeProvider = profile?.activeProvider || 'gemini';
    const activeModel = profile?.activeModel || (activeProvider === 'ollama' ? (process.env.OLLAMA_MODEL || 'qwen2.5:3b') : (process.env.GEMINI_MODEL || 'gemini-2.0-flash'));

    return NextResponse.json({
      provider: activeProvider,
      model: activeModel,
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
    const body: unknown = await request.json();
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const { provider, model } = body as { provider: string; model: string };

    if (typeof provider !== 'string' || typeof model !== 'string') {
      return NextResponse.json({ error: 'Invalid settings fields' }, { status: 400 });
    }

    // Validate that the provider is supported
    const allowedProviders = ['gemini', 'ollama'];
    if (!allowedProviders.includes(provider.toLowerCase())) {
      return NextResponse.json({ error: `Invalid provider "${provider}". Only Gemini and Ollama are supported.` }, { status: 400 });
    }

    // Validate model is supported by provider
    const allowedModels = aiManager.getAvailableModels(provider);
    const isValidModel = allowedModels.includes(model);

    if (!isValidModel) {
      return NextResponse.json({ error: `Model "${model}" is not available for provider "${provider}".` }, { status: 400 });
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
