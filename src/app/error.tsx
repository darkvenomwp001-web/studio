'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { RefreshCw, AlertTriangle } from 'lucide-react';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isChunkError =
    error?.name === 'ChunkLoadError' ||
    /ChunkLoadError|Loading chunk .* failed|dynamically imported module/i.test(error?.message || '');

  useEffect(() => {
    if (!isChunkError || typeof window === 'undefined') return;
    const key = 'dvhideout_chunk_reload_at';
    const last = Number(sessionStorage.getItem(key) || '0');
    if (Date.now() - last > 15000) {
      sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
    }
  }, [isChunkError]);

  return (
    <div className="min-h-[70vh] w-full flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl border border-border/60 bg-card/80 backdrop-blur-xl p-6 text-center space-y-4 shadow-xl">
        <div className="mx-auto h-12 w-12 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-headline font-bold">
            {isChunkError ? 'App update ready' : 'Something went wrong'}
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground">
            {isChunkError
              ? 'A fresh app bundle is available. Reload to load the latest scripts cleanly.'
              : 'An unexpected error interrupted this page. Try reloading or retrying below.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <Button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl gap-2"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Reload Page</span>
          </Button>
          {!isChunkError && (
            <Button type="button" variant="outline" onClick={() => reset()} className="rounded-xl">
              Try Again
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
