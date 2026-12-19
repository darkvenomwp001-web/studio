'use client';

import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { Bell, Sparkles, CheckCircle2, AlertCircle } from 'lucide-react';

export default function DynamicIsland() {
  const { activeMessage } = useDynamicIsland();

  if (!activeMessage) return null;

  const isError = activeMessage.type === 'error';
  const isSuccess = activeMessage.type === 'success';
  const isNotification = activeMessage.type === 'notification';

  const auraToneClass = isError
    ? 'bg-rose-500/20'
    : isSuccess
      ? 'bg-emerald-400/20'
      : isNotification
        ? 'bg-sky-400/20'
        : 'bg-primary/20';

  const orbToneClass = isError
    ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300 border-rose-400/40'
    : isSuccess
      ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border-emerald-400/40'
      : isNotification
        ? 'bg-sky-500/20 text-sky-600 dark:text-sky-300 border-sky-400/40'
        : 'bg-primary/20 text-primary border-primary/35 dark:bg-primary/25 dark:border-primary/40';

  return (
    <div className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-0 right-0 z-[200] flex justify-center pointer-events-none px-3 sm:px-0">
      <div
        className={cn(
          'relative overflow-hidden flex items-center gap-3 px-2.5 py-2 pr-4 transition-all duration-300 ease-morphic transform-gpu',
          'rounded-full border backdrop-blur-2xl backdrop-saturate-200',
          'bg-white/[0.68] text-slate-950 border-white/80 ring-1 ring-black/[0.06] shadow-[0_22px_50px_-14px_rgba(15,23,42,0.22),inset_0_1px_1px_rgba(255,255,255,0.95)]',
          'dark:bg-[#0d0f14]/[0.76] dark:text-white dark:border-white/[0.18] dark:ring-1 dark:ring-white/[0.08] dark:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.78),inset_0_1px_1px_rgba(255,255,255,0.22)]',
          'before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:bg-[linear-gradient(180deg,rgba(255,255,255,0.58)_0%,rgba(255,255,255,0.12)_42%,rgba(255,255,255,0)_100%)] dark:before:bg-[linear-gradient(180deg,rgba(255,255,255,0.18)_0%,rgba(255,255,255,0.04)_42%,rgba(255,255,255,0)_100%)]',
          'after:pointer-events-none after:absolute after:inset-x-5 after:top-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-white/90 after:to-transparent dark:after:via-white/45',
          'animate-capsule-in',
          'w-auto max-w-[min(92vw,420px)] min-w-[210px]'
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute -left-3 -top-5 h-16 w-28 rounded-full blur-2xl opacity-90',
            auraToneClass
          )}
        />
        <div className="relative flex-shrink-0 z-10">
          {activeMessage.image ? (
            <div className="h-9 w-9 rounded-full p-[1.5px] bg-gradient-to-b from-white/90 via-white/40 to-white/15 dark:from-white/45 dark:via-white/15 dark:to-white/5 shadow-sm">
              <Avatar className="h-full w-full bg-white/50 dark:bg-white/10 backdrop-blur-md">
                <AvatarImage src={activeMessage.image} className="object-cover" />
                <AvatarFallback className="bg-white/50 dark:bg-white/10 backdrop-blur-md text-slate-700 dark:text-white/80">
                  <Sparkles className="h-4 w-4" />
                </AvatarFallback>
              </Avatar>
            </div>
          ) : (
            <div
              className={cn(
                'relative h-9 w-9 rounded-full border backdrop-blur-xl flex items-center justify-center overflow-hidden',
                'shadow-[inset_0_1px_1px_rgba(255,255,255,0.75),0_6px_14px_rgba(0,0,0,0.08)]',
                'after:pointer-events-none after:absolute after:inset-0 after:bg-gradient-to-br after:from-white/60 after:to-transparent dark:after:from-white/22',
                orbToneClass
              )}
            >
              <span className="relative z-10 flex items-center justify-center">
                {activeMessage.icon ? (
                  activeMessage.icon
                ) : isError ? (
                  <AlertCircle className="h-4 w-4" />
                ) : isNotification ? (
                  <Bell className="h-4 w-4" />
                ) : isSuccess ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
              </span>
            </div>
          )}
        </div>

        <div className="relative z-10 flex flex-col min-w-0 py-0.5">
          <p className="text-[13px] font-semibold tracking-[-0.01em] leading-tight text-slate-950 dark:text-white truncate">
            {activeMessage.title}
          </p>
          {activeMessage.description && (
            <p className="text-[12px] font-normal leading-snug text-slate-700/90 dark:text-zinc-200/85 line-clamp-2 mt-0.5">
              {activeMessage.description}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
