'use client';

import { Suspense } from 'react';
import Header from '@/components/layout/Header';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';
import ThreadsFeed from '@/components/threads/ThreadsFeed';
import { Loader2, MessageSquareText } from 'lucide-react';

export default function ThreadsPageClient() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center items-center h-screen">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <Header />
      <main className="w-full min-w-0 max-w-4xl lg:max-w-5xl mx-auto px-3 sm:px-6 pt-5 sm:pt-6 pb-28 md:pb-12 space-y-5 sm:space-y-6">
        <header className="flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-3xl font-headline font-bold tracking-tight flex items-center gap-2.5">
              <MessageSquareText className="h-5 w-5 sm:h-6 sm:w-6 text-primary shrink-0" />
              Community Threads
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Live reader discussions, book shares, and creator notes
            </p>
          </div>
        </header>
        <ThreadsFeed />
      </main>
      <BottomNavigationBar />
    </Suspense>
  );
}
