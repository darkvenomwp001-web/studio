'use client';

import { useState, useMemo, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useRouter } from 'next/navigation';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Bell,
  BookOpenText,
  Check,
  CheckCheck,
  ExternalLink,
  Heart,
  Mail,
  MailCheck,
  MessageSquare,
  Repeat,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  X,
  BellRing,
  PlusSquare,
  Settings,
} from 'lucide-react';
import { formatDistanceToNow, isToday, isThisWeek } from 'date-fns';
import type { NotificationType } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { parseSafeDate } from './chatHelpers';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import { CANONICAL_APP_ORIGIN, CANONICAL_APP_URL } from '@/lib/app-version';
import { isEmbeddedFrame } from '@/lib/push-client';

type FilterCategory = 'all' | 'unread' | 'stories' | 'social' | 'letters';

export default function NotificationsPanel() {
  const {
    notifications,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    deleteNotification,
    clearReadNotifications,
    enablePushNotifications,
    refreshNotificationPermission,
    notificationPermission,
    hasDevicePushSubscription,
  } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const { isIOS, isInstalled, canInstallNative } = usePWAInstall();

  const [searchTerm, setSearchTerm] = useState('');
  const [category, setCategory] = useState<FilterCategory>('all');
  const [isClearing, setIsClearing] = useState(false);
  const [embedded, setEmbedded] = useState(false);
  const [directUrl, setDirectUrl] = useState(`${CANONICAL_APP_ORIGIN}/settings/notifications`);

  useEffect(() => {
    setEmbedded(isEmbeddedFrame());
    if (typeof window !== 'undefined') {
      const origin = window.location.origin;
      const useCanonical =
        origin !== CANONICAL_APP_ORIGIN &&
        (origin.includes('run.app') || origin.includes('aistudio') || isEmbeddedFrame());
      setDirectUrl(
        useCanonical
          ? `${CANONICAL_APP_ORIGIN}/settings/notifications`
          : `${origin}/settings/notifications`
      );
    }
    void refreshNotificationPermission();
  }, [refreshNotificationPermission]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const readCount = useMemo(
    () => notifications.filter((n) => n.isRead).length,
    [notifications]
  );

  const handleNotificationClick = async (notification: NotificationType) => {
    if (!notification.isRead) {
      try {
        await markNotificationAsRead(notification.id);
      } catch {
        toast({ title: 'Could not mark as read', variant: 'destructive' });
      }
    }
    if (notification.link) {
      router.push(notification.link);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsAsRead();
      toast({ title: 'All caught up', description: 'Every notification marked as read.' });
    } catch {
      toast({ title: 'Failed to update activity', variant: 'destructive' });
    }
  };

  const handleClearRead = async () => {
    setIsClearing(true);
    try {
      await clearReadNotifications();
      toast({ title: 'Cleared read alerts' });
    } catch {
      toast({ title: 'Failed to clear alerts', variant: 'destructive' });
    } finally {
      setIsClearing(false);
    }
  };

  const getNotificationVisual = (type: NotificationType['type']) => {
    switch (type) {
      case 'new_follower':
        return { icon: <UserPlus className="h-3.5 w-3.5 text-sky-500" />, ring: 'ring-sky-500/20 bg-sky-500/10' };
      case 'new_chapter':
      case 'story_update':
        return { icon: <BookOpenText className="h-3.5 w-3.5 text-emerald-500" />, ring: 'ring-emerald-500/20 bg-emerald-500/10' };
      case 'comment':
      case 'comment_reply':
      case 'mention':
        return { icon: <MessageSquare className="h-3.5 w-3.5 text-violet-500" />, ring: 'ring-violet-500/20 bg-violet-500/10' };
      case 'reaction':
        return { icon: <Heart className="h-3.5 w-3.5 text-rose-500" />, ring: 'ring-rose-500/20 bg-rose-500/10' };
      case 'repost':
        return { icon: <Repeat className="h-3.5 w-3.5 text-amber-500" />, ring: 'ring-amber-500/20 bg-amber-500/10' };
      case 'new_letter':
        return { icon: <Mail className="h-3.5 w-3.5 text-cyan-500" />, ring: 'ring-cyan-500/20 bg-cyan-500/10' };
      case 'letter_response':
        return { icon: <MailCheck className="h-3.5 w-3.5 text-teal-500" />, ring: 'ring-teal-500/20 bg-teal-500/10' };
      case 'achievement_unlocked':
      case 'premium_access':
        return { icon: <Sparkles className="h-3.5 w-3.5 text-amber-400" />, ring: 'ring-amber-400/20 bg-amber-400/10' };
      default:
        return { icon: <Bell className="h-3.5 w-3.5 text-primary" />, ring: 'ring-primary/20 bg-primary/10' };
    }
  };

  const matchesCategory = (n: NotificationType, cat: FilterCategory): boolean => {
    if (cat === 'all') return true;
    if (cat === 'unread') return !n.isRead;
    if (cat === 'stories') return n.type === 'new_chapter' || n.type === 'story_update';
    if (cat === 'social') {
      return (
        n.type === 'new_follower' ||
        n.type === 'comment' ||
        n.type === 'comment_reply' ||
        n.type === 'mention' ||
        n.type === 'reaction' ||
        n.type === 'repost'
      );
    }
    if (cat === 'letters') return n.type === 'new_letter' || n.type === 'letter_response';
    return true;
  };

  const filteredNotifications = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return notifications.filter((n) => {
      if (!matchesCategory(n, category)) return false;
      if (!term) return true;
      const actorName = `${n.actor?.username || ''} ${n.actor?.displayName || ''}`.toLowerCase();
      return n.message.toLowerCase().includes(term) || actorName.includes(term);
    });
  }, [notifications, category, searchTerm]);

  const groupedNotifications = useMemo(() => {
    const groups: Record<string, NotificationType[]> = {
      Today: [],
      'This Week': [],
      Earlier: [],
    };
    filteredNotifications.forEach((notif) => {
      const date = parseSafeDate(notif.timestamp);
      if (!date) {
        groups.Today.push(notif);
        return;
      }
      if (isToday(date)) groups.Today.push(notif);
      else if (isThisWeek(date)) groups['This Week'].push(notif);
      else groups.Earlier.push(notif);
    });
    return groups;
  }, [filteredNotifications]);

  const filterOptions: { id: FilterCategory; label: string; count?: number }[] = [
    { id: 'all', label: 'All', count: notifications.length },
    { id: 'unread', label: 'Unread', count: unreadCount },
    { id: 'stories', label: 'Books & Chapters' },
    { id: 'social', label: 'Social' },
    { id: 'letters', label: 'Letters' },
  ];

  return (
    <div className="max-w-3xl lg:max-w-4xl mx-auto w-full min-w-0 px-0 sm:px-4 pb-24 md:pb-8 space-y-5 sm:space-y-6">
      {/* Editorial Glassmorphic Header */}
      <div
        className="rounded-2xl sm:rounded-[2rem] border border-border/50 bg-card/70 p-4 sm:p-6 shadow-xl space-y-4 sm:space-y-5 w-full min-w-0"
        style={{
          backdropFilter: 'blur(20px) saturate(150%)',
          WebkitBackdropFilter: 'blur(20px) saturate(150%)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-3xl font-headline font-bold tracking-tight">
              Activity Feed
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
              {unreadCount > 0 ? `${unreadCount} unread alert${unreadCount === 1 ? '' : 's'}` : 'All notifications read'} · Real-time sync
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {unreadCount > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleMarkAllRead}
                className="min-h-[44px] rounded-xl px-4 text-xs font-semibold gap-2 whitespace-nowrap shrink-0"
              >
                <CheckCheck className="h-4 w-4 text-primary" />
                Mark all read
              </Button>
            )}
            {readCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleClearRead}
                disabled={isClearing}
                className="min-h-[44px] rounded-xl px-3 text-xs font-semibold text-muted-foreground hover:text-destructive gap-1.5 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-4 w-4" />
                Clear read
              </Button>
            )}
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search updates, authors, or titles..."
            className="pl-10 pr-10 bg-muted/40 border-border/40 h-11 rounded-2xl text-sm"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Filter Bar */}
        <div className="flex w-full max-w-full items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {filterOptions.map((opt) => {
            const active = category === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCategory(opt.id)}
                className={cn(
                  'min-h-[40px] px-3 sm:px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all flex items-center gap-1.5',
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-muted/40 text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                )}
              >
                <span>{opt.label}</span>
                {typeof opt.count === 'number' && opt.count > 0 && (
                  <span
                    className={cn(
                      'text-[11px] tabular-nums',
                      active ? 'text-primary-foreground/80' : 'text-muted-foreground/80'
                    )}
                  >
                    · {opt.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {(notificationPermission !== 'granted' || !hasDevicePushSubscription || (isIOS && !isInstalled)) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/5 px-3.5 sm:px-4 py-3 min-w-0">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="h-9 w-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                <BellRing className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-foreground">
                  {embedded && notificationPermission !== 'granted'
                    ? 'Open in browser to enable phone alerts'
                    : isIOS && !isInstalled
                      ? 'Install app for iPhone alerts'
                      : notificationPermission === 'denied'
                        ? 'Allow alerts for this site address'
                        : 'Get notifications on your phone'}
                </p>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  {embedded && notificationPermission !== 'granted'
                    ? 'Browsers block notifications inside embedded previews. Launch directly in Chrome or Safari.'
                    : isIOS && !isInstalled
                      ? 'Tap Share -> Add to Home Screen, then enable lock-screen alerts.'
                      : notificationPermission === 'denied'
                        ? 'Set Notifications to Allow in your address bar Site Settings, then tap Re-check.'
                        : 'Receive real-time alerts for messages, chapters, mentions, and letters.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {embedded && notificationPermission !== 'granted' ? (
                <>
                  <Button asChild size="sm" className="min-h-[40px] rounded-xl px-4 text-xs font-semibold gap-1.5 shrink-0 whitespace-nowrap">
                    <a href={directUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Open Browser</span>
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="outline" className="min-h-[40px] rounded-xl px-4 text-xs font-semibold gap-1.5 shrink-0 whitespace-nowrap">
                    <a href={CANONICAL_APP_URL} target="_blank" rel="noopener noreferrer">
                      <PlusSquare className="h-3.5 w-3.5" />
                      <span>Add to Homescreen</span>
                    </a>
                  </Button>
                </>
              ) : isIOS && !isInstalled ? (
                <PWAInstallButton compact />
              ) : (
                <>
                  {canInstallNative && <PWAInstallButton compact />}
                  <Button
                    size="sm"
                    onClick={() => {
                      void enablePushNotifications();
                    }}
                    className="min-h-[40px] rounded-xl px-4 text-xs font-semibold shrink-0 whitespace-nowrap"
                  >
                    {notificationPermission === 'granted'
                      ? 'Sync Device'
                      : notificationPermission === 'denied'
                        ? 'Re-check'
                        : 'Enable'}
                  </Button>
                </>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Notification settings"
                onClick={() => router.push('/settings/notifications')}
                className="h-10 w-10 rounded-xl shrink-0"
              >
                <Settings className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Activity Groups */}
      {filteredNotifications.length > 0 ? (
        <div className="space-y-6">
          {Object.entries(groupedNotifications).map(([group, notifs]) =>
            notifs.length > 0 ? (
              <section key={group} className="space-y-2.5">
                <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground px-2">
                  {group}
                </h2>
                <div className="space-y-2">
                  {notifs.map((notif) => {
                    const date = parseSafeDate(notif.timestamp);
                    const visual = getNotificationVisual(notif.type);
                    const actorLabel =
                      notif.actor?.displayName ||
                      (notif.actor?.username ? `@${notif.actor.username}` : 'DVHIDEOUT');

                    return (
                      <div
                        key={notif.id}
                        onClick={() => handleNotificationClick(notif)}
                        className={cn(
                          'group relative flex items-center gap-3 p-3 sm:p-4 rounded-2xl border cursor-pointer transition-all duration-200 w-full min-w-0',
                          !notif.isRead
                            ? 'bg-primary/[0.06] border-primary/25 shadow-sm hover:bg-primary/[0.09]'
                            : 'bg-card/55 border-border/40 hover:bg-card/85'
                        )}
                      >
                        <div className="relative shrink-0">
                          <Avatar className="h-10 w-10 sm:h-11 sm:w-11 border border-border/60 shadow-sm">
                            <AvatarImage src={notif.actor?.avatarUrl} />
                            <AvatarFallback className="bg-muted text-primary font-bold">
                              {(notif.actor?.username || 'D').charAt(0).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div
                            className={cn(
                              'absolute -bottom-1 -right-1 h-5 w-5 sm:h-6 sm:w-6 rounded-full flex items-center justify-center ring-2 ring-background',
                              visual.ring
                            )}
                          >
                            {visual.icon}
                          </div>
                        </div>

                        <div className="flex-1 min-w-0">
                          <p className="text-sm leading-snug text-foreground/90 [overflow-wrap:anywhere]">
                            <span className="font-semibold text-foreground">{actorLabel}</span>{' '}
                            {notif.message}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1 truncate">
                            {notif.actor?.username ? `@${notif.actor.username} · ` : ''}
                            {date ? formatDistanceToNow(date, { addSuffix: true }) : 'Just now'}
                          </p>
                        </div>

                        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                          {!notif.isRead && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label="Mark as read"
                              title="Mark as read"
                              onClick={(e) => {
                                e.stopPropagation();
                                markNotificationAsRead(notif.id);
                              }}
                              className="h-10 w-10 sm:h-11 sm:w-11 rounded-xl text-primary hover:bg-primary/10"
                            >
                              <Check className="h-4 w-4" />
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Delete notification"
                            title="Delete"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteNotification(notif.id);
                            }}
                            className="h-10 w-10 sm:h-11 sm:w-11 rounded-xl text-muted-foreground/70 hover:text-destructive hover:bg-destructive/10 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                          {!notif.isRead && (
                            <span
                              aria-hidden="true"
                              className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-primary shrink-0 mr-0.5 sm:mr-1"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null
          )}
        </div>
      ) : (
        <div className="rounded-[2rem] border border-dashed border-border/60 bg-card/30 py-20 px-6 text-center space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-muted/50 flex items-center justify-center text-muted-foreground">
            <Bell className="h-6 w-6" />
          </div>
          <h3 className="text-base font-headline font-semibold">
            {searchTerm || category !== 'all' ? 'No matching activity' : 'No activity yet'}
          </h3>
          <p className="text-xs text-muted-foreground max-w-xs mx-auto">
            {searchTerm || category !== 'all'
              ? 'Try clearing your search or switching notification filters.'
              : 'Updates about new chapters, replies, reactions, and Circles appear here in real time.'}
          </p>
        </div>
      )}
    </div>
  );
}
