'use client';

/**
 * components/chat/message-input.tsx
 *
 * Why this file exists:
 *   The message input area handles user text entry. It auto-expands its
 *   height as the user types, supports Shift+Enter for newlines, and
 *   Enter to submit. It is disabled while the AI is generating a response.
 */

import * as React from 'react';
import { Send, Square, Mic, MicOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { FileUploader } from '@/components/chat/file-uploader';

interface MessageInputProps {
  onSend: (message: string) => void;
  isLoading: boolean;
  onStop?: () => void;
}

export function MessageInput({ onSend, isLoading, onStop }: MessageInputProps) {
  const [input, setInput] = React.useState('');
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  const [isListening, setIsListening] = React.useState(false);
  const [isSpeechSupported, setIsSpeechSupported] = React.useState(false);
  const recognitionRef = React.useRef<any>(null);

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        setIsSpeechSupported(true);
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;

        recognition.onresult = (event: any) => {
          let finalTranscript = '';
          for (let i = event.resultIndex; i < event.results.length; ++i) {
            if (event.results[i].isFinal) {
              finalTranscript += event.results[i][0].transcript;
            }
          }
          if (finalTranscript) {
            setInput((prev) => {
              const spacing = prev && !prev.endsWith(' ') ? ' ' : '';
              return `${prev}${spacing}${finalTranscript}`;
            });
            // Focus and trigger height resize
            setTimeout(() => {
              if (textareaRef.current) {
                textareaRef.current.focus();
                textareaRef.current.style.height = 'auto';
                textareaRef.current.style.height = `${Math.min(
                  textareaRef.current.scrollHeight,
                  200
                )}px`;
              }
            }, 50);
          }
        };

        recognition.onerror = (event: any) => {
          console.error('[SpeechRecognition] Error:', event.error);
          setIsListening(false);
        };

        recognition.onend = () => {
          setIsListening(false);
        };

        recognitionRef.current = recognition;
      }
    }
  }, []);

  const toggleListening = () => {
    if (!recognitionRef.current) return;

    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      try {
        recognitionRef.current.start();
        setIsListening(true);
      } catch (err) {
        console.error('[SpeechRecognition] Start failed:', err);
      }
    }
  };

  // Auto-resize textarea height based on content (max 200px)
  React.useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 200)}px`;
  }, [input]);

  const handleSubmit = () => {
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    onSend(trimmed);
    setInput('');
    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter submits; Shift+Enter adds a newline
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleUploadSuccess = (fileName: string) => {
    setInput((prev) => {
      const spacing = prev ? '\n\n' : '';
      return `${prev}${spacing}I have uploaded ${fileName}. Please summarize its key contents and tell me what it is about.`;
    });
    // Focus the textarea
    textareaRef.current?.focus();
  };

  return (
    <div className="border-t border-border bg-background px-4 py-3">
      <div className="mx-auto flex max-w-3xl items-end gap-2">
        {/* File Uploader button on the left of input */}
        <FileUploader onSuccess={handleUploadSuccess} className="mb-0.5" />

        <div className="relative flex-1 rounded-2xl border border-border bg-muted/30 focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/20 transition-all duration-200">
          <textarea
            ref={textareaRef}
            id="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Message AI Agent... (Enter to send, Shift+Enter for newline)"
            disabled={isLoading}
            rows={1}
            className={cn(
              'w-full resize-none rounded-2xl bg-transparent px-4 py-3 pr-12 text-sm outline-none placeholder:text-muted-foreground/60',
              'disabled:cursor-not-allowed disabled:opacity-60',
              'max-h-[200px] overflow-y-auto'
            )}
            aria-label="Message input"
          />
          {/* Microphone Voice Button */}
          {isSpeechSupported && (
            <button
              type="button"
              onClick={toggleListening}
              className={cn(
                'absolute right-3 bottom-2 flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-lg transition-all',
                isListening
                  ? 'bg-red-500 text-white animate-pulse'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
              title={isListening ? 'Stop listening' : 'Start voice input'}
            >
              {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          )}
        </div>

        {/* Send / Stop button */}
        {isLoading ? (
          <Button
            size="icon"
            variant="destructive"
            onClick={onStop}
            className="h-10 w-10 shrink-0 rounded-xl cursor-pointer"
            aria-label="Stop generation"
          >
            <Square className="h-4 w-4 fill-current" />
          </Button>
        ) : (
          <Button
            size="icon"
            onClick={handleSubmit}
            disabled={!input.trim()}
            className="h-10 w-10 shrink-0 rounded-xl cursor-pointer transition-all"
            aria-label="Send message"
          >
            <Send className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Hint */}
      <p className="mt-2 text-center text-[10px] text-muted-foreground/50">
        AI Agent can make mistakes. Verify important information.
      </p>
    </div>
  );
}
