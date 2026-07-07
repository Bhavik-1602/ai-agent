/**
 * app/(dashboard)/chat/[id]/page.tsx
 *
 * Individual conversation page. Loads a specific chat by its ID,
 * verifies the user owns it, fetches all messages, and renders the ChatWindow.
 *
 * [id] is a dynamic route segment — Next.js passes it as `params.id`.
 */

import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { ChatWindow } from '@/components/chat/chat-window';
import type { ChatMessage, Conversation } from '@/types/chat';

interface ChatPageProps {
  params: Promise<{ id: string }>;
}

export default async function ChatPage({ params }: ChatPageProps) {
  const { id } = await params;

  // Get authenticated user
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  // Try to fetch the conversation + messages from DB
  // Gracefully handle when DB is not yet connected
  let conversation: Conversation | undefined;
  let messages: ChatMessage[] = [];

  try {
    const dbConversation = await prisma.conversation.findUnique({
      where: { id, userId: user.id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!dbConversation) notFound();

    conversation = {
      id: dbConversation.id,
      title: dbConversation.title,
      createdAt: dbConversation.createdAt,
      updatedAt: dbConversation.updatedAt,
    };

    messages = dbConversation.messages.map((m) => ({
      id: m.id,
      role: m.senderType.toLowerCase() as ChatMessage['role'],
      content: m.content,
      createdAt: m.createdAt,
      tokenCount: m.tokenCount ?? undefined,
    }));
  } catch {
    // If DB is unavailable, show an empty chat window
    conversation = undefined;
    messages = [];
  }

  return <ChatWindow conversation={conversation} initialMessages={messages} />;
}
