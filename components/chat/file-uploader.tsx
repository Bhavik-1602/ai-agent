'use client';

/**
 * components/chat/file-uploader.tsx
 *
 * Why this file exists:
 *   This is the client-side component that allows users to upload files (PDFs,
 *   TXTs, MDs) to Supabase Storage and trigger server-side vector indexing.
 *
 * How it works:
 *   1. User selects or drags a file.
 *   2. Instantiates Supabase Browser Client.
 *   3. Uploads file directly to 'agent-files' bucket, tracking upload progress.
 *   4. Calls '/api/files/index' with metadata to run extraction + RAG.
 *   5. Triggers onSuccess callback to notify chat interface.
 */

import * as React from 'react';
import { Paperclip, Loader2, Check, AlertCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface FileUploaderProps {
  onSuccess: (fileName: string) => void;
  className?: string;
}

export function FileUploader({ onSuccess, className }: FileUploaderProps) {
  const [isUploading, setIsUploading] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [isSuccess, setIsSuccess] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      setError('File is too large. Max size is 5MB.');
      return;
    }

    // Validate type
    const validTypes = ['application/pdf', 'text/plain', 'text/markdown'];
    const extension = file.name.split('.').pop()?.toLowerCase();
    const isValidType = validTypes.includes(file.type) || ['txt', 'md', 'pdf'].includes(extension || '');

    if (!isValidType) {
      setError('Unsupported format. Please upload PDF, TXT, or MD.');
      return;
    }

    setIsUploading(true);
    setProgress(10);
    setError(null);
    setIsSuccess(false);

    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) throw new Error('You must be logged in to upload files');

      // Generate a unique path for the file: userId/timestamp-filename
      const sanitizedName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, '_');
      const filePath = `${user.id}/${Date.now()}-${sanitizedName}`;

      setProgress(30);

      // Upload file directly to Supabase storage
      const { error: uploadError } = await supabase.storage
        .from('agent-files')
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) throw uploadError;

      setProgress(60);

      // Trigger the server-side RAG indexing endpoint
      const response = await fetch('/api/files/index', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filePath,
          fileName: file.name,
          fileType: file.type || `text/${extension}`,
          size: file.size,
        }),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Failed to index file contents');
      }

      setProgress(100);
      setIsSuccess(true);
      onSuccess(file.name);

      // Reset success state after a delay
      setTimeout(() => {
        setIsSuccess(false);
      }, 3000);
    } catch (err) {
      console.error('[uploader] Upload failed:', err);
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const triggerSelect = () => {
    fileInputRef.current?.click();
  };

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".pdf,.txt,.md"
        className="hidden"
      />

      <Tooltip>
        <TooltipTrigger
          type="button"
          onClick={triggerSelect}
          disabled={isUploading}
          className={cn(
            'inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border bg-background transition-all hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
            isUploading && 'opacity-60 cursor-not-allowed',
            isSuccess && 'border-green-500 bg-green-500/10 text-green-600 dark:text-green-400'
          )}
          aria-label="Upload document"
        >
          {isUploading ? (
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
          ) : isSuccess ? (
            <Check className="h-4 w-4" />
          ) : (
            <Paperclip className="h-4 w-4 text-muted-foreground" />
          )}
        </TooltipTrigger>
        <TooltipContent side="top">
          {isUploading ? `Uploading... (${progress}%)` : 'Upload PDF, TXT, or MD'}
        </TooltipContent>
      </Tooltip>

      {/* Mini status text next to upload button */}
      {error && (
        <span className="flex items-center gap-1 text-[10px] text-destructive animate-fade-in">
          <AlertCircle className="h-3 w-3" />
          {error}
        </span>
      )}
    </div>
  );
}
