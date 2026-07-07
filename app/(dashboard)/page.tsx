/**
 * app/(dashboard)/page.tsx
 *
 * The default dashboard home page.
 * Shows an empty ChatWindow ready to start a new conversation.
 */

import { ChatWindow } from '@/components/chat/chat-window';

export default function DashboardPage() {
  return <ChatWindow />;
}
