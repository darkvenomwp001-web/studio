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

  const orbToneClass = isError
    ? 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-400/35'
    : isSuccess
      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-400/35'
      : isNotification
        ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-400/35'
        : 'bg-primary/15 text-primary border-primary/25 dark:bg-primary/20 dark:border-primary/35';

  return (
    <div className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-0 right-0 z-[200] flex justify-center pointer-events-none px-3 sm:px-0">
      <div
        className={cn(
          'relative overflow-hidden flex items-center gap-3 px-2.5 py-2 pr-4 transition-all duration-300 ease-morphic transform-gpu',
          'rounded-[28px] border backdrop-blur-2xl backdrop-saturate-150',
          'bg-white/75 text-slate-900 border-white/75 ring-1 ring-black/[0.06] shadow-[0_18px_40px_-10px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.95)]',
          'dark:bg-zinc-950/65 dark:text-white dark:border-white/15 dark:ring-1 dark:ring-white/[0.08] dark:shadow-[0_22px_52px_-12px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.15)]',
          'before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:bg-gradient-to-b before:from-white/45 before:via-white/[0.06] before:to-transparent dark:before:from-white/[0.14] dark:before:via-white/[0.02] dark:before:to-transparent',
          'animate-in slide-in-from-top-6 fade-in zoom-in-95',
          'w-auto max-w-[calc(100vw-1.5rem)] sm:max-w-md min-w-[200px]'
        )}
      >
        <div className="relative flex-shrink-0 z-10">
          {activeMessage.image ? (
            <div className="h-9 w-9 rounded-full p-[1.5px] bg-gradient-to-b from-white/80 to-white/20 dark:from-white/30 dark:to-white/5 shadow-sm">
              <Avatar className="h-full w-full bg-white/40 dark:bg-white/10 backdrop-blur-md">
                <AvatarImage src={activeMessage.image} className="object-cover" />
                <AvatarFallback className="bg-white/40 dark:bg-white/10 backdrop-blur-md text-slate-700 dark:text-white/80">
                  <Sparkles className="h-4 w-4" />
                </AvatarFallback>
              </Avatar>
            </div>
          ) : (
            <div
              className={cn(
                'relative h-9 w-9 rounded-full border backdrop-blur-md flex items-center justify-center overflow-hidden',
                'shadow-[inset_0_1px_1px_rgba(255,255,255,0.65),0_4px_10px_rgba(0,0,0,0.06)]',
                'after:pointer-events-none after:absolute after:inset-0 after:bg-gradient-to-br after:from-white/55 after:to-transparent dark:after:from-white/20',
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
          <p className="text-[13px] font-semibold tracking-tight leading-snug text-slate-900 dark:text-white truncate">
            {activeMessage.title}
          </p>
          {activeMessage.description && (
            <p className="text-xs font-normal leading-snug text-slate-600 dark:text-zinc-300 line-clamp-2 mt-0.5">
              {activeMessage.description}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
