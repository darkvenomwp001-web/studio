'use client';

import { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import {
  fetchPushServerConfig,
  sendSelfTestPush,
  type PushServerConfig,
} from '@/lib/push-client';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';

export default function NotificationsSettingsPage() {
  const {
    user,
    loading,
    enablePushNotifications,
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
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [testingPush, setTestingPush] = useState(false);

  useEffect(() => {
    let active = true;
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
  }, []);

  if (loading || !user) {
    return (
      <div className="flex justify-center items-center min-h-[calc(100vh-12rem)]">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  const copyToClipboard = () => {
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
    const result = await enablePushNotifications();
    const cfg = await fetchPushServerConfig();
    setServerConfig(cfg);
    if (result && !result.ok && result.reason === 'ios_install_required') {
      toast({
        title: 'Add to Home Screen first',
        description:
          'On iPhone/iPad, tap Share -> Add to Home Screen, then open DVHIDEOUT from your Home Screen.',
      });
    }
  };

  const handleSendTest = async () => {
    if (notificationPermission === 'denied') {
      toast({
        title: 'Notifications are blocked',
        description: 'Allow notifications for this site in your phone or browser settings first.',
        variant: 'destructive',
      });
      return;
    }

    setTestingPush(true);
    try {
      if (notificationPermission === 'default') {
        await enablePushNotifications();
      }

      const res = await sendSelfTestPush(user.avatarUrl);
      if (res.remoteSentCount > 0) {
        toast({
          title: 'Phone push sent',
          description: `Delivered across ${res.remoteSentCount} registered device${
            res.remoteSentCount === 1 ? '' : 's'
          }.`,
        });
      } else if (res.localShown) {
        toast({
          title: 'Device test displayed',
          description: res.webPushConfigured
            ? 'Shown via your active service worker.'
            : 'Shown via your browser service worker. Add VAPID keys in Secrets for closed-app delivery.',
        });
      } else {
        toast({
          title: 'Could not trigger test alert',
          description:
            isIOS && !isInstalled
              ? 'Add DVHIDEOUT to your iPhone Home Screen and grant notification permission first.'
              : 'Ensure notification permission is allowed on this device.',
          variant: 'destructive',
        });
      }
    } finally {
      setTestingPush(false);
    }
  };

  const permissionLabel =
    notificationPermission === 'granted'
      ? 'Granted'
      : notificationPermission === 'denied'
        ? 'Blocked'
        : 'Not enabled';

  return (
    <div className="w-full min-w-0 max-w-2xl mx-auto space-y-6 sm:space-y-8 py-6 sm:py-8 px-3.5 sm:px-6 pb-28">
      <header className="min-w-0">
        <Button variant="ghost" onClick={() => router.push('/settings')} className="mb-2 -ml-2">
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to Settings
        </Button>
        <h1 className="text-2xl sm:text-3xl font-headline font-bold text-primary flex items-center gap-2.5 sm:gap-3">
          <Bell className="h-7 w-7 sm:h-8 sm:w-8 shrink-0" /> Notification Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage phone lock-screen alerts, app installation, and email preferences.
        </p>
      </header>

      <Card className="overflow-hidden">
        <CardHeader className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
              <Smartphone className="h-5 w-5 text-primary shrink-0" />
              Phone &amp; Push Notifications
            </CardTitle>
            <Badge
              variant={notificationPermission === 'granted' ? 'default' : 'secondary'}
              className="rounded-lg font-medium"
            >
              {permissionLabel}
            </Badge>
          </div>
          <CardDescription>
            Receive instant alerts on your phone for new direct messages, chapters, mentions, and letters.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Device & Server Status Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-border/60 bg-muted/30 p-3.5 space-y-1 min-w-0">
              <p className="text-xs font-medium text-muted-foreground">Device Registration</p>
              <div className="flex items-center gap-2 text-sm font-semibold">
                {hasDevicePushSubscription ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    <span>Subscribed on account</span>
                  </>
                ) : (
                  <>
                    <BellRing className="h-4 w-4 text-amber-500 shrink-0" />
                    <span>Not registered yet</span>
                  </>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-border/60 bg-muted/30 p-3.5 space-y-1 min-w-0">
              <p className="text-xs font-medium text-muted-foreground">Closed-App Background Push</p>
              <div className="flex items-center gap-2 text-sm font-semibold">
                {loadingConfig ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground shrink-0" />
                    <span>Checking server...</span>
                  </>
                ) : serverConfig?.webPushConfigured ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    <span>Active (VAPID ready)</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="h-4 w-4 text-amber-500 shrink-0" />
                    <span>VAPID keys pending</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {notificationPermission === 'denied' && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-xs sm:text-sm text-destructive">
              Notifications are currently blocked by your browser or phone settings. Open Site Settings in
              your browser address bar or phone app settings and set Notifications to Allow.
            </div>
          )}

          {isIOS && !isInstalled && (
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

          {!loadingConfig && serverConfig && !serverConfig.webPushConfigured && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 text-xs text-muted-foreground space-y-1">
              <p className="font-semibold text-foreground">Background push setup note</p>
              <p>
                Open-app and service-worker alerts are active right now. To wake devices when the app is
                fully closed, add <code>VAPID_PUBLIC_KEY</code> and <code>VAPID_PRIVATE_KEY</code>{' '}
                (generated with <code>npx web-push generate-vapid-keys</code>) to your environment Secrets.
              </p>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            {notificationPermission !== 'granted' ? (
              <Button
                type="button"
                onClick={handleEnableOrRefresh}
                disabled={authLoading}
                className="min-h-[44px] rounded-xl gap-2"
              >
                {authLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <BellRing className="h-4 w-4" />
                )}
                <span>Enable Phone Notifications</span>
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
              disabled={testingPush}
              className="min-h-[44px] rounded-xl gap-2"
            >
              {testingPush ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>Send Test Phone Notification</span>
            </Button>

            {isInstalled ? (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Installed on Home Screen</span>
              </div>
            ) : (
              !(isIOS && !isInstalled) && <PWAInstallButton showFallbackInfo />
            )}
          </div>
        </CardContent>
      </Card>

      {fcmToken && (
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
          <CardTitle>Email Notifications</CardTitle>
          <CardDescription>Receive emails for important updates you might have missed.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4 p-2 rounded-lg">
            <Label htmlFor="email-followers" className="font-normal">
              New Followers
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
        </CardContent>
      </Card>
    </div>
  );
}
