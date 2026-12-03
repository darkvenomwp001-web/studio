'use client';

import Image from 'next/image';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import authShowcaseImg from '@/assets/images/auth_literary_showcase_1796007088002.jpg';

interface AuthShowcaseShellProps {
  mode: 'signin' | 'signup';
  hideModeSwitch?: boolean;
  showcaseKicker: string;
  showcaseTitle: string;
  showcaseDescription: string;
  children: React.ReactNode;
}

const glassCardStyle: React.CSSProperties = {
  backdropFilter: 'blur(26px) saturate(165%)',
  WebkitBackdropFilter: 'blur(26px) saturate(165%)',
};

const overlayGlassStyle: React.CSSProperties = {
  backdropFilter: 'blur(20px) saturate(150%)',
  WebkitBackdropFilter: 'blur(20px) saturate(150%)',
};

export default function AuthShowcaseShell({
  mode,
  hideModeSwitch = false,
  showcaseKicker,
  showcaseTitle,
  showcaseDescription,
  children,
}: AuthShowcaseShellProps) {
  return (
    <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 lg:items-stretch gap-8 animate-in fade-in duration-500">
      {/* Desktop Literary Showcase Panel */}
      <div className="hidden lg:flex lg:col-span-6 relative min-h-[600px] rounded-[2rem] overflow-hidden border border-white/60 dark:border-white/[0.14] shadow-[0_24px_64px_rgba(15,23,42,0.16)] dark:shadow-[0_28px_72px_rgba(0,0,0,0.55)] bg-zinc-900">
        <Image
          src={authShowcaseImg}
          alt="Open linen-bound book and frosted prism in warm studio light"
          fill
          priority
          referrerPolicy="no-referrer"
          sizes="(min-width: 1024px) 480px, 100vw"
          className="object-cover"
        />

        {/* Measured Contrast Scrim */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/15"
        />

        {/* Frosted Editorial Overlay Card */}
        <div className="relative z-10 mt-auto p-6 w-full">
          <div
            className="rounded-2xl bg-black/45 border border-white/20 p-6 space-y-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
            style={overlayGlassStyle}
          >
            <p className="text-xs font-medium text-white/75 tracking-wide">
              {showcaseKicker}
            </p>
            <h2 className="text-2xl font-headline font-bold text-white leading-snug text-balance">
              {showcaseTitle}
            </h2>
            <p className="text-sm text-white/80 leading-relaxed">
              {showcaseDescription}
            </p>
            <div className="pt-2 border-t border-white/15 flex flex-wrap items-center gap-2 text-xs text-white/70">
              <span>Offline Library</span>
              <span aria-hidden="true">·</span>
              <span>Real-Time Chapters</span>
              <span aria-hidden="true">·</span>
              <span>Custom Reader</span>
            </div>
          </div>
        </div>
      </div>

      {/* Frosted Glass Auth Card */}
      <div className="lg:col-span-6 flex items-center justify-center">
        <div
          className="w-full max-w-md rounded-[2rem] bg-white/75 dark:bg-zinc-900/70 border border-white/80 dark:border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_20px_50px_rgba(15,23,42,0.1)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_24px_60px_rgba(0,0,0,0.5)] p-6 sm:p-8 space-y-6"
          style={glassCardStyle}
        >
          {!hideModeSwitch && (
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-black/[0.05] dark:bg-white/[0.06] border border-black/[0.05] dark:border-white/[0.08]"
            >
              <Link
                href="/auth/signin"
                role="tab"
                aria-selected={mode === 'signin'}
                className={cn(
                  'min-h-[42px] rounded-xl flex items-center justify-center text-xs sm:text-sm font-semibold transition-all whitespace-nowrap',
                  mode === 'signin'
                    ? 'bg-white dark:bg-zinc-800 text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Sign In
              </Link>
              <Link
                href="/auth/signup"
                role="tab"
                aria-selected={mode === 'signup'}
                className={cn(
                  'min-h-[42px] rounded-xl flex items-center justify-center text-xs sm:text-sm font-semibold transition-all whitespace-nowrap',
                  mode === 'signup'
                    ? 'bg-white dark:bg-zinc-800 text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Create Account
              </Link>
            </div>
          )}

          {children}
        </div>
      </div>
    </div>
  );
}
