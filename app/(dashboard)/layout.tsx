/**
 * app/(dashboard)/layout.tsx
 *
 * Why this file exists:
 *   This is the root layout for all authenticated chat pages. It:
 *   1. Verifies the user is logged in (redirects to /login if not)
 *   2. Fetches all conversations for this user from the database
 *   3. Renders the two-column layout: Sidebar + Main Content area
 *
 * Why this is a Server Component (no "use client"):
 *   Server Components can securely access the database and Supabase session
 *   without exposing credentials to the browser. The data is fetched once
 *   on the server and passed down as props to client components.
 */

import * as React from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { Sidebar } from '@/components/chat/sidebar';
import type { Conversation } from '@/types/chat';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // 1. Get the current authenticated user from Supabase
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // 2. Redirect to login if there is no session (double-check beyond proxy)
  if (!user) {
    redirect('/login');
  }

  // 3. Ensure a profile row exists for this user.
  //    Supabase Auth creates users in auth.users, but our app uses a separate
  //    profiles table (with FK constraints). We upsert so first-time users
  //    always have a profile row before any DB queries run.
  try {
    await prisma.profile.upsert({
      where: { id: user.id },
      update: { email: user.email ?? '' },
      create: {
        id: user.id,
        email: user.email ?? '',
        displayName: user.user_metadata?.full_name as string ?? null,
        avatarUrl: user.user_metadata?.avatar_url as string ?? null,
      },
    });
  } catch {
    // Non-critical: profile creation may fail if DB is not connected yet
  }

  // 4. Fetch conversations from the database.
  //    We only need id, title, and timestamps for the sidebar list.
  //    When DB is not connected yet, we gracefully fall back to an empty array.
  let conversations: Conversation[] = [];
  try {
    const dbConversations = await prisma.conversation.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        title: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    conversations = dbConversations;
  } catch {
    // Database is not connected yet (expected during development without DB setup)
    conversations = [];
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Left sidebar */}
      <Sidebar conversations={conversations} />

      {/* Main content area */}
      <main className="flex flex-1 flex-col overflow-hidden">
        {children}
      </main>
    </div>
  );
}
