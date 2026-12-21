'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Home, Library, Search, Mail, Bell } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import LiquidGlassToolbarTrack, { type ToolbarNavItem } from '@/components/layout/LiquidGlassToolbarTrack';
import {
  DEFAULT_TOOLBAR_APPEARANCE,
  TOOLBAR_EVENT_NAME,
  TOOLBAR_STORAGE_KEY,
  loadToolbarAppearance,
  normalizeHexColor,
  type ToolbarAppearanceConfig,
  type ToolbarStyle,
} from '@/lib/toolbarAppearance';

export default function BottomNavigationBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, notifications, unreadConversationsCount, unreadLettersCount } = useAuth();
  const isOnline = useOnlineStatus();
  const isOffline = !isOnline;
  const [isStatusViewerOpen, setIsStatusViewerOpen] = useState(false);
  const [toolbarConfig, setToolbarConfig] = useState<ToolbarAppearanceConfig>(DEFAULT_TOOLBAR_APPEARANCE);

  // Sync status viewer open flag
  useEffect(() => {
    const syncStatusViewerState = () => {
      setIsStatusViewerOpen(document.body?.dataset?.statusViewerOpen === 'true');
    };
    syncStatusViewerState();
    window.addEventListener('status-viewer-visibility', syncStatusViewerState);
    return () => window.removeEventListener('status-viewer-visibility', syncStatusViewerState);
  }, []);

  // Load saved toolbar appearance immediately and listen for live updates from Settings
  useEffect(() => {
    setToolbarConfig(loadToolbarAppearance());

    const handleToolbarEvent = (event: Event) => {
      const customEvent = event as CustomEvent<ToolbarAppearanceConfig>;
      if (customEvent.detail) {
        setToolbarConfig(customEvent.detail);
      } else {
        setToolbarConfig(loadToolbarAppearance());
      }
    };

    const handleStorageEvent = (event: StorageEvent) => {
      if (event.key === TOOLBAR_STORAGE_KEY) {
        setToolbarConfig(loadToolbarAppearance());
      }
    };

    window.addEventListener(TOOLBAR_EVENT_NAME, handleToolbarEvent);
    window.addEventListener('storage', handleStorageEvent);
    return () => {
      window.removeEventListener(TOOLBAR_EVENT_NAME, handleToolbarEvent);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, []);

  // Sync user Firestore toolbar preferences when available
  const userToolbarStyle = user?.appearanceSettings?.toolbarStyle;
  const userToolbarTint = user?.appearanceSettings?.toolbarTintColor;
  const userToolbarSurface = user?.appearanceSettings?.toolbarSurfaceColor;

  useEffect(() => {
    if (!userToolbarStyle && userToolbarTint === undefined && userToolbarSurface === undefined) return;
    setToolbarConfig((prev) => {
      const nextStyle: ToolbarStyle =
        userToolbarStyle === 'obsidian' || userToolbarStyle === 'crystal' || userToolbarStyle === 'classic'
          ? userToolbarStyle
          : prev.toolbarStyle;
      const nextTint = userToolbarTint !== undefined ? normalizeHexColor(userToolbarTint) : prev.toolbarTintColor;
      const nextSurface =
        userToolbarSurface !== undefined ? normalizeHexColor(userToolbarSurface) : prev.toolbarSurfaceColor;

      if (
        prev.toolbarStyle === nextStyle &&
        prev.toolbarTintColor === nextTint &&
        prev.toolbarSurfaceColor === nextSurface
      ) {
        return prev;
      }

      return {
        toolbarStyle: nextStyle,
        toolbarTintColor: nextTint,
        toolbarSurfaceColor: nextSurface,
      };
    });
  }, [userToolbarStyle, userToolbarTint, userToolbarSurface]);

  const unreadNotificationsCount = user ? notifications.filter((n) => !n.isRead).length : 0;

  const visibleItems: ToolbarNavItem[] = useMemo(() => {
    const allItems = [
      {
        id: 'home',
        href: '/',
        label: 'Home',
        icon: Home,
        requiresAuth: false,
        offlineAllowed: false,
        badgeCount: 0,
      },
      {
        id: 'library',
        href: '/library',
        label: 'Library',
        icon: Library,
        requiresAuth: true,
        offlineAllowed: true,
        badgeCount: 0,
      },
      {
        id: 'search',
        href: '/search',
        label: 'Search',
        icon: Search,
        requiresAuth: false,
        offlineAllowed: false,
        badgeCount: 0,
      },
      {
        id: 'letters',
        href: '/letters',
        label: 'Letters',
        icon: Mail,
        requiresAuth: true,
        offlineAllowed: false,
        badgeCount: unreadLettersCount,
      },
      {
        id: 'alerts',
        href: '/notifications',
        label: 'Alerts',
        icon: Bell,
        requiresAuth: true,
        offlineAllowed: false,
        badgeCount: unreadNotificationsCount + unreadConversationsCount,
      },
    ];

    return allItems
      .filter((item) => !(item.requiresAuth && !user && !(isOffline && item.offlineAllowed)))
      .map((item) => ({
        id: item.id,
        href: item.href,
        label: item.label,
        icon: item.icon,
        badgeCount: isOffline && !item.offlineAllowed ? 0 : item.badgeCount,
        disabled: isOffline && !item.offlineAllowed,
      }));
  }, [user, isOffline, unreadLettersCount, unreadNotificationsCount, unreadConversationsCount]);

  useEffect(() => {
    if (isOffline) return;
    const timer = window.setTimeout(() => {
      visibleItems.forEach((item) => {
        if (!item.disabled && item.href !== pathname) {
          try {
            router.prefetch(item.href);
          } catch {
            // ignore prefetch errors
          }
        }
      });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [visibleItems, pathname, isOffline, router]);

  const handleSelectItem = useCallback(
    (_index: number, item: ToolbarNavItem, viaDrag: boolean) => {
      if (viaDrag && !item.disabled && pathname !== item.href) {
        router.push(item.href);
      }
    },
    [pathname, router]
  );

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

  const isClassic = toolbarConfig.toolbarStyle === 'classic';

  return (
    <div
      className={
        isClassic
          ? 'fixed bottom-0 inset-x-0 z-[100] px-2.5 pb-2.5 pt-1 md:hidden pointer-events-none safe-area-inset-bottom'
          : 'fixed bottom-3.5 left-1/2 -translate-x-1/2 z-[100] w-full max-w-md px-3.5 md:hidden pointer-events-none safe-area-inset-bottom'
      }
    >
      <LiquidGlassToolbarTrack
        items={visibleItems}
        activeIndex={activeIndex}
        config={toolbarConfig}
        useLinks
        onSelectIndex={handleSelectItem}
        hapticsEnabled={user?.appearanceSettings?.hapticFeedback !== false}
      />
    </div>
  );
}
