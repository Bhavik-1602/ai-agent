/**
 * app/page.tsx
 *
 * Root page. Checks authentication and routes accordingly:
 * - Authenticated users → dashboard (shows new chat)
 * - Unauthenticated users → login page
 *
 * This page is a Server Component — authentication is verified on the server
 * without any client-side JavaScript, providing instant, flicker-free routing.
 */

import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

export default async function RootPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  // Authenticated → render the dashboard layout (new chat page)
  // We import dynamically to avoid a circular layout dependency
  const { default: DashboardPage } = await import('@/app/(dashboard)/page');
  return <DashboardPage />;
}
