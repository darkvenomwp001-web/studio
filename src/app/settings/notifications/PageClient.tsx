'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import {
  Loader2,
  ArrowLeft,
  Bell,
  BellRing,
  CheckCircle2,
  Send,
  Smartphone,
  ShieldAlert,
  RefreshCw,
  ExternalLink,
  PlusSquare,
  Crown,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Mail,
} from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import {
  fetchPushServerConfig,
  getThisDevicePushStatus,
  isEmbeddedFrame,
  isInAppBrowser,
  sendSelfTestPush,
  type PushServerConfig,
} from '@/lib/push-client';
import { fetchEmailDeliveryStatus, sendEmailDirect } from '@/lib/email-client';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import { APP_VERSION_LABEL, CANONICAL_APP_ORIGIN, CANONICAL_APP_URL } from '@/lib/app-version';
import { isAppOwner, isPremiumOrOwner } from '@/lib/ownership';

export default function NotificationsSettingsPage() {
  const {
    user,
    loading,
    enablePushNotifications,
    refreshNotificationPermission,
    notificationPermission,
    authLoading,
    fcmToken,
    hasDevicePushSubscription,
    updateUserProfile,
  } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const { isInstalled, isIOS } = usePWAInstall();

  const [serverConfig, setServerConfig] = useState<PushServerConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [testingDelayedPush, setTestingDelayedPush] = useState(false);
  const [updatingApp, setUpdatingApp] = useState(false);
  const [embedded, setEmbedded] = useState(false);
  const [inAppBrowser, setInAppBrowser] = useState(false);
  const [isNativeCapacitor, setIsNativeCapacitor] = useState(false);
  const [thisDeviceStatus, setThisDeviceStatus] = useState<{
    supported: boolean;
    hasLocalPushSubscription: boolean;
    syncedWithAccount: boolean;
  } | null>(null);
  const [directUrl, setDirectUrl] = useState(`${CANONICAL_APP_ORIGIN}/settings/notifications`);
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  const isOwner = isAppOwner(user);
  const isPremium = !isOwner && isPremiumOrOwner(user);

  useEffect(() => {
    setEmbedded(isEmbeddedFrame());
    setInAppBrowser(isInAppBrowser());
    if (typeof window !== 'undefined') {
      const origin = window.location.origin;
      const useCanonical =
        origin !== CANONICAL_APP_ORIGIN &&
        (origin.includes('run.app') || origin.includes('aistudio') || isEmbeddedFrame());
      setDirectUrl(
        useCanonical ? `${CANONICAL_APP_ORIGIN}/settings/notifications` : window.location.href
      );
      setIsNativeCapacitor(Boolean((window as any).Capacitor?.isNativePlatform?.()));
    }
    void refreshNotificationPermission();
    void fetchEmailDeliveryStatus().then((status) => {
      setEmailConfigured(status.configured);
    });
  }, [refreshNotificationPermission]);

  const handleSendTestEmail = async () => {
    if (!user?.email) {
      toast({
        variant: 'destructive',
        title: 'No email found',
        description: 'Add an email address to your account before sending a test email.',
      });
      return;
    }
    setSendingTestEmail(true);
    try {
      const result = await sendEmailDirect({
        to: user.email,
        subject: 'DVHIDEOUT Test Email',
        message: `Hi ${user.displayName || user.username}, your DVHIDEOUT email notifications are connected and working in real time!`,
        actionUrl: typeof window !== 'undefined' ? `${window.location.origin}/settings/notifications` : undefined,
      });
      setEmailConfigured(result.configured);
      if (result.delivered) {
        toast({
          title: 'Test email sent!',
          description: `Check your inbox (${user.email}) — and your spam folder once if it is your first alert.`,
        });
      } else {
        toast({
          variant: 'destructive',
          title: result.configured ? 'Could not deliver email' : 'Email service needs setup',
          description: result.error || 'Please try again in a moment.',
        });
      }
    } finally {
      setSendingTestEmail(false);
    }
  };

  useEffect(() => {
    if (!user?.id) return;
    void getThisDevicePushStatus(user.pushSubscriptions).then((status) => {
      setThisDeviceStatus(status);
    });
  }, [user?.id, user?.pushSubscriptions, notificationPermission]);

  useEffect(() => {
    if (!isOwner) {
      setServerConfig(null);
      setLoadingConfig(false);
      return;
    }

    let active = true;
    setLoadingConfig(true);
    fetchPushServerConfig()
      .then((cfg) => {
        if (active) setServerConfig(cfg);
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });
    return () => {
      active = false;
    };
  }, [isOwner]);

  if (loading || !user) {
    return (
      <div className="flex justify-center items-center min-h-[calc(100vh-12rem)]">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  const copyToClipboard = () => {
    if (!isOwner) return;
    if (fcmToken) {
      navigator.clipboard.writeText(fcmToken);
      toast({ title: 'Copied!', description: 'FCM token copied to clipboard.' });
    }
  };

  const handleSettingChange = async (key: string, value: boolean) => {
    if (!user) return;
    const newSettings = { ...user.notificationSettings, [key]: value };
    await updateUserProfile({ notificationSettings: newSettings });
  };

  const handleEnableOrRefresh = async () => {
    const livePerm = await refreshNotificationPermission();
    const shouldForceResubscribe = isOwner && livePerm === 'granted';
    const result = await enablePushNotifications({
      forceResubscribe: shouldForceResubscribe,
    });
    if (isOwner) {
      const cfg = await fetchPushServerConfig();
      setServerConfig(cfg);
    }
    void getThisDevicePushStatus(user?.pushSubscriptions).then((status) => {
      setThisDeviceStatus(status);
    });
    if (result && !result.ok && result.reason === 'ios_install_required') {
      toast({
        title: 'Add to Home Screen first',
        description:
          'On iPhone/iPad, tap Share -> Add to Home Screen, then open DVHIDEOUT from your Home Screen.',
      });
    }
  };

  const handleSendDelayedBackgroundTest = async () => {
    if (!isOwner) return;
    const livePerm = await refreshNotificationPermission();
    if (livePerm !== 'granted') {
      toast({
        title: 'Enable Phone Notifications first',
        description: 'Allow notifications on this browser/PWA first, then run the 5s closed-app test.',
        variant: 'destructive',
      });
      return;
    }

    setTestingDelayedPush(true);
    toast({
      title: 'Minimize or close the app NOW',
      description: 'Sending a real background push in 5 seconds...',
    });
    try {
      const res = await sendSelfTestPush(user.avatarUrl, {
        delayMs: 5000,
        title: 'DVHIDEOUT Background Push',
        body: 'Closed-app notification worked while you were outside the app!',
        url: '/settings/notifications',
        tag: `bg-test-${Date.now()}`,
      });
      if (res.remoteSentCount > 0) {
        toast({
          title: 'Background push delivered',
          description: `Sent to ${res.remoteSentCount} registered device${res.remoteSentCount === 1 ? '' : 's'}.`,
        });
      } else {
        toast({
          title: 'Background push did not deliver',
          description:
            res.failureReasons[0] ||
            (serverConfig?.webPushConfigured === false
              ? 'This host is missing VAPID keys in Environment Variables.'
              : 'Tap Refresh Device Registration on this phone and retry.'),
          variant: 'destructive',
        });
      }
    } finally {
      setTestingDelayedPush(false);
    }
  };

  const handleSendTest = async () => {
    if (!isOwner) return;
    const livePerm = await refreshNotificationPermission();
    if (embedded && livePerm !== 'granted') {
      toast({
        title: 'Open in your phone browser first',
        description:
          'Browsers block notifications inside preview windows. Tap Open in Phone Browser below.',
      });
      return;
    }

    if (livePerm === 'denied') {
      toast({
        title: 'Browser still reports blocked',
        description:
          'Tap the Tune/Lock icon next to the website address bar -> Permissions -> Notifications -> Allow, then retry.',
        variant: 'destructive',
      });
      return;
    }

    setTestingPush(true);
    try {
      if (livePerm === 'default') {
        await enablePushNotifications();
      }

      const res = await sendSelfTestPush(user.avatarUrl);
      if (res.remoteSentCount > 0) {
        toast({
          title: 'Phone push delivered',
          description: `Sent via Push Service to ${res.remoteSentCount} device${
            res.remoteSentCount === 1 ? '' : 's'
          }.`,
        });
      } else if (res.matchedSubscriptions > 0 && res.failedCount > 0) {
        toast({
          title: 'Push service rejected device subscription',
          description:
            res.failureReasons[0] ||
            'Tap Refresh Device Registration to issue a fresh subscription for this phone.',
          variant: 'destructive',
        });
      } else if (res.localShown) {
        toast({
          title: 'Phone notification displayed',
          description: res.webPushConfigured
            ? res.vapidKeyPairValid
              ? 'Live phone bar & in-app alerts are working! Tap Refresh Device Registration to also link background delivery.'
              : 'Live phone bar & in-app alerts are working! (Closed-app background push needs matching VAPID keys in Secrets.)'
            : 'Live phone bar & in-app alerts are working! Add VAPID keys in Secrets if you also want closed-app push.',
        });
      } else {
        toast({
          title: 'Could not trigger test alert',
          description:
            isIOS && !isInstalled
              ? 'Add DVHIDEOUT to your iPhone Home Screen and grant notification permission first.'
              : 'Ensure notification permission is allowed on this site address.',
          variant: 'destructive',
        });
      }
    } finally {
      setTestingPush(false);
    }
  };

  const handleUpdateAndRecheckApp = async () => {
    if (!isOwner) return;
    setUpdatingApp(true);
    try {
      if (typeof window !== 'undefined') {
        if ('caches' in window) {
          const keys = await caches.keys().catch(() => []);
          await Promise.all(
            keys
              .filter((k) => k.includes('pages') || k.includes('static'))
              .map((k) => caches.delete(k).catch(() => {}))
          );
        }
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration('/').catch(() => null);
          if (reg) {
            await reg.update().catch(() => {});
          }
        }
      }
      const cfg = await fetchPushServerConfig();
      setServerConfig(cfg);
      if (cfg.webPushConfigured && cfg.vapidKeyPairValid !== false) {
        toast({
          title: `DVHIDEOUT ${APP_VERSION_LABEL} synced`,
          description: 'VAPID keys are active and ready for closed-app notifications.',
        });
      } else {
        toast({
          title: 'Server config refreshed',
          description: cfg.isVercelHost
            ? 'This Vercel deployment is missing VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY in Vercel Environment Variables (Production).'
            : 'If this is a previously shared/published app link, re-share or redeploy after saving Secrets.',
        });
      }
    } finally {
      setUpdatingApp(false);
    }
  };

  const permissionLabel =
    notificationPermission === 'granted'
      ? 'Granted'
      : embedded
        ? 'Preview Frame'
        : notificationPermission === 'denied'
          ? 'Blocked'
          : 'Not enabled';

  return (
    <div className="w-full min-w-0 max-w-2xl lg:max-w-4xl mx-auto space-y-6 sm:space-y-8 py-6 sm:py-8 px-3.5 sm:px-6 pb-28 md:pb-14">
      <header className="min-w-0">
        <Button variant="ghost" onClick={() => router.push('/settings')} className="mb-2 -ml-2">
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to Settings
        </Button>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl sm:text-3xl font-headline font-bold text-primary flex items-center gap-2.5 sm:gap-3">
            <Bell className="h-7 w-7 sm:h-8 sm:w-8 shrink-0" /> Notification Settings
          </h1>
          <Badge variant="outline" className="rounded-lg font-semibold text-xs">
            {APP_VERSION_LABEL}
          </Badge>
          {isOwner && (
            <Badge className="rounded-lg bg-primary text-primary-foreground font-semibold text-xs gap-1">
              <Crown className="h-3.5 w-3.5" />
              <span>Owner Controls</span>
            </Badge>
          )}
          {isPremium && (
            <Badge className="rounded-lg bg-amber-500/15 text-amber-500 border border-amber-500/30 font-semibold text-xs gap-1">
              <Crown className="h-3.5 w-3.5" />
              <span>Premium Priority</span>
            </Badge>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {isOwner
            ? 'Manage device push diagnostics, automated alert wording, and email preferences.'
            : isPremium
              ? 'Manage your Premium priority lock-screen alerts, app installation, and email preferences.'
              : 'Manage phone lock-screen alerts, app installation, and email preferences.'}
        </p>
      </header>

      <Card className="overflow-hidden">
        <CardHeader className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
              <Smartphone className="h-5 w-5 text-primary shrink-0" />
              <span>
                {isPremium
                  ? 'Priority Phone & Push Notifications'
                  : 'Phone & Push Notifications'}
              </span>
            </CardTitle>
            <Badge
              variant={notificationPermission === 'granted' ? 'default' : 'secondary'}
              className="rounded-lg font-medium"
            >
              {permissionLabel}
            </Badge>
          </div>
          <CardDescription>
            {isPremium
              ? 'Priority delivery for Hideout drops, new chapters, reader letters, and VIP messages.'
              : 'Receive instant alerts on your phone for new direct messages, chapters, mentions, and letters.'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {isPremium && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex items-start gap-3">
              <Sparkles className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-xs sm:text-sm">
                <p className="font-semibold text-foreground">Premium Priority Push Enabled</p>
                <p className="text-muted-foreground">
                  Your account is queued in the fast-lane alert tier for Hideout broadcasts, chapter drops, and messages.
                </p>
              </div>
            </div>
          )}

          {/* Device Status Grid (Server diagnostics shown strictly to Owner) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-border/60 bg-muted/30 p-3.5 space-y-1 min-w-0">
              <p className="text-xs font-medium text-muted-foreground">Phone &amp; In-App Delivery</p>
              <div className="flex items-center gap-2 text-sm font-semibold">
                {thisDeviceStatus?.syncedWithAccount ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    <span>This device registered for background push</span>
                  </>
                ) : hasDevicePushSubscription && notificationPermission === 'granted' ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    <span>
                      {isOwner
                        ? `Account linked (${user.pushSubscriptions?.length || 0} device${
                            (user.pushSubscriptions?.length || 0) === 1 ? '' : 's'
                          })`
                        : 'Subscribed on account'}
                    </span>
                  </>
                ) : notificationPermission === 'granted' ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    <span>Active (In-App &amp; Phone Bar)</span>
                  </>
                ) : (
                  <>
                    <BellRing className="h-4 w-4 text-amber-500 shrink-0" />
                    <span>Not enabled yet</span>
                  </>
                )}
              </div>
            </div>

            {isOwner ? (
              <div className="rounded-xl border border-border/60 bg-muted/30 p-3.5 space-y-1 min-w-0">
                <p className="text-xs font-medium text-muted-foreground">Closed-App Background Push</p>
                <div className="flex items-center gap-2 text-sm font-semibold">
                  {loadingConfig ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground shrink-0" />
                      <span>Checking server...</span>
                    </>
                  ) : serverConfig?.configLoaded === false ? (
                    <>
                      <ShieldAlert className="h-4 w-4 text-amber-500 shrink-0" />
                      <span>Check timed out (retry)</span>
                    </>
                  ) : serverConfig?.webPushConfigured && serverConfig?.vapidKeyPairValid !== false ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                      <span>
                        {serverConfig.fcmConfigured
                          ? 'Active (VAPID + FCM ready)'
                          : 'Active (VAPID ready)'}
                      </span>
                    </>
                  ) : serverConfig?.fcmConfigured ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                      <span>Active (FCM ready)</span>
                    </>
                  ) : serverConfig?.webPushConfigured && serverConfig?.vapidKeyPairValid === false ? (
                    <>
                      <ShieldAlert className="h-4 w-4 text-destructive shrink-0" />
                      <span>VAPID key mismatch</span>
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-4 w-4 text-amber-500 shrink-0" />
                      <span>VAPID keys pending</span>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-border/60 bg-muted/30 p-3.5 space-y-1 min-w-0">
                <p className="text-xs font-medium text-muted-foreground">
                  {isPremium ? 'Alert Priority Tier' : 'Alert Channel'}
                </p>
                <div className="flex items-center gap-2 text-sm font-semibold">
                  {isPremium ? (
                    <>
                      <Crown className="h-4 w-4 text-amber-500 shrink-0" />
                      <span>Priority Instant Push</span>
                    </>
                  ) : notificationPermission === 'granted' ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                      <span>Standard Phone Alerts</span>
                    </>
                  ) : (
                    <>
                      <Bell className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span>Standard Reader Alerts</span>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {isOwner && !loadingConfig && serverConfig?.webPushConfigured && serverConfig?.vapidKeyPairValid === false && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs sm:text-sm text-destructive space-y-1">
              <p className="font-semibold">VAPID Public and Private keys do not match</p>
              <p className="opacity-90">
                Run <code>npx web-push generate-vapid-keys</code> once and update both{' '}
                <code>VAPID_PUBLIC_KEY</code> and <code>VAPID_PRIVATE_KEY</code> in Secrets from the
                same pair, then tap Refresh Device Registration.
              </p>
            </div>
          )}

          {embedded && notificationPermission !== 'granted' && (
            <div className="rounded-xl border border-primary/30 bg-primary/10 p-3.5 sm:p-4 space-y-3 text-xs sm:text-sm">
              <div className="space-y-1">
                <p className="font-semibold text-foreground">
                  Why it shows blocked here: Preview Frame Restriction
                </p>
                <p className="text-muted-foreground leading-relaxed">
                  Even when phone and site notifications are allowed, browsers automatically block
                  notification prompts inside embedded preview windows. Open DVHIDEOUT directly in
                  Chrome or Safari on your phone to grant notifications and install it.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild size="sm" className="min-h-[40px] rounded-xl gap-2">
                  <a href={directUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-4 w-4" />
                    <span>Open in Phone Browser</span>
                  </a>
                </Button>
                <Button asChild size="sm" variant="outline" className="min-h-[40px] rounded-xl gap-2">
                  <a href={CANONICAL_APP_URL} target="_blank" rel="noopener noreferrer">
                    <PlusSquare className="h-4 w-4" />
                    <span>Add to Homescreen</span>
                  </a>
                </Button>
              </div>
            </div>
          )}

          {inAppBrowser && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs sm:text-sm space-y-1">
              <p className="font-semibold text-foreground">In-app browser detected</p>
              <p className="text-muted-foreground">
                In-app browsers (Messenger, Instagram, Facebook, TikTok) block push alerts. Open this
                page in Chrome or Safari instead.
              </p>
            </div>
          )}

          {!embedded && notificationPermission === 'denied' && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs sm:text-sm text-destructive space-y-1.5">
              <p className="font-semibold">
                This exact website address is currently set to Blocked in your browser
              </p>
              <p className="opacity-90 leading-relaxed">
                Even if phone OS notifications are enabled, check Chrome/Safari permissions for this
                exact site URL (tap the tune/lock icon in the address bar → Permissions → Notifications
                → Allow), then tap Re-check &amp; Enable below.
              </p>
            </div>
          )}

          {isIOS && !isInstalled && !embedded && (
            <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 space-y-2">
              <p className="text-xs sm:text-sm font-semibold text-foreground">
                iPhone / iPad step required
              </p>
              <p className="text-xs text-muted-foreground">
                Safari requires adding DVHIDEOUT to your Home Screen before iOS can deliver lock-screen
                notifications.
              </p>
              <PWAInstallButton compact showFallbackInfo />
            </div>
          )}

          {isOwner &&
            !loadingConfig &&
            serverConfig?.configLoaded !== false &&
            !serverConfig?.webPushConfigured &&
            !serverConfig?.fcmConfigured && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 text-xs text-muted-foreground space-y-2">
              <p className="font-semibold text-foreground">Background push setup note</p>
              <p>
                Open-app and service-worker alerts are active right now. This host (
                <code>{typeof window !== 'undefined' ? window.location.host : 'server'}</code>) is
                still missing server push keys:
              </p>
              <div className="flex flex-wrap gap-2 pt-0.5">
                <span className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background/60 px-2 py-0.5 font-mono text-[11px]">
                  VAPID_PUBLIC_KEY: {serverConfig?.hasVapidPublicKey ? 'Set' : 'Missing'}
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background/60 px-2 py-0.5 font-mono text-[11px]">
                  VAPID_PRIVATE_KEY: {serverConfig?.hasVapidPrivateKey ? 'Set' : 'Missing'}
                </span>
              </div>
              <p>
                {serverConfig?.isVercelHost
                  ? 'Secrets saved in AI Studio do not automatically sync to Vercel. Add VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in Vercel → Project Settings → Environment Variables (Production) and trigger a Redeploy.'
                  : 'Add VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in this host’s Environment Variables / Secrets and redeploy or restart.'}
              </p>
            </div>
          )}

          {/* Role-Specific Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            {isOwner ? (
              <>
                {notificationPermission !== 'granted' ? (
                  <Button
                    type="button"
                    onClick={handleEnableOrRefresh}
                    disabled={authLoading}
                    className="min-h-[44px] rounded-xl gap-2"
                  >
                    {authLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : notificationPermission === 'denied' ? (
                      <RefreshCw className="h-4 w-4" />
                    ) : (
                      <BellRing className="h-4 w-4" />
                    )}
                    <span>
                      {notificationPermission === 'denied'
                        ? 'Re-check & Enable Phone Notifications'
                        : 'Enable Phone Notifications'}
                    </span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleEnableOrRefresh}
                    disabled={authLoading}
                    className="min-h-[44px] rounded-xl gap-2"
                  >
                    {authLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <RefreshCw className="h-4 w-4" />
                    )}
                    <span>Refresh Device Registration</span>
                  </Button>
                )}

                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleSendTest}
                  disabled={testingPush || testingDelayedPush}
                  className="min-h-[44px] rounded-xl gap-2"
                >
                  {testingPush ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span>Send Test Phone Notification</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSendDelayedBackgroundTest}
                  disabled={testingPush || testingDelayedPush}
                  className="min-h-[44px] rounded-xl gap-2"
                >
                  {testingDelayedPush ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Timer className="h-4 w-4" />
                  )}
                  <span>
                    {testingDelayedPush ? 'Close App Now (5s)...' : 'Test Closed-App Push (5s)'}
                  </span>
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleUpdateAndRecheckApp}
                  disabled={updatingApp}
                  className="min-h-[44px] rounded-xl gap-2"
                >
                  {updatingApp ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  <span>Sync {APP_VERSION_LABEL}</span>
                </Button>
              </>
            ) : (
              <>
                {notificationPermission !== 'granted' ? (
                  <Button
                    type="button"
                    onClick={handleEnableOrRefresh}
                    disabled={authLoading}
                    className={
                      isPremium
                        ? 'min-h-[44px] rounded-xl gap-2 bg-amber-500 text-black hover:bg-amber-400 font-semibold'
                        : 'min-h-[44px] rounded-xl gap-2'
                    }
                  >
                    {authLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : notificationPermission === 'denied' ? (
                      <RefreshCw className="h-4 w-4" />
                    ) : isPremium ? (
                      <Crown className="h-4 w-4" />
                    ) : (
                      <BellRing className="h-4 w-4" />
                    )}
                    <span>
                      {notificationPermission === 'denied'
                        ? isPremium
                          ? 'Re-check & Enable Priority Alerts'
                          : 'Re-check & Enable Phone Notifications'
                        : isPremium
                          ? 'Activate Priority Phone Alerts'
                          : 'Enable Phone Notifications'}
                    </span>
                  </Button>
                ) : (
                  <div
                    className={
                      isPremium
                        ? 'inline-flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-amber-500'
                        : 'inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-emerald-600 dark:text-emerald-400'
                    }
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      {isPremium ? 'Priority Phone Alerts Active' : 'Phone Notifications Active'}
                    </span>
                  </div>
                )}
              </>
            )}

            {isInstalled && (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Installed on Home Screen</span>
              </div>
            )}
          </div>

          {!isInstalled && (
            <div className="rounded-2xl border border-border/60 bg-muted/30 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative h-12 w-12 rounded-2xl overflow-hidden bg-white border border-border/50 shadow-sm shrink-0">
                  <Image
                    src="/assets/aistudio/file_00000000f1cc8209a173e1657e0429d8_1435cabf.png"
                    alt="DVHIDEOUT Home Screen Logo"
                    fill
                    className="object-contain p-1"
                    unoptimized
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">
                    Add DVHIDEOUT to Home Screen
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Install the phone app directly to your Home Screen for one-tap launch and push alerts.
                  </p>
                </div>
              </div>
              <PWAInstallButton
                compact
                showFallbackInfo
                label="Add to Homescreen"
                className="shrink-0"
              />
            </div>
          )}

          {isOwner && isNativeCapacitor && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-muted-foreground space-y-1">
              <p className="font-semibold text-foreground">Android WebView APK Notice</p>
              <p>
                Android pauses WebView background workers when an APK is closed. For reliable closed-app wake-up alerts on Android without opening the app, install DVHIDEOUT as a Chrome PWA (<strong>Install App</strong> above) from a host with active VAPID keys.
              </p>
            </div>
          )}

          {isOwner && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-primary shrink-0" />
                  <span>Notification Admin</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Edit automatic push titles, alert wording, and active notification triggers shown to users.
                </p>
              </div>
              <Button asChild className="min-h-[42px] rounded-xl gap-2 shrink-0">
                <Link href="/admin/notifications">
                  <SlidersHorizontal className="h-4 w-4" />
                  <span>Notification Admin</span>
                </Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {isOwner && fcmToken && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">Firebase Cloud Messaging Token</CardTitle>
            <CardDescription>
              Active FCM device token registered for push delivery.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label htmlFor="fcm-token">Current Device Token</Label>
              <div className="flex gap-2 min-w-0 mt-1">
                <Input id="fcm-token" value={fcmToken} readOnly className="min-w-0 flex-1 text-xs" />
                <Button variant="outline" onClick={copyToClipboard} className="shrink-0">
                  Copy
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-5 w-5 text-primary" />
                Email Notifications
              </CardTitle>
              <CardDescription>Receive real-time emails for important updates you might have missed.</CardDescription>
            </div>
            {emailConfigured !== null && (
              <Badge
                variant="outline"
                className={
                  emailConfigured
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                }
              >
                {emailConfigured ? 'Live' : 'Setup needed'}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {emailConfigured === false && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-foreground leading-relaxed">
              Live email delivery is waiting for server setup. Add your email sending key (<code>RESEND_API_KEY</code> and optional <code>EMAIL_FROM</code>) in your hosting environment to activate instant email alerts.
            </div>
          )}
          <div className="flex items-center justify-between gap-4 p-2 rounded-lg">
            <Label htmlFor="email-followers" className="font-normal">
              New Circle Members
            </Label>
            <Switch
              id="email-followers"
              checked={user?.notificationSettings?.emailOnNewFollower ?? true}
              onCheckedChange={(checked) => handleSettingChange('emailOnNewFollower', checked)}
            />
          </div>
          <Separator />
          <div className="flex items-center justify-between gap-4 p-2 rounded-lg">
            <Label htmlFor="email-comments" className="font-normal">
              Comments and Replies
            </Label>
            <Switch
              id="email-comments"
              checked={user?.notificationSettings?.emailOnCommentReply ?? true}
              onCheckedChange={(checked) => handleSettingChange('emailOnCommentReply', checked)}
            />
          </div>
          <Separator />
          <div className="flex items-center justify-between gap-4 p-2 rounded-lg">
            <Label htmlFor="email-letters" className="font-normal">
              New Letters &amp; Responses
            </Label>
            <Switch
              id="email-letters"
              checked={user?.notificationSettings?.emailOnNewLetter ?? true}
              onCheckedChange={(checked) => handleSettingChange('emailOnNewLetter', checked)}
            />
          </div>
          <Separator />
          <div className="flex items-center justify-between gap-4 p-2 rounded-lg">
            <Label htmlFor="email-announcements" className="font-normal">
              News and Announcements
            </Label>
            <Switch
              id="email-announcements"
              checked={user?.notificationSettings?.emailOnNews ?? false}
              onCheckedChange={(checked) => handleSettingChange('emailOnNews', checked)}
            />
          </div>
          <Separator />
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-muted-foreground min-w-0 truncate">
              Alerts go to: <span className="font-semibold text-foreground">{user?.email || 'No email set'}</span>
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleSendTestEmail}
              disabled={sendingTestEmail || !user?.email}
              className="rounded-full font-bold text-xs gap-1.5"
            >
              {sendingTestEmail ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Send Test Email
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
