'use client';

/**
 * components/chat/sidebar.tsx
 *
 * Why this file exists:
 *   The sidebar shows all the user's past conversations, allows creating new
 *   chats, and provides navigation + logout. It must be a Client Component
 *   because it uses useRouter and handles interactive click events.
 *
 * How it connects:
 *   - Receives conversations list as a prop (fetched server-side in layout)
 *   - Uses useRouter to navigate between conversations
 *   - Calls Supabase browser client to log out the user
 */

import * as React from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { MessageSquarePlus, LogOut, Bot, Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { Conversation } from '@/types/chat';

interface SidebarProps {
  conversations: Conversation[];
}

export function Sidebar({ conversations }: SidebarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [isLoggingOut, setIsLoggingOut] = React.useState(false);

  // Sign out the user and redirect to login
  const handleLogout = async () => {
    setIsLoggingOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  return (
    <aside className="flex h-full w-64 flex-col border-r border-border bg-sidebar text-sidebar-foreground">
      {/* Header */}
      <div className="flex h-14 items-center justify-between border-b border-sidebar-border px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground text-sm font-bold">
            A
          </div>
          <span className="text-sm font-semibold">AI Agent</span>
        </Link>
        <ThemeToggle />
      </div>

      {/* New Chat Button */}
      <div className="px-3 pt-3">
        <Button
          className="w-full justify-start gap-2 cursor-pointer"
          variant="outline"
          onClick={() => router.push('/')}
        >
          <MessageSquarePlus className="h-4 w-4" />
          New Chat
        </Button>
      </div>

      {/* Conversation List */}
      <ScrollArea className="flex-1 px-2 py-2">
        <div className="space-y-0.5">
          {conversations.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-sidebar-foreground/50">
              No conversations yet. Start a new chat!
            </p>
          ) : (
            conversations.map((conversation) => {
              const isActive = pathname === `/chat/${conversation.id}`;
              return (
                <div key={conversation.id} className="group relative flex items-center">
                  <Link
                    href={`/chat/${conversation.id}`}
                    className={cn(
                      'flex flex-1 items-center rounded-lg px-3 py-2 text-sm transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground truncate',
                      isActive && 'bg-sidebar-accent text-sidebar-accent-foreground font-medium'
                    )}
                  >
                    <span className="truncate">{conversation.title}</span>
                  </Link>
                  {/* Delete button — only visible on hover */}
                  <Tooltip>
                    <TooltipTrigger
                      className="absolute right-1 hidden rounded p-1 text-sidebar-foreground/40 hover:text-destructive group-hover:flex cursor-pointer transition-colors"
                      onClick={(e) => {
                        e.preventDefault();
                        // Delete handler will be wired in Step 4.4
                      }}
                      aria-label="Delete conversation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </TooltipTrigger>
                    <TooltipContent side="right">Delete</TooltipContent>
                  </Tooltip>
                </div>
              );
            })
          )}
        </div>
      </ScrollArea>

      {/* Footer: User & Logout */}
      <div className="border-t border-sidebar-border p-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Bot className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-sidebar-foreground">AI Assistant</p>
            <p className="truncate text-[10px] text-sidebar-foreground/50">Powered by OpenAI</p>
          </div>
          <Tooltip>
            <TooltipTrigger
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-sidebar-foreground/60 hover:text-destructive hover:bg-transparent transition-colors"
              onClick={handleLogout}
              disabled={isLoggingOut}
              aria-label="Log out"
            >
              <LogOut className="h-4 w-4" />
            </TooltipTrigger>
            <TooltipContent side="right">Log out</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </aside>
  );
}
