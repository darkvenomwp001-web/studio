'use client';

import { useEffect } from 'react';

const RELOAD_STORAGE_KEY = 'dvhideout_chunk_reload_state';
const RELOAD_COOLDOWN_MS = 3000;
const RELOAD_WINDOW_MS = 30000;
const MAX_AUTO_RELOADS = 2;

function isChunkLoadFailure(errorLike: unknown): boolean {
  if (!errorLike) return false;
  const errObj = errorLike as { name?: unknown; message?: unknown; stack?: unknown };
  const name = typeof errObj.name === 'string' ? errObj.name : '';
  const message = typeof errObj.message === 'string' ? errObj.message : String(errorLike);
  const stack = typeof errObj.stack === 'string' ? errObj.stack : '';
  const combined = `${name} ${message} ${stack}`;

  return (
    name === 'ChunkLoadError' ||
    /ChunkLoadError/i.test(combined) ||
    /Loading (?:CSS )?chunk .* failed/i.test(combined) ||
    /Failed to fetch dynamically imported module/i.test(combined)
  );
}

async function recoverFromChunkFailure() {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    let count = 0;
    let lastAt = 0;
    try {
      const raw = sessionStorage.getItem(RELOAD_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { count?: number; lastAt?: number };
        if (typeof parsed.lastAt === 'number' && now - parsed.lastAt < RELOAD_WINDOW_MS) {
          count = typeof parsed.count === 'number' ? parsed.count : 0;
          lastAt = parsed.lastAt;
        }
      }
    } catch {
      // ignore parse failure
    }

    if (now - lastAt < RELOAD_COOLDOWN_MS || count >= MAX_AUTO_RELOADS) {
      return;
    }

    sessionStorage.setItem(
      RELOAD_STORAGE_KEY,
      JSON.stringify({ count: count + 1, lastAt: now })
    );

    const isDevHost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname.startsWith('ais-dev-');

    if (isDevHost && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
      await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
    }

    if ('caches' in window) {
      const keys = await caches.keys().catch(() => []);
      await Promise.all(
        keys
          .filter((k) => isDevHost || k.includes('static') || k.includes('pages'))
          .map((k) => caches.delete(k).catch(() => false))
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
