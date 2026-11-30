'use client';

import { useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import {
  getAllReadingProgress,
  getNextChapterForStory,
  prefetchNextChaptersViaServiceWorker,
  resolveTargetChapterId,
} from '@/lib/offline-db';

export default function ServiceWorkerRegistrar() {
  const { user } = useAuth();
  const isOnline = useOnlineStatus();

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    const registerSW = async () => {
      try {
        const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        reg.update().catch(() => {});
        await navigator.serviceWorker.ready;
        // Proactively warm /library in cache if online
        if (navigator.onLine && 'caches' in window) {
          const res = await fetch('/library', { credentials: 'same-origin' });
          if (res && res.ok) {
            const cache = await caches.open('d4rkv3nom-pages-v2');
            await cache.put('/library', res);
          }
        }
      } catch (err) {
        console.warn('Service worker registration failed:', err);
      }
    };

    if (document.readyState === 'complete') {
      registerSW();
    } else {
      window.addEventListener('load', registerSW, { once: true });
    }
  }, []);

  // Background Service Worker prefetching of the next chapter for stories in the user's library
  useEffect(() => {
    if (!isOnline || !user?.readingList?.length) return;

    let cancelled = false;
    const warmLibraryNextChapters = async () => {
      try {
        const progressMap = await getAllReadingProgress();
        if (cancelled) return;

        const routes: string[] = [];
        const mediaUrls: string[] = [];

        for (const item of user.readingList || []) {
          if (!item || !item.id || !item.chapters?.length) continue;
          const progress = progressMap[item.id] || null;
          const currentId = resolveTargetChapterId(item, progress);
          const nextCh = getNextChapterForStory(item, currentId, progress);

          if (currentId) {
            routes.push(`/stories/${item.id}/read/${currentId}`);
          }
          if (nextCh) {
            routes.push(`/stories/${item.id}/read/${nextCh.id}`);
            if (nextCh.artworkUrl) mediaUrls.push(nextCh.artworkUrl);
          }
          if (item.coverImageUrl) {
            mediaUrls.push(item.coverImageUrl);
          }
        }

        if (!cancelled && (routes.length > 0 || mediaUrls.length > 0)) {
          await prefetchNextChaptersViaServiceWorker(routes, mediaUrls);
        }
      } catch {
        // Best-effort background prefetch
      }
    };

    warmLibraryNextChapters();
    return () => {
      cancelled = true;
    };
  }, [isOnline, user?.readingList]);

  return null;
}
