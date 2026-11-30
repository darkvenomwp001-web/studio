'use client';

import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { Loader2, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

const READER_ROUTE_REGEX = /^\/stories\/[^/]+\/read\/[^/]+$/;

export function isOfflineAllowedPath(pathname: string): boolean {
  if (!pathname) return false;
  return pathname === '/library' || READER_ROUTE_REGEX.test(pathname);
}

/**
 * OfflineOverlay - Monitors connectivity across the app.
 * Whenever the user goes offline outside of the Library or Chapter Reader,
 * it instantly redirects them to /library so they can read their saved offline stories.
 */
export default function OfflineOverlay() {
  const isOnline = useOnlineStatus();
  const isOffline = !isOnline;
  const router = useRouter();
  const pathname = usePathname();

  const isExemptPage = isOfflineAllowedPath(pathname);

  useEffect(() => {
    if (isOffline && !isExemptPage) {
      router.replace('/library');
    }
  }, [isOffline, isExemptPage, router]);

  if (!isOffline || isExemptPage) return null;

  return (
    <div className="fixed inset-0 z-[200] bg-background/95 backdrop-blur-2xl flex flex-col items-center justify-center p-6 gap-4 animate-in fade-in duration-300">
      <div className="p-5 rounded-3xl bg-card border border-border/40 shadow-xl flex items-center gap-3">
        <WifiOff className="h-6 w-6 text-destructive animate-pulse" />
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </div>
      <div className="text-center space-y-1">
        <h2 className="text-lg font-headline font-bold">Offline Mode Active</h2>
        <p className="text-xs text-muted-foreground">Redirecting to your Offline Library...</p>
      </div>
    </div>
  );
}
