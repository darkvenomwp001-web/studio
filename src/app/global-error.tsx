'use client';

import { useEffect } from 'react';

const RELOAD_STORAGE_KEY = 'dvhideout_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15000;

function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const errObj = error as { name?: unknown; message?: unknown };
  const name = typeof errObj.name === 'string' ? errObj.name : '';
  const message = typeof errObj.message === 'string' ? errObj.message : String(error);
  return (
    name === 'ChunkLoadError' ||
    /ChunkLoadError|Loading chunk .* failed|Loading CSS chunk .* failed|dynamically imported module/i.test(
      message
    )
  );
}

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isChunkError = isChunkLoadError(error);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unhandled global error:', error?.message);
    }

    if (!isChunkError || typeof window === 'undefined') return;
    try {
      const last = Number(sessionStorage.getItem(RELOAD_STORAGE_KEY) || '0');
      if (Date.now() - last > RELOAD_COOLDOWN_MS) {
        sessionStorage.setItem(RELOAD_STORAGE_KEY, String(Date.now()));
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  }, [error, isChunkError]);

  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#0b0b0f] text-[#f4f4f5] flex items-center justify-center p-6 font-sans antialiased">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.04] p-7 text-center shadow-2xl space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f97316]/15 text-[#f97316] text-xl font-black">
            !
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight">
              {isChunkError ? 'App update ready' : 'Something went wrong'}
            </h1>
            <p className="text-sm text-white/65 leading-relaxed">
              {isChunkError
                ? 'A newer version of the app just loaded. Refresh the page to continue.'
                : 'An unexpected error interrupted DVHIDEOUT. Your saved stories and progress are safe — try reloading the page.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-full bg-[#f97316] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#ea580c] transition-colors"
            >
              Reload page
            </button>
            {!isChunkError && (
              <button
                type="button"
                onClick={() => reset()}
                className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-white/85 hover:bg-white/10 transition-colors"
              >
                Try again
              </button>
            )}
          </div>
        </div>
      </body>
    </html>
  );
}
