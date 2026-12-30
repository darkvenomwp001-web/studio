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
    if (typeof window === 'undefined') return;

    const captureInstallPrompt = (event: Event) => {
      event.preventDefault();
      (window as any).__dvhideoutInstallPrompt = event;
    };
    const clearInstallPrompt = () => {
      (window as any).__dvhideoutInstallPrompt = null;
    };
    window.addEventListener('beforeinstallprompt', captureInstallPrompt);
    window.addEventListener('appinstalled', clearInstallPrompt);

    if (!('serviceWorker' in navigator)) {
      return () => {
        window.removeEventListener('beforeinstallprompt', captureInstallPrompt);
        window.removeEventListener('appinstalled', clearInstallPrompt);
      };
    }

    const registerSW = async () => {
      try {
        // Remove conflicting legacy /firebase-messaging-sw.js registrations so /sw.js is the single unified push worker
        const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
        for (const r of regs) {
          if (r.active?.scriptURL?.includes('firebase-messaging-sw.js') || r.scope.includes('firebase-cloud-messaging-push-scope')) {
            await r.unregister().catch(() => {});
          }
        }

        const isDevPreview =
          window.location.hostname === 'localhost' ||
          window.location.hostname === '127.0.0.1' ||
          window.location.hostname.startsWith('ais-dev-');

        if (isDevPreview) {
          // Clear stale caches on live dev previews so updated UI/styles always load immediately
          const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
          for (const r of regs) {
            await r.unregister().catch(() => {});
          }
          if ('caches' in window) {
            const keys = await caches.keys().catch(() => []);
            await Promise.all(keys.map((k) => caches.delete(k).catch(() => false)));
          }
          return;
        }

        const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        reg.update().catch(() => {});
        await navigator.serviceWorker.ready;

        // Proactively warm /library in cache if online
        if (navigator.onLine && 'caches' in window) {
          const res = await fetch('/library', { credentials: 'same-origin' });
          if (res && res.ok) {
            const cache = await caches.open('d4rkv3nom-pages-v20');
            await cache.put('/library', res);
          }
        }
      } catch (err) {
        console.warn('Service worker registration failed:', err);
      }
    };

    const isDevPreviewHost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname.startsWith('ais-dev-');

    if (isDevPreviewHost || document.readyState === 'complete') {
      registerSW();
    } else {
      window.addEventListener('load', registerSW, { once: true });
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', captureInstallPrompt);
      window.removeEventListener('appinstalled', clearInstallPrompt);
    };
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
