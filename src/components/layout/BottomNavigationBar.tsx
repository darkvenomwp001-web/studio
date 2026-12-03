'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Home, Library, Search, Bell } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const OWNER_HANDLES = ['arnv'];

export default function BottomNavigationBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, notifications, unreadConversationsCount } = useAuth();
  const isOnline = useOnlineStatus();
  const isOffline = !isOnline;
  const [isStatusViewerOpen, setIsStatusViewerOpen] = useState(false);
  const [showHideoutPrompt, setShowHideoutPrompt] = useState(false);

  useEffect(() => {
    const syncStatusViewerState = () => {
      setIsStatusViewerOpen(document.body?.dataset?.statusViewerOpen === 'true');
    };
    syncStatusViewerState();
    window.addEventListener('status-viewer-visibility', syncStatusViewerState);
    return () => window.removeEventListener('status-viewer-visibility', syncStatusViewerState);
  }, []);

  const unreadNotificationsCount = user ? notifications.filter((n) => !n.isRead).length : 0;
  const isOwner = Boolean(user && OWNER_HANDLES.includes(user.username));
  const isPremium = Boolean(
    user && (user.role === 'writer' || user.role === 'moderator' || (user.xp || 0) > 500 || isOwner)
  );
  const showHideoutPortal = Boolean(user && (isOwner || isPremium));

  if (
    pathname.startsWith('/auth') ||
    pathname.startsWith('/write') ||
    pathname.startsWith('/status') ||
    pathname.includes('/read/') ||
    isStatusViewerOpen
  ) {
    return null;
  }

  const handleHideoutClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (isOffline) return;
    setShowHideoutPrompt(true);
  };

  const confirmEnterHideout = () => {
    setShowHideoutPrompt(false);
    router.push('/hideout-feed');
  };

  // Exact bottom bar order: Home -> Library -> Search -> Notification -> Hideout (rendered last)
  const navItems = [
    { href: '/', label: 'Home', icon: Home, requiresAuth: false, offlineAllowed: false, countKey: null },
    { href: '/library', label: 'Library', icon: Library, requiresAuth: true, offlineAllowed: true, countKey: null },
    { href: '/search', label: 'Search', icon: Search, requiresAuth: false, offlineAllowed: false, countKey: null },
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
    <>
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

          {/* Last Icon Beside Notification: Circular 'H' Hideout Portal Node (Premium & Owner only) */}
          {showHideoutPortal && (
            <div className="flex-1 h-full flex items-center justify-center">
              <button
                type="button"
                onClick={handleHideoutClick}
                disabled={isOffline}
                aria-label="Enter Hideout Lounge"
                title={isOffline ? 'Unavailable offline' : 'Hideout Lounge'}
                className={cn(
                  'relative w-full h-full min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl transition-all group',
                  isOffline ? 'opacity-30 cursor-not-allowed' : 'active:scale-90'
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute h-10 w-10 rounded-full bg-primary/30 blur-[2px]',
                    !isOffline && 'animate-pulse'
                  )}
                />
                <span className="relative h-10 w-10 rounded-full bg-gradient-to-tr from-primary via-accent to-primary p-[2px] shadow-[0_0_18px_hsl(var(--primary)/0.55)] transition-transform duration-300 group-hover:scale-105 flex items-center justify-center">
                  <span className="h-full w-full rounded-full bg-black flex items-center justify-center text-white font-headline font-black text-sm tracking-tight shadow-inner">
                    H
                  </span>
                </span>
              </button>
            </div>
          )}
        </nav>
      </div>

      {/* Hideout Entry Portal Prompt */}
      <AlertDialog open={showHideoutPrompt} onOpenChange={setShowHideoutPrompt}>
        <AlertDialogContent
          className="rounded-[2rem] bg-zinc-950/90 border border-primary/30 text-white shadow-[0_0_60px_hsl(var(--primary)/0.3)]"
          style={{
            backdropFilter: 'blur(26px) saturate(160%)',
            WebkitBackdropFilter: 'blur(26px) saturate(160%)',
          }}
        >
          <AlertDialogHeader className="text-center space-y-3">
            <div className="mx-auto h-16 w-16 rounded-full bg-gradient-to-tr from-primary to-accent p-[2px] shadow-xl">
              <div className="h-full w-full rounded-full bg-black flex items-center justify-center text-primary font-headline font-black text-2xl">
                H
              </div>
            </div>
            <AlertDialogTitle className="text-2xl font-headline font-bold text-center">
              You are now entering at the Hideout Lounge
            </AlertDialogTitle>
            <AlertDialogDescription className="text-zinc-400 text-sm text-center">
              Step into an exclusive OLED space built for real-time Premium signals, early chapters, and private creator transmissions.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="sm:justify-center gap-3 pt-4">
            <AlertDialogCancel className="min-h-[44px] rounded-xl bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800 px-6 font-semibold">
              Stay Here
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmEnterHideout}
              className="min-h-[44px] rounded-xl bg-gradient-to-r from-primary to-accent text-white font-semibold px-8 shadow-lg shadow-primary/30 hover:opacity-90 transition-opacity"
            >
              Enter Sanctuary
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
