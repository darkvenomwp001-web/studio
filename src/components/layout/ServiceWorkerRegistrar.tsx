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
import { APP_VERSION } from '@/lib/app-version';

export default function ServiceWorkerRegistrar() {
  const { user, notifications, unreadConversationsCount, unreadLettersCount } = useAuth();
  const isOnline = useOnlineStatus();

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    const registerSW = async () => {
      try {
        const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        reg.update().catch(() => {});
        await navigator.serviceWorker.ready;

        // Also register FCM worker on its isolated scope when FCM VAPID key is present
        let hasFcmVapid = Boolean(process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY);
        if (!hasFcmVapid) {
          try {
            const cfgRes = await fetch(
              `/api/push/config?v=${encodeURIComponent(APP_VERSION)}&t=${Date.now()}`,
              { cache: 'no-store' }
            );
            if (cfgRes.ok) {
              const cfg = await cfgRes.json();
              hasFcmVapid = Boolean(cfg?.fcmVapidKey);
            }
          } catch {
            // ignore config fetch error
          }
        }
        if (hasFcmVapid) {
          const params = new URLSearchParams({
            apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '',
            authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
            projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '',
            storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
            messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '183243030955',
            appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '',
          });
          if (params.get('apiKey')) {
            navigator.serviceWorker
              .register(`/firebase-messaging-sw.js?${params.toString()}`, {
                scope: '/firebase-cloud-messaging-push-scope',
              })
              .catch(() => {});
          }
        }

        // Proactively warm /library in cache if online
        if (navigator.onLine && 'caches' in window) {
          const res = await fetch('/library', { credentials: 'same-origin' });
          if (res && res.ok) {
            const cache = await caches.open('d4rkv3nom-pages-v4');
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

  // Keep phone home-screen app icon badge synced with unread notifications + DMs + letters
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    const unreadAlerts = notifications.filter((n) => !n.isRead).length;
    const totalUnread = unreadAlerts + unreadConversationsCount + unreadLettersCount;
    const nav = navigator as Navigator & {
      setAppBadge?: (count?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (totalUnread > 0 && typeof nav.setAppBadge === 'function') {
      nav.setAppBadge(totalUnread).catch(() => {});
    } else if (totalUnread === 0 && typeof nav.clearAppBadge === 'function') {
      nav.clearAppBadge().catch(() => {});
    }
  }, [notifications, unreadConversationsCount, unreadLettersCount]);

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
