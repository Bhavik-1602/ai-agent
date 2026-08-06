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
import { MessageSquarePlus, LogOut, Bot, Trash2, Settings } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { Conversation } from '@/types/chat';

interface SidebarProps {
  conversations: Conversation[];
}

export function Sidebar({ conversations }: SidebarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = React.useState(false);

  // Sign out the user and redirect to login
  const handleLogout = async () => {
    setIsLoggingOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  // Delete a conversation and update navigation
  const handleDeleteConversation = async (e: React.MouseEvent, conversationId: string, isActive: boolean) => {
    e.preventDefault();
    e.stopPropagation(); // Prevent navigating to the conversation link
    
    if (!confirm('Are you sure you want to delete this conversation?')) return;

    // Trigger the slide-out/fade-out animation
    setDeletingId(conversationId);
    
    // Wait for the animation to complete
    await new Promise((resolve) => setTimeout(resolve, 300));

    try {
      const res = await fetch(`/api/chat/${conversationId}`, {
        method: 'DELETE',
      });

      if (res.ok) {
        if (isActive) {
          router.push('/');
        } else {
          router.refresh();
        }
      } else {
        alert('Failed to delete conversation.');
        setDeletingId(null); // Reset state on error
      }
    } catch (err) {
      console.error('[sidebar] Failed to delete conversation:', err);
      alert('An error occurred while deleting the conversation.');
      setDeletingId(null); // Reset state on error
    }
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
      <div className="flex-1 overflow-y-auto px-2 py-2">
        <div className="space-y-0.5">
          {conversations.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-sidebar-foreground/50">
              No conversations yet. Start a new chat!
            </p>
          ) : (
            conversations.map((conversation) => {
              const isActive = pathname === `/chat/${conversation.id}`;
              const isDeleting = conversation.id === deletingId;
              return (
                <div
                  key={conversation.id}
                  className={cn(
                    "group relative flex items-center transition-all duration-300 ease-in-out overflow-hidden max-h-12 opacity-100",
                    isDeleting && "max-h-0 opacity-0 -translate-x-4 pointer-events-none py-0 my-0"
                  )}
                >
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
                      onClick={(e) => handleDeleteConversation(e, conversation.id, isActive)}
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
      </div>

      {/* Footer: User & Logout */}
      <div className="border-t border-sidebar-border p-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Bot className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-sidebar-foreground">AI Assistant</p>
            <p className="truncate text-[10px] text-sidebar-foreground/50">Powered by Google Gemini</p>
          </div>
          <Tooltip>
            <TooltipTrigger
              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent transition-colors"
              onClick={() => router.push('/settings')}
              aria-label="Settings"
            >
              <Settings className="h-4 w-4" />
            </TooltipTrigger>
            <TooltipContent side="right">Settings</TooltipContent>
          </Tooltip>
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
