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

const PROVIDER_MODELS: Record<string, string[]> = {
  gemini: ['gemini-2.0-flash', 'gemini-2.5-pro'],
  ollama: ['qwen2.5:0.5b', 'qwen2.5:3b', 'llama3:8b', 'gemma2:2b', 'qwen3:1b'],
};

export default function SettingsPage() {
  const [provider, setProvider] = React.useState<string>('gemini');
  const [model, setModel] = React.useState<string>('gemini-2.0-flash');
  
  const [isFetching, setIsFetching] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);
  const [saveSuccess, setSaveSuccess] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const handleProviderChange = (newProvider: string) => {
    setProvider(newProvider);
    const models = PROVIDER_MODELS[newProvider] || [];
    if (models.length > 0) {
      setModel(models[0]);
    }
  };

  // 1. Fetch current settings on mount
  React.useEffect(() => {
    async function loadSettings() {
      try {
        const res = await fetch('/api/settings');
        if (!res.ok) throw new Error('Failed to load settings');
        const data = await res.json();
        
        setProvider(data.provider || 'gemini');
        setModel(data.model || 'gemini-2.0-flash');
      } catch (err) {
        console.error(err);
        setErrorMsg('Could not fetch active settings from the database.');
      } finally {
        setIsFetching(false);
      }
    }
    loadSettings();
  }, []);

  // 2. Save settings to DB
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
            Configure Google Gemini API cloud models and response formatting.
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
              Configure the active AI Provider and corresponding Model for generating agent responses.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6 pt-6">
            {/* Provider Dropdown */}
            <div className="space-y-2">
              <label className="text-sm font-medium leading-none">AI Provider</label>
              <select
                value={provider}
                onChange={(e) => handleProviderChange(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
              >
                <option value="gemini">Google Gemini (Cloud)</option>
                <option value="ollama">Ollama (Local)</option>
              </select>
            </div>

            {/* Model Dropdown */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium leading-none">AI Model</label>
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Cpu className="h-3.5 w-3.5" />
                  {provider === 'ollama' ? 'Ollama Local Daemon' : 'Gemini API Cloud'}
                </span>
              </div>
              
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {(PROVIDER_MODELS[provider] || []).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                {provider === 'ollama' ? (
                  <>
                    Requires a local Ollama server running at <code className="font-mono bg-muted px-1 rounded">http://127.0.0.1:11434</code>. Pull models locally with <code className="font-mono bg-muted px-1 rounded">ollama pull &lt;model&gt;</code>.
                  </>
                ) : (
                  <>
                    Requires your <code className="font-mono bg-muted px-1 rounded">GEMINI_API_KEY</code> environment variable to be correctly set inside the <code className="font-mono bg-muted px-1 rounded">.env.local</code> configuration file.
                  </>
                )}
              </p>
            </div>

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
