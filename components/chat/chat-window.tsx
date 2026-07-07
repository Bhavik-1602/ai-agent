'use client';

/**
 * components/chat/chat-window.tsx
 *
 * Why this file exists:
 *   This is the brain of the chat UI. It:
 *   1. Manages local message state (all messages in the current conversation)
 *   2. Calls our streaming API route (/api/chat) using fetch + ReadableStream
 *   3. Appends incoming stream tokens to the last assistant message in real-time
 *   4. Auto-scrolls to the bottom as new content arrives
 *   5. Handles abort (stop generation) via AbortController
 *
 * Stream processing:
 *   Our API returns a Server-Sent Events stream where each line is:
 *   `data: {"content": "token"}\n\n`
 *   We parse each line with JSON.parse to extract the content delta.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Bot, Sparkles } from 'lucide-react';
import { MessageBubble } from '@/components/chat/message-bubble';
import { MessageInput } from '@/components/chat/message-input';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { ChatMessage, Conversation } from '@/types/chat';

interface ChatWindowProps {
  conversation?: Conversation;
  initialMessages?: ChatMessage[];
}

export function ChatWindow({ conversation, initialMessages = [] }: ChatWindowProps) {
  const router = useRouter();
  const [messages, setMessages] = React.useState<ChatMessage[]>(initialMessages);
  const [isLoading, setIsLoading] = React.useState(false);
  const [conversationId, setConversationId] = React.useState<string | undefined>(
    conversation?.id
  );

  // AbortController ref lets us cancel a fetch stream midway
  const abortControllerRef = React.useRef<AbortController | null>(null);
  const bottomRef = React.useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when messages change
  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (content: string) => {
    // 1. Optimistically add the user message immediately
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content,
      createdAt: new Date(),
    };

    // 2. Add an empty assistant message as a placeholder for the stream
    const assistantMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      content: '',
      createdAt: new Date(),
    };

    setMessages((prev) => [...prev, userMessage, assistantMessage]);
    setIsLoading(true);

    // 3. Create a new AbortController for this request
    abortControllerRef.current = new AbortController();

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abortControllerRef.current.signal,
        body: JSON.stringify({
          message: content,
          conversationId,
          // Send conversation history for context (all messages except the new placeholder)
          history: messages.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!response.ok) throw new Error('API error');

      // 4. Read the stream chunk-by-chunk using a ReadableStream reader
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let newConversationId: string | undefined;

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          // Decode the binary chunk to a UTF-8 string
          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split('\n');

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const jsonStr = line.slice(6).trim();
              if (jsonStr === '[DONE]') break;
              try {
                const parsed = JSON.parse(jsonStr);

                // If the API returns a new conversationId, capture it
                if (parsed.conversationId) {
                  newConversationId = parsed.conversationId;
                  setConversationId(parsed.conversationId);
                }

                // Append the token delta to the last assistant message
                if (parsed.content) {
                  setMessages((prev) => {
                    const updated = [...prev];
                    const last = updated[updated.length - 1];
                    if (last?.role === 'assistant') {
                      updated[updated.length - 1] = {
                        ...last,
                        content: last.content + parsed.content,
                      };
                    }
                    return updated;
                  });
                }
              } catch {
                // Ignore malformed JSON lines
              }
            }
          }
        }
      }

      // 5. After stream completes, navigate to the new conversation URL
      if (newConversationId && !conversationId) {
        router.push(`/chat/${newConversationId}`);
        router.refresh();
      }
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AbortError') {
        // User stopped generation — that's fine
      } else {
        // Replace placeholder with an error message
        setMessages((prev) => {
          const updated = [...prev];
          const last = updated[updated.length - 1];
          if (last?.role === 'assistant' && last.content === '') {
            updated[updated.length - 1] = {
              ...last,
              content: 'Sorry, something went wrong. Please try again.',
            };
          }
          return updated;
        });
      }
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  const handleStop = () => {
    abortControllerRef.current?.abort();
  };

  // Empty state — shown before the first message
  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col">
        <div className="flex flex-1 flex-col items-center justify-center gap-6 px-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Sparkles className="h-8 w-8" />
          </div>
          <div className="text-center">
            <h1 className="text-2xl font-bold tracking-tight">How can I help you?</h1>
            <p className="mt-2 text-sm text-muted-foreground max-w-sm">
              I can answer questions, write code, analyze data, generate content, and much more.
            </p>
          </div>
          {/* Suggestion chips */}
          <div className="grid grid-cols-2 gap-2 max-w-lg w-full">
            {[
              'Explain how streaming works in Next.js',
              'Write a Python function to reverse a string',
              'What is the difference between SQL and NoSQL?',
              'Help me plan a 7-day trip to Japan',
            ].map((suggestion) => (
              <button
                key={suggestion}
                onClick={() => handleSend(suggestion)}
                className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-left text-sm hover:bg-muted transition-colors cursor-pointer hover:border-primary/30"
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>
        <MessageInput onSend={handleSend} isLoading={isLoading} onStop={handleStop} />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Header */}
      <div className="flex h-14 items-center border-b border-border px-6">
        <div className="flex items-center gap-2">
          <Bot className="h-5 w-5 text-primary" />
          <h1 className="text-sm font-semibold truncate">
            {conversation?.title ?? 'New Conversation'}
          </h1>
        </div>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1">
        <div className="mx-auto max-w-3xl py-4">
          {messages.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      {/* Input */}
      <MessageInput onSend={handleSend} isLoading={isLoading} onStop={handleStop} />
    </div>
  );
}
