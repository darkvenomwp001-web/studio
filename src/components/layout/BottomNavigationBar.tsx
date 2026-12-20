'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Library, Search, Mail, Bell } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

export default function BottomNavigationBar() {
  const pathname = usePathname();
  const { user, notifications, unreadConversationsCount, unreadLettersCount } = useAuth();
  const isOnline = useOnlineStatus();
  const isOffline = !isOnline;
  const [isStatusViewerOpen, setIsStatusViewerOpen] = useState(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [pressedIndex, setPressedIndex] = useState<number | null>(null);

  useEffect(() => {
    const syncStatusViewerState = () => {
      setIsStatusViewerOpen(document.body?.dataset?.statusViewerOpen === 'true');
    };
    syncStatusViewerState();
    window.addEventListener('status-viewer-visibility', syncStatusViewerState);
    return () => window.removeEventListener('status-viewer-visibility', syncStatusViewerState);
  }, []);

  const unreadNotificationsCount = user ? notifications.filter((n) => !n.isRead).length : 0;

  const visibleItems = useMemo(() => {
    const allItems = [
      { href: '/', label: 'Home', icon: Home, requiresAuth: false, offlineAllowed: false, countKey: null },
      { href: '/library', label: 'Library', icon: Library, requiresAuth: true, offlineAllowed: true, countKey: null },
      { href: '/search', label: 'Search', icon: Search, requiresAuth: false, offlineAllowed: false, countKey: null },
      { href: '/letters', label: 'Letters', icon: Mail, requiresAuth: true, offlineAllowed: false, countKey: 'letters' as const },
      {
        href: '/notifications',
        label: 'Alerts',
        icon: Bell,
        requiresAuth: true,
        offlineAllowed: false,
        countKey: 'notifications' as const,
      },
    ];
    return allItems.filter((item) => !(item.requiresAuth && !user && !(isOffline && item.offlineAllowed)));
  }, [user, isOffline]);

  if (
    pathname.startsWith('/auth') ||
    pathname.startsWith('/write') ||
    pathname.startsWith('/status') ||
    pathname.includes('/read/') ||
    isStatusViewerOpen ||
    visibleItems.length === 0
  ) {
    return null;
  }

  const activeIndex = visibleItems.findIndex(
    (item) => pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href))
  );
  const glowIndex = pressedIndex ?? hoverIndex ?? (activeIndex >= 0 ? activeIndex : 0);
  const itemCount = visibleItems.length;

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] w-full max-w-md px-3.5 md:hidden pointer-events-none safe-area-inset-bottom">
      <nav
        aria-label="Primary mobile navigation"
        onPointerLeave={() => {
          setHoverIndex(null);
          setPressedIndex(null);
        }}
        className="liquid-glass-dock relative h-[66px] rounded-[2rem] pointer-events-auto p-1.5 overflow-visible"
      >
        {/* Inner specular overflow halo that smoothly tracks active / hovered slot */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2rem]"
        >
          {/* Top prismatic light edge */}
          <div className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/90 dark:via-white/35 to-transparent" />
          {/* Ambient gliding color aurora */}
          <div
            className="liquid-glass-glide absolute -top-4 bottom-0 left-0 flex items-center justify-center opacity-85"
            style={{
              width: `${100 / itemCount}%`,
              transform: `translate3d(${glowIndex * 100}%, 0, 0)`,
            }}
          >
            <div className="h-14 w-16 rounded-full bg-primary/35 dark:bg-primary/40 blur-xl" />
          </div>
        </div>

        {/* Interactive Track */}
        <div className="relative h-full w-full flex items-center">
          {/* Smooth sliding Liquid Glass capsule pill */}
          {(activeIndex >= 0 || hoverIndex !== null) && (
            <div
              aria-hidden="true"
              className="liquid-glass-lens pointer-events-none absolute inset-y-0 left-0 rounded-[1.55rem]"
              style={{
                width: `${100 / itemCount}%`,
                transform: `translate3d(${(hoverIndex ?? activeIndex) * 100}%, 0, 0) scale(${pressedIndex !== null ? 0.94 : 1})`,
              }}
            >
              <div className="absolute inset-x-3 top-[1px] h-[2px] rounded-full bg-gradient-to-r from-transparent via-white/95 dark:via-white/45 to-transparent" />
              <div className="absolute inset-x-4 bottom-[3px] h-[2px] rounded-full bg-primary/70 blur-[2px]" />
            </div>
          )}

          {visibleItems.map((item, idx) => {
            const isActive = idx === activeIndex;
            const isFocused = idx === glowIndex;
            const Icon = item.icon;
            const isDisabled = isOffline && !item.offlineAllowed;

            const count =
              item.countKey === 'notifications'
                ? unreadNotificationsCount + unreadConversationsCount
                : item.countKey === 'letters'
                  ? unreadLettersCount
                  : 0;

            const inner = (
              <div
                onPointerEnter={() => !isDisabled && setHoverIndex(idx)}
                onPointerDown={() => !isDisabled && setPressedIndex(idx)}
                onPointerUp={() => setPressedIndex(null)}
                className={cn(
                  'relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-[1.55rem] w-full h-full min-h-[48px] text-center select-none transition-all duration-300 ease-out transform-gpu',
                  isActive
                    ? 'text-primary'
                    : isFocused
                      ? 'text-foreground'
                      : 'text-muted-foreground/80 hover:text-foreground',
                  isDisabled ? 'opacity-30 cursor-not-allowed' : 'active:scale-95'
                )}
              >
                <div className="relative flex items-center justify-center">
                  {/* Soft overflow bloom behind icon */}
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute inset-0 -m-2 rounded-full transition-all duration-300 blur-md',
                      isActive
                        ? 'bg-primary/35 opacity-100 scale-110'
                        : isFocused
                          ? 'bg-primary/20 opacity-80 scale-100'
                          : 'opacity-0 scale-75'
                    )}
                  />
                  <Icon
                    className={cn(
                      'relative h-[21px] w-[21px] transition-all duration-300 ease-out',
                      isActive
                        ? 'scale-110 -translate-y-0.5 stroke-[2.25px] drop-shadow-[0_0_8px_hsl(var(--primary)/0.65)]'
                        : isFocused
                          ? 'scale-105 -translate-y-[1px] stroke-[2px]'
                          : 'stroke-[1.75px]'
                    )}
                  />
                  {count > 0 && !isDisabled && (
                    <div className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 bg-primary text-primary-foreground text-[9px] font-bold rounded-full flex items-center justify-center shadow-[0_2px_10px_hsl(var(--primary)/0.55)] ring-2 ring-background/90 tabular-nums">
                      {count > 99 ? '99+' : count}
                    </div>
                  )}
                </div>

                <span
                  className={cn(
                    'text-[10px] leading-none font-semibold tracking-tight transition-all duration-300',
                    isActive
                      ? 'opacity-100 translate-y-0 text-primary'
                      : isFocused
                        ? 'opacity-90 translate-y-0 text-foreground'
                        : 'opacity-70 translate-y-[0.5px]'
                  )}
                >
                  {item.label}
                </span>
              </div>
            );

            if (isDisabled) {
              return (
                <div key={item.href} className="flex-1 h-full" title="Unavailable offline">
                  {inner}
                </div>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                className="flex-1 h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-[1.55rem]"
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
              >
                {inner}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
