'use client';

import { useEffect } from 'react';

const RELOAD_STORAGE_KEY = 'dvhideout_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15000;

function isChunkLoadFailure(errorLike: unknown): boolean {
  if (!errorLike) return false;
  const name = typeof (errorLike as { name?: unknown }).name === 'string'
    ? (errorLike as { name: string }).name
    : '';
  const message = typeof (errorLike as { message?: unknown }).message === 'string'
    ? (errorLike as { message: string }).message
    : String(errorLike);

  return (
    name === 'ChunkLoadError' ||
    /ChunkLoadError/i.test(message) ||
    /Loading chunk [\w-]+ failed/i.test(message) ||
    /Failed to fetch dynamically imported module/i.test(message)
  );
}

async function recoverFromChunkFailure() {
  if (typeof window === 'undefined') return;
  try {
    const lastReload = Number(sessionStorage.getItem(RELOAD_STORAGE_KEY) || '0');
    const now = Date.now();
    if (now - lastReload < RELOAD_COOLDOWN_MS) {
      return;
    }
    sessionStorage.setItem(RELOAD_STORAGE_KEY, String(now));

    if ('caches' in window) {
      const keys = await caches.keys().catch(() => []);
      await Promise.all(
        keys
          .filter((k) => k.includes('static') || k.includes('pages'))
          .map((k) => caches.delete(k).catch(() => {}))
      );
    }
  } catch {
    // ignore cache cleanup issues before reload
  }
  window.location.reload();
}

export default function ChunkRecoveryGuard() {
  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      if (isChunkLoadFailure(event.error || event.message)) {
        void recoverFromChunkFailure();
      }
    };

    const handleRejection = (event: PromiseRejectionEvent) => {
      if (isChunkLoadFailure(event.reason)) {
        void recoverFromChunkFailure();
      }
    };

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleRejection);
    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, []);

  return null;
}
