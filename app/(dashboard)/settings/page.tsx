'use client';

/**
 * app/(dashboard)/settings/page.tsx
 *
 * Why this file exists:
 *   Provides a premium, user-friendly settings UI (similar to Claude/ChatGPT)
 *   to configure the active AI Provider and Model.
 *   Settings are fetched and saved directly in the Supabase PostgreSQL database.
 */

import * as React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Check, Loader2, Cpu, Settings2, Sliders, AlertTriangle } from 'lucide-react';

const OLLAMA_MODELS = ['qwen3:4b',"gemma3:1b", 'qwen3:8b', 'gemma3:4b', 'llama3', 'mistral'];
const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'];

export default function SettingsPage() {
  const [provider, setProvider] = React.useState<'gemini' | 'ollama'>('gemini');
  const [model, setModel] = React.useState<string>('gemini-2.5-flash');
  
  const [isFetching, setIsFetching] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);
  const [saveSuccess, setSaveSuccess] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // 1. Fetch current settings on mount
  React.useEffect(() => {
    async function loadSettings() {
      try {
        const res = await fetch('/api/settings');
        if (!res.ok) throw new Error('Failed to load settings');
        const data = await res.json();
        
        setProvider(data.provider || 'gemini');
        setModel(data.model || 'gemini-2.5-flash');
      } catch (err) {
        console.error(err);
        setErrorMsg('Could not fetch active settings from the database.');
      } finally {
        setIsFetching(false);
      }
    }
    loadSettings();
  }, []);

  // 2. Set default model when provider changes
  const handleProviderChange = (p: 'gemini' | 'ollama') => {
    setProvider(p);
    if (p === 'gemini') {
      setModel(GEMINI_MODELS[0]);
    } else {
      setModel(OLLAMA_MODELS[0]);
    }
  };

  // 3. Save settings to DB
  const handleSave = async () => {
    setIsSaving(true);
    setSaveSuccess(false);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, model }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to save settings');
      }

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update settings in the database.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isFetching) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="flex flex-col items-center gap-2">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <span className="text-sm text-muted-foreground">Loading settings...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-background p-6 md:p-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Configure default AI models, API provider endpoints, and response formatting.
          </p>
        </div>

        {/* System Error Alert */}
        {errorMsg && (
          <div className="flex items-center gap-3 rounded-lg border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <p>{errorMsg}</p>
          </div>
        )}

        <Card className="border border-border/50">
          <CardHeader className="border-b border-border/30">
            <div className="flex items-center gap-2">
              <Settings2 className="h-5 w-5 text-primary" />
              <CardTitle className="text-lg">AI Provider Configuration</CardTitle>
            </div>
            <CardDescription>
              Select your active model provider. Gemini runs in the cloud, while Ollama hosts models locally on your machine.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6 pt-6">
            {/* Provider Switcher */}
            <div className="space-y-2">
              <label className="text-sm font-medium leading-none">Active AI Provider</label>
              <div className="grid grid-cols-2 gap-4">
                {/* Gemini Option */}
                <button
                  onClick={() => handleProviderChange('gemini')}
                  className={`flex flex-col items-start gap-1 rounded-xl border p-4 text-left transition-all cursor-pointer ${
                    provider === 'gemini'
                      ? 'border-primary bg-primary/5 ring-1 ring-primary'
                      : 'border-border hover:bg-muted/40'
                  }`}
                >
                  <span className="font-semibold text-sm">Google Gemini</span>
                  <span className="text-xs text-muted-foreground">Cloud-hosted, fast, and feature-rich</span>
                </button>

                {/* Ollama Option */}
                <button
                  onClick={() => handleProviderChange('ollama')}
                  className={`flex flex-col items-start gap-1 rounded-xl border p-4 text-left transition-all cursor-pointer ${
                    provider === 'ollama'
                      ? 'border-primary bg-primary/5 ring-1 ring-primary'
                      : 'border-border hover:bg-muted/40'
                  }`}
                >
                  <span className="font-semibold text-sm">Ollama Local</span>
                  <span className="text-xs text-muted-foreground">Run models locally on your system offline</span>
                </button>
              </div>
            </div>

            {/* Model Dropdown */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium leading-none">AI Model</label>
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Cpu className="h-3.5 w-3.5" />
                  {provider === 'gemini' ? 'Gemini API' : 'Local Ollama API'}
                </span>
              </div>
              
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {provider === 'gemini'
                  ? GEMINI_MODELS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))
                  : OLLAMA_MODELS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
              </select>
              <p className="text-xs text-muted-foreground">
                {provider === 'ollama'
                  ? '⚠️ Make sure the model is pulled locally via "ollama run <model-name>" before using it.'
                  : 'Requires your GEMINI_API_KEY environment variable to be correctly set.'}
              </p>
            </div>

            {/* Local Server Note (Ollama) */}
            {provider === 'ollama' && (
              <div className="rounded-lg border border-border bg-muted/30 p-4 text-xs space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <Sliders className="h-3.5 w-3.5" />
                  Ollama Local Configuration
                </div>
                <p className="text-muted-foreground">
                  By default, the application connects to the local Ollama daemon at <code className="font-mono bg-muted px-1 rounded">http://localhost:11434</code>. You can change this endpoint by setting the <code className="font-mono bg-muted px-1 rounded">OLLAMA_URL</code> environment variable.
                </p>
              </div>
            )}

            {/* Save Button */}
            <div className="border-t border-border/30 pt-4 flex items-center justify-between">
              <p className="text-xs text-muted-foreground">
                Settings apply instantly to all new chat sessions.
              </p>
              <Button
                onClick={handleSave}
                disabled={isSaving}
                className="gap-2 cursor-pointer min-w-[120px]"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : saveSuccess ? (
                  <>
                    <Check className="h-4 w-4 text-green-400" />
                    Saved!
                  </>
                ) : (
                  'Save Settings'
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
