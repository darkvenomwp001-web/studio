'use client';

import { useEffect } from 'react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log minimally without exposing internal details in the UI
    if (process.env.NODE_ENV !== 'production') {
      console.error('Unhandled global error:', error?.message);
    }
  }, [error]);

  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#0b0b0f] text-[#f4f4f5] flex items-center justify-center p-6 font-sans antialiased">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.04] p-7 text-center shadow-2xl space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f97316]/15 text-[#f97316] text-xl font-black">
            !
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight">Something went wrong</h1>
            <p className="text-sm text-white/65 leading-relaxed">
              An unexpected error interrupted DVHIDEOUT. Your saved stories and progress are safe — try reloading the page.
            </p>
          </div>
          <div className="flex items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => reset()}
              className="rounded-full bg-[#f97316] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#ea580c] transition-colors"
            >
              Try again
            </button>
            <a
              href="/"
              className="rounded-full border border-white/15 px-5 py-2.5 text-sm font-semibold text-white/85 hover:bg-white/10 transition-colors"
            >
              Go home
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
