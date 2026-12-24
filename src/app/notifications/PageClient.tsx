'use client';

import { useEffect, useState, Suspense } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useRouter, useSearchParams } from 'next/navigation';
import { Bell, Loader2, MessageSquare } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import Header from '@/components/layout/Header';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';
import NotificationsPanel from '@/components/inbox/NotificationsPanel';
import MessagesWorkspace from '@/components/inbox/MessagesWorkspace';

function InboxContent() {
  const { user, loading, notifications, unreadConversationsCount } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const tabParam = searchParams.get('tab');
  const startWith = searchParams.get('startConversationWith');
  const convParam = searchParams.get('c');

  const initialTab =
    tabParam === 'notifications'
      ? 'notifications'
      : tabParam === 'messages' || startWith || convParam
        ? 'messages'
        : 'messages';

  const [activeTab, setActiveTab] = useState<string>(initialTab);

  useEffect(() => {
    if (tabParam === 'notifications') setActiveTab('notifications');
    else if (tabParam === 'messages' || startWith || convParam) setActiveTab('messages');
  }, [tabParam, startWith, convParam]);

  useEffect(() => {
    if (!loading && !user) {
      router.push('/auth/signin');
    }
  }, [user, loading, router]);

  const unreadNotifsCount = user ? notifications.filter((n) => !n.isRead).length : 0;

  return (
    <>
      <Header />
      <main className="w-full min-w-0 max-w-[1440px] mx-auto pt-4 sm:pt-5 pb-28 md:pb-10 px-2.5 sm:px-6 lg:px-8 space-y-4 sm:space-y-6">
        {loading || !user ? (
          <div className="flex flex-col justify-center items-center min-h-[55vh] gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-xs font-medium text-muted-foreground">
              {loading ? 'Loading messages & activity...' : 'Redirecting to sign in...'}
            </p>
          </div>
        ) : (
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full min-w-0">
          <div className="flex justify-center mb-4 sm:mb-6 w-full min-w-0">
            <TabsList
              className="h-11 sm:h-12 bg-card/70 rounded-full p-1 border border-border/50 shadow-sm w-full max-w-sm md:max-w-md"
              style={{
                backdropFilter: 'blur(16px) saturate(140%)',
                WebkitBackdropFilter: 'blur(16px) saturate(140%)',
              }}
            >
              <TabsTrigger
                value="messages"
                className="rounded-full font-semibold text-xs flex-1 gap-1.5 sm:gap-2 min-h-[36px] sm:min-h-[40px] data-[state=active]:bg-primary data-[state=active]:text-primary-foreground transition-all"
              >
                <MessageSquare className="h-4 w-4 shrink-0" />
                <span>Messages</span>
                {unreadConversationsCount > 0 && (
                  <span className="text-[11px] font-bold tabular-nums opacity-90">
                    ({unreadConversationsCount})
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger
                value="notifications"
                className="rounded-full font-semibold text-xs flex-1 gap-1.5 sm:gap-2 min-h-[36px] sm:min-h-[40px] data-[state=active]:bg-primary data-[state=active]:text-primary-foreground transition-all"
              >
                <Bell className="h-4 w-4 shrink-0" />
                <span>Activity</span>
                {unreadNotifsCount > 0 && (
                  <span className="text-[11px] font-bold tabular-nums opacity-90">
                    ({unreadNotifsCount})
                  </span>
                )}
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="messages" className="mt-0 w-full min-w-0 focus-visible:outline-none">
            <MessagesWorkspace />
          </TabsContent>
          <TabsContent value="notifications" className="mt-0 w-full min-w-0 focus-visible:outline-none">
            <NotificationsPanel />
          </TabsContent>
        </Tabs>
        )}
      </main>
      <BottomNavigationBar />
    </>
  );
}

export default function UnifiedInboxPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center items-center h-screen">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <InboxContent />
    </Suspense>
  );
}
