'use client';

import { useState, useEffect } from 'react';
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

  useEffect(() => {
    const syncStatusViewerState = () => {
      setIsStatusViewerOpen(document.body?.dataset?.statusViewerOpen === 'true');
    };
    syncStatusViewerState();
    window.addEventListener('status-viewer-visibility', syncStatusViewerState);
    return () => window.removeEventListener('status-viewer-visibility', syncStatusViewerState);
  }, []);

  const unreadNotificationsCount = user ? notifications.filter((n) => !n.isRead).length : 0;

  if (
    pathname.startsWith('/auth') ||
    pathname.startsWith('/write') ||
    pathname.startsWith('/status') ||
    pathname.includes('/read/') ||
    isStatusViewerOpen
  ) {
    return null;
  }

  // Exact bottom bar order: Home -> Library -> Search -> Letters -> Notification
  const navItems = [
    { href: '/', label: 'Home', icon: Home, requiresAuth: false, offlineAllowed: false, countKey: null },
    { href: '/library', label: 'Library', icon: Library, requiresAuth: true, offlineAllowed: true, countKey: null },
    { href: '/search', label: 'Search', icon: Search, requiresAuth: false, offlineAllowed: false, countKey: null },
    { href: '/letters', label: 'Letters', icon: Mail, requiresAuth: true, offlineAllowed: false, countKey: 'letters' },
    {
      href: '/notifications',
      label: 'Alerts',
      icon: Bell,
      requiresAuth: true,
      offlineAllowed: false,
      countKey: 'notifications',
    },
  ];

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] w-full max-w-md px-4 md:hidden pointer-events-none safe-area-inset-bottom">
      <nav
        aria-label="Primary mobile navigation"
        className="h-16 flex items-center justify-around bg-card/75 border border-white/15 rounded-[2rem] shadow-[0_20px_50px_rgba(0,0,0,0.4)] pointer-events-auto p-1 px-2"
        style={{
          backdropFilter: 'blur(24px) saturate(160%)',
          WebkitBackdropFilter: 'blur(24px) saturate(160%)',
        }}
      >
        {navItems.map((item) => {
          if (item.requiresAuth && !user && !(isOffline && item.offlineAllowed)) return null;

          const isActive = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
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
              className={cn(
                'relative flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-all duration-300 w-full h-full min-h-[44px] text-center group transform-gpu',
                isActive ? 'text-primary bg-primary/10' : 'text-muted-foreground/70 hover:text-foreground',
                isDisabled ? 'opacity-30 cursor-not-allowed' : 'active:scale-90'
              )}
            >
              <div className="relative">
                <Icon
                  className={cn(
                    'h-5 w-5 transition-transform duration-300',
                    !isDisabled && 'group-hover:scale-110',
                    isActive && 'fill-primary/20'
                  )}
                />
                {count > 0 && !isDisabled && (
                  <div className="absolute -top-2 -right-2 min-w-[16px] h-4 px-1 bg-primary text-primary-foreground text-[9px] font-bold rounded-full flex items-center justify-center shadow-lg ring-2 ring-background tabular-nums">
                    {count > 9 ? '9+' : count}
                  </div>
                )}
              </div>
              <span
                className={cn(
                  'text-[10px] font-semibold tracking-tight transition-all',
                  isActive ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1'
                )}
              >
                {item.label}
              </span>

              {isActive && (
                <div className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 w-7 h-0.5 bg-primary rounded-full shadow-[0_0_10px_hsl(var(--primary)/0.75)]" />
              )}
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
            <Link key={item.href} href={item.href} className="flex-1 h-full" aria-label={item.label}>
              {inner}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
