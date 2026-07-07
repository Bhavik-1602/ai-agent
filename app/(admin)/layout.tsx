/**
 * app/(admin)/layout.tsx
 *
 * Why this file exists:
 *   This is the security gate for the admin section. It checks if the logged-in
 *   user has the "ADMIN" role in their profile. If they do not, it redirects
 *   them immediately back to the main user dashboard (or shows an access denied state).
 *
 * Security pattern:
 *   Server-side role check. We read the user's Supabase auth session, look up their
 *   associated profile record in the database using Prisma, and verify `profile.role === 'ADMIN'`.
 */

import { redirect } from 'next/navigation';
import Link from 'next/link';
import { Bot, ArrowLeft } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { prisma } from '@/lib/prisma';
import { buttonVariants } from '@/components/ui/button';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // 1. Get auth user
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  // 2. Fetch profile and verify ADMIN role
  try {
    const profile = await prisma.profile.findUnique({
      where: { id: user.id },
    });

    if (!profile || profile.role !== 'ADMIN') {
      // Access denied page/redirect
      return (
        <div className="flex h-screen flex-col items-center justify-center gap-4 bg-background px-4 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
            <Bot className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold">Access Denied</h1>
          <p className="max-w-xs text-sm text-muted-foreground">
            You do not have administrative privileges to view this section.
          </p>
          <Link href="/" className={buttonVariants({ variant: 'outline' })}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Chat
          </Link>
        </div>
      );
    }
  } catch (error) {
    console.error('[admin/layout] Failed to check admin permissions:', error);
    redirect('/');
  }

  return (
    <div className="flex h-screen flex-col bg-background">
      {/* Admin header */}
      <header className="flex h-14 items-center justify-between border-b border-border bg-muted/20 px-6">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-destructive text-destructive-foreground text-xs font-bold">
            A
          </div>
          <span className="text-sm font-semibold tracking-tight">Admin Dashboard</span>
        </div>
        <Link href="/" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Chat
        </Link>
      </header>

      {/* Main admin content */}
      <main className="flex-1 overflow-y-auto bg-muted/10 p-6 md:p-8">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>
    </div>
  );
}
