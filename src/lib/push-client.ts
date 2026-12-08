'use client';

import { auth, db, getMessagingInstance } from '@/lib/firebase';
import { getToken } from 'firebase/messaging';
import { doc, getDoc, setDoc, updateDoc, arrayUnion } from 'firebase/firestore';
import type { PushSubscriptionRecord } from '@/types';
import { APP_VERSION } from '@/lib/app-version';

export interface PushServerConfig {
  appVersion?: string;
  webPushConfigured: boolean;
  vapidKeyPairValid?: boolean;
  fcmConfigured: boolean;
  adminSdkConfigured?: boolean;
  hasVapidPublicKey?: boolean;
  hasVapidPrivateKey?: boolean;
  hasFcmVapidKey?: boolean;
  isVercelHost?: boolean;
  vapidPublicKey: string | null;
  fcmVapidKey?: string | null;
  configLoaded?: boolean;
}

export type RegisterPushReason =
  | 'unsupported'
  | 'insecure_context'
  | 'embedded_iframe'
  | 'in_app_browser'
  | 'ios_install_required'
  | 'permission_denied'
  | 'permission_dismissed'
  | 'subscribe_failed'
  | 'invalid_vapid_pair'
  | 'no_server_vapid'
  | 'subscribed';

export interface RegisterPushResult {
  ok: boolean;
  permission: NotificationPermission;
  reason?: RegisterPushReason;
  errorMessage?: string;
  webPushConfigured?: boolean;
  vapidKeyPairValid?: boolean;
  hasSubscription?: boolean;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function getOrCreatePushDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  const key = 'dvhideout_push_device_id';
  try {
    const existing = window.localStorage.getItem(key);
    if (existing && existing.length >= 8) return existing;
    const next =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(key, next);
    return next;
  } catch {
    return `dev_${navigator.userAgent.length}`;
  }
}

export function isIOSDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase()) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)
  );
}

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function isEmbeddedFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isInAppBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  return /FBAN|FBAV|Instagram|Line\/|MicroMessenger|TikTok|Snapchat|; wv\)/i.test(ua);
}

export async function getEffectiveNotificationPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'default';
  }
  let permission = Notification.permission;
  if ('permissions' in navigator && typeof navigator.permissions?.query === 'function') {
    try {
      const status = await navigator.permissions.query({
        name: 'notifications' as PermissionName,
      });
      if (status.state === 'granted') permission = 'granted';
      else if (status.state === 'prompt' && permission === 'default') permission = 'default';
      else if (status.state === 'denied') permission = 'denied';
    } catch {
      // Some browsers (including iOS Safari PWAs) reject permissions.query for 'notifications'
    }
  }
  return permission;
}

export async function fetchPushServerConfig(): Promise<PushServerConfig> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(
        `/api/push/config?v=${encodeURIComponent(APP_VERSION)}&t=${Date.now()}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = await res.json();
        return {
          ...data,
          configLoaded: true,
        };
      }
    } catch {
      // retry once on transient compile/network error
    }
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  return {
    appVersion: APP_VERSION,
    webPushConfigured: false,
    vapidKeyPairValid: false,
    fcmConfigured: false,
    adminSdkConfigured: false,
    vapidPublicKey: null,
    fcmVapidKey: null,
    configLoaded: false,
  };
}

async function getActiveMainServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
    for (const r of regs) {
      if (
        r.active?.scriptURL?.includes('firebase-messaging-sw.js') ||
        r.scope.includes('firebase-cloud-messaging-push-scope')
      ) {
        await r.unregister().catch(() => {});
      }
    }

    let reg = await navigator.serviceWorker.getRegistration('/').catch(() => undefined);
    if (!reg || !reg.active?.scriptURL?.includes('/sw.js')) {
      reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    }

    if (!reg.active) {
      await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(resolve, 4000)),
      ]);
      reg = (await navigator.serviceWorker.getRegistration('/').catch(() => undefined)) || reg;
    }
    return reg || null;
  } catch {
    return null;
  }
}

export async function getThisDevicePushStatus(
  accountSubscriptions?: PushSubscriptionRecord[]
): Promise<{
  supported: boolean;
  hasLocalPushSubscription: boolean;
  syncedWithAccount: boolean;
  endpoint: string | null;
}> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return {
      supported: false,
      hasLocalPushSubscription: false,
      syncedWithAccount: false,
      endpoint: null,
    };
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (!sub?.endpoint) {
      return {
        supported: true,
        hasLocalPushSubscription: false,
        syncedWithAccount: false,
        endpoint: null,
      };
    }
    const synced = Array.isArray(accountSubscriptions)
      ? accountSubscriptions.some((s) => s?.endpoint === sub.endpoint)
      : false;
    return {
      supported: true,
      hasLocalPushSubscription: true,
      syncedWithAccount: synced,
      endpoint: sub.endpoint,
    };
  } catch {
    return {
      supported: true,
      hasLocalPushSubscription: false,
      syncedWithAccount: false,
      endpoint: null,
    };
  }
}

/**
 * Displays a notification safely through the active Service Worker.
 * Required on Android Chrome & mobile PWAs where `new Notification()` throws an error.
 */
export async function showServiceWorkerNotification(payload: {
  title: string;
  body: string;
  icon?: string;
  url?: string;
  tag?: string;
}): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const safeIcon =
    payload.icon && !payload.icon.includes('placehold.co')
      ? payload.icon
      : '/pwa-192x192.png';

  const capacitorLocal = (window as any).Capacitor?.Plugins?.LocalNotifications;
  if ((window as any).Capacitor?.isNativePlatform?.() && capacitorLocal) {
    try {
      const perm = await capacitorLocal.checkPermissions?.();
      if (perm?.display !== 'granted') {
        await capacitorLocal.requestPermissions?.();
      }
      await capacitorLocal.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 2147483000),
            title: payload.title || 'DVHIDEOUT',
            body: payload.body || '',
            extra: { url: payload.url || '/notifications' },
          },
        ],
      });
      return true;
    } catch {
      // Fallback to Web Notification / SW below
    }
  }

  if (!('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  try {
    const reg = await getActiveMainServiceWorker();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(payload.title || 'DVHIDEOUT', {
        body: payload.body || '',
        icon: safeIcon,
        badge: '/badge-72x72.png',
        tag: payload.tag || 'dvhideout-alert',
        renotify: true,
        vibrate: [110, 50, 110],
        data: { url: payload.url || '/notifications' },
      } as NotificationOptions);
      return true;
    }

    if (reg?.active) {
      reg.active.postMessage({
        type: 'SHOW_NOTIFICATION',
        payload: {
          title: payload.title || 'DVHIDEOUT',
          body: payload.body || '',
          icon: safeIcon,
          url: payload.url || '/notifications',
          tag: payload.tag || 'dvhideout-alert',
        },
      });
      return true;
    }
  } catch {
    // Fallback below for desktop browsers without active SW
  }

  try {
    new Notification(payload.title || 'DVHIDEOUT', {
      body: payload.body || '',
      icon: safeIcon,
    });
    return true;
  } catch {
    return false;
  }
}

async function pruneExpiredEndpoints(userId: string, expiredEndpoints: string[]): Promise<void> {
  if (!db || !userId || !expiredEndpoints.length) return;
  try {
    const expiredSet = new Set(expiredEndpoints);
    const userRef = doc(db, 'users', userId);
    const snap = await getDoc(userRef);
    if (!snap.exists()) return;
    const existing: PushSubscriptionRecord[] = Array.isArray(snap.data()?.pushSubscriptions)
      ? snap.data()!.pushSubscriptions
      : [];
    const cleaned = existing.filter((s) => !expiredSet.has(s.endpoint));
    if (cleaned.length !== existing.length) {
      await updateDoc(userRef, { pushSubscriptions: cleaned });
    }
  } catch {
    // non-fatal cleanup
  }
}

export async function registerDeviceForPush(
  userId: string,
  options?: { silent?: boolean; forceResubscribe?: boolean }
): Promise<RegisterPushResult> {
  if (typeof window === 'undefined') {
    return { ok: false, permission: 'default', reason: 'unsupported' };
  }

  if (!window.isSecureContext) {
    return { ok: false, permission: 'default', reason: 'insecure_context' };
  }

  if (isInAppBrowser() && !options?.silent) {
    return {
      ok: false,
      permission: 'Notification' in window ? Notification.permission : 'denied',
      reason: 'in_app_browser',
    };
  }

  if (isEmbeddedFrame() && (!('Notification' in window) || Notification.permission !== 'granted')) {
    return {
      ok: false,
      permission: 'Notification' in window ? Notification.permission : 'denied',
      reason: 'embedded_iframe',
    };
  }

  if (!('Notification' in window)) {
    if (isIOSDevice() && !isStandalonePWA() && !options?.silent) {
      return { ok: false, permission: 'default', reason: 'ios_install_required' };
    }
    return { ok: false, permission: 'default', reason: 'unsupported' };
  }

  if (isIOSDevice() && !isStandalonePWA() && !options?.silent) {
    return {
      ok: false,
      permission: Notification.permission,
      reason: 'ios_install_required',
    };
  }

  let permission = await getEffectiveNotificationPermission();

  if (!options?.silent) {
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    } else if (permission === 'denied') {
      try {
        const retried = await Notification.requestPermission();
        if (retried) permission = retried;
      } catch {
        // ignore if requestPermission rejects in restricted contexts
      }
    }
  } else if (permission !== 'granted') {
    return { ok: false, permission, reason: 'permission_dismissed' };
  }

  if (permission === 'denied') {
    if (isEmbeddedFrame()) {
      return { ok: false, permission, reason: 'embedded_iframe' };
    }
    return { ok: false, permission, reason: 'permission_denied' };
  }
  if (permission !== 'granted') {
    return { ok: false, permission, reason: 'permission_dismissed' };
  }

  const config = await fetchPushServerConfig();

  let hasSubscription = false;
  let subscribeError: string | undefined;

  let activeSwReg: ServiceWorkerRegistration | null = null;

  // 1. Standard Web Push API (Android Chrome, iOS 16.4+ PWA, Desktop)
  if (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    config.vapidPublicKey &&
    config.vapidKeyPairValid !== false
  ) {
    try {
      activeSwReg = await getActiveMainServiceWorker();
      if (!activeSwReg) {
        throw new Error('Service Worker did not activate in time.');
      }

      const desiredKey = urlBase64ToUint8Array(config.vapidPublicKey);
      let subscription = await activeSwReg.pushManager.getSubscription();
      const removedEndpoints = new Set<string>();

      if (options?.forceResubscribe && subscription) {
        removedEndpoints.add(subscription.endpoint);
        await subscription.unsubscribe().catch(() => {});
        subscription = null;
      } else if (subscription?.options?.applicationServerKey) {
        const existingKey = new Uint8Array(subscription.options.applicationServerKey);
        if (!uint8ArraysEqual(existingKey, desiredKey)) {
          removedEndpoints.add(subscription.endpoint);
          await subscription.unsubscribe().catch(() => {});
          subscription = null;
        }
      }

      if (!subscription) {
        try {
          subscription = await activeSwReg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: desiredKey as BufferSource,
          });
        } catch (err: any) {
          if (err?.name === 'InvalidStateError') {
            const stale = await activeSwReg.pushManager.getSubscription();
            if (stale) {
              removedEndpoints.add(stale.endpoint);
              await stale.unsubscribe().catch(() => {});
            }
            subscription = await activeSwReg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: desiredKey as BufferSource,
            });
          } else {
            throw err;
          }
        }
      }

      const jsonSub = subscription.toJSON();
      if (jsonSub.endpoint && jsonSub.keys?.p256dh && jsonSub.keys?.auth && db) {
        const deviceId = getOrCreatePushDeviceId();
        const subRecord: PushSubscriptionRecord = {
          endpoint: jsonSub.endpoint,
          keys: {
            p256dh: jsonSub.keys.p256dh,
            auth: jsonSub.keys.auth,
          },
          deviceId,
          userAgent: navigator.userAgent.slice(0, 180),
          createdAt: new Date().toISOString(),
        };

        const userRef = doc(db, 'users', userId);
        const userSnap = await getDoc(userRef);
        const existingSubs: PushSubscriptionRecord[] = Array.isArray(
          userSnap.data()?.pushSubscriptions
        )
          ? userSnap.data()!.pushSubscriptions
          : [];
        const latestExisting = existingSubs[existingSubs.length - 1];
        const hasSameDeviceStaleEntries = existingSubs.some(
          (s) =>
            removedEndpoints.has(s.endpoint) ||
            (s.deviceId && s.deviceId === deviceId && s.endpoint !== subRecord.endpoint)
        );
        const isAlreadyLatestMatch =
          !options?.forceResubscribe &&
          !hasSameDeviceStaleEntries &&
          latestExisting?.endpoint === subRecord.endpoint &&
          latestExisting?.deviceId === deviceId &&
          latestExisting?.keys?.p256dh === subRecord.keys.p256dh &&
          latestExisting?.keys?.auth === subRecord.keys.auth;

        if (!isAlreadyLatestMatch) {
          const filtered = existingSubs.filter(
            (s) =>
              s.endpoint !== subRecord.endpoint &&
              !removedEndpoints.has(s.endpoint) &&
              !(s.deviceId && s.deviceId === deviceId)
          );
          const updatedSubs = [...filtered.slice(-9), subRecord];

          if (userSnap.exists()) {
            await updateDoc(userRef, { pushSubscriptions: updatedSubs });
          }
        }

        const idToken = await auth?.currentUser?.getIdToken().catch(() => null);
        if (idToken) {
          await fetch('/api/push/subscribe', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ subscription: subRecord }),
          }).catch(() => {});
        }
        hasSubscription = true;
      }
    } catch (err: any) {
      subscribeError = err?.message || 'Push subscription failed on this device.';
      console.warn('Push registration error:', subscribeError);
    }
  }

  // 2. Firebase Cloud Messaging token registration (unified onto /sw.js, only counted when server FCM Admin SDK is configured)
  const fcmVapidKey = config.fcmVapidKey || process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
  if (fcmVapidKey && config.fcmConfigured) {
    try {
      const messaging = await getMessagingInstance();
      const swForFcm = activeSwReg || (await getActiveMainServiceWorker());
      if (messaging && db && swForFcm) {
        const token = await getToken(messaging, {
          vapidKey: fcmVapidKey,
          serviceWorkerRegistration: swForFcm,
        }).catch(() => null);
        if (token) {
          await updateDoc(doc(db, 'users', userId), { fcmTokens: arrayUnion(token) }).catch(
            () => {}
          );
          hasSubscription = true;
        }
      }
    } catch {
      // ignore optional FCM errors
    }
  }

  if (!hasSubscription && subscribeError && config.webPushConfigured) {
    return {
      ok: false,
      permission,
      reason: 'subscribe_failed',
      errorMessage: subscribeError,
      webPushConfigured: config.webPushConfigured,
      vapidKeyPairValid: config.vapidKeyPairValid,
      hasSubscription: false,
    };
  }

  return {
    ok: true,
    permission,
    reason:
      config.webPushConfigured && config.vapidKeyPairValid === false
        ? 'invalid_vapid_pair'
        : config.webPushConfigured
          ? 'subscribed'
          : 'no_server_vapid',
    webPushConfigured: config.webPushConfigured,
    vapidKeyPairValid: config.vapidKeyPairValid,
    hasSubscription,
  };
}

export async function sendRemotePush(payload: {
  recipientIds: string[];
  title: string;
  body: string;
  url?: string;
  tag?: string;
  icon?: string;
}): Promise<void> {
  if (typeof window === 'undefined' || !payload.recipientIds?.length) return;
  try {
    const idToken = await auth?.currentUser?.getIdToken().catch(() => null);
    if (!idToken) return;

    const res = await fetch('/api/push/send', {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      console.warn('Remote push API returned HTTP', res.status);
      return;
    }

    const result = await res.json().catch(() => null);
    if (result && result.failedCount > 0 && result.sentCount === 0 && result.failureReasons?.length) {
      console.warn('Remote push delivery failed:', result.failureReasons);
    }
  } catch (err) {
    console.warn('Remote push request error:', (err as Error)?.message);
  }
}

export async function sendSelfTestPush(
  fallbackIcon?: string,
  customPayload?: { title?: string; body?: string; url?: string; tag?: string; delayMs?: number }
): Promise<{
  remoteSentCount: number;
  failedCount: number;
  matchedSubscriptions: number;
  webPushConfigured: boolean;
  vapidKeyPairValid: boolean;
  failureReasons: string[];
  localShown: boolean;
}> {
  let remoteSentCount = 0;
  let failedCount = 0;
  let matchedSubscriptions = 0;
  let webPushConfigured = false;
  let vapidKeyPairValid = false;
  let failureReasons: string[] = [];

  try {
    const currentUser = auth?.currentUser;
    const idToken = await currentUser?.getIdToken().catch(() => null);
    if (idToken && currentUser?.uid) {
      const runServerTest = async () => {
        const res = await fetch('/api/push/test', {
          method: 'POST',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify(
            customPayload
              ? {
                  title: customPayload.title,
                  body: customPayload.body,
                  url: customPayload.url,
                  tag: customPayload.tag,
                  delayMs: customPayload.delayMs,
                  icon: fallbackIcon,
                }
              : {}
          ),
        });
        if (!res.ok) return null;
        return await res.json();
      };

      let data = await runServerTest();
      if (data) {
        if (Array.isArray(data?.expiredEndpoints) && data.expiredEndpoints.length > 0) {
          await pruneExpiredEndpoints(currentUser.uid, data.expiredEndpoints);
        }

        // Auto-heal: if server VAPID is valid and permission is granted, but no subscriptions
        // succeeded (e.g. stale keypair or unlinked browser), force-resubscribe and retry once.
        const needsAutoRecover =
          !customPayload?.delayMs &&
          (data?.sentCount || 0) === 0 &&
          Boolean(data?.webPushConfigured) &&
          Boolean(data?.vapidKeyPairValid) &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted' &&
          ((data?.matchedSubscriptions || 0) === 0 || (data?.failedCount || 0) > 0);

        if (needsAutoRecover) {
          const reReg = await registerDeviceForPush(currentUser.uid, {
            silent: true,
            forceResubscribe: (data?.failedCount || 0) > 0,
          }).catch(() => null);
          if (reReg?.hasSubscription) {
            const retriedData = await runServerTest();
            if (retriedData) {
              data = retriedData;
              if (
                Array.isArray(data?.expiredEndpoints) &&
                data.expiredEndpoints.length > 0
              ) {
                await pruneExpiredEndpoints(currentUser.uid, data.expiredEndpoints);
              }
            }
          }
        }

        remoteSentCount = data?.sentCount || 0;
        failedCount = data?.failedCount || 0;
        matchedSubscriptions = data?.matchedSubscriptions || 0;
        webPushConfigured = Boolean(data?.webPushConfigured);
        vapidKeyPairValid = Boolean(data?.vapidKeyPairValid);
        failureReasons = Array.isArray(data?.failureReasons) ? data.failureReasons : [];
      }
    }
  } catch {
    // ignore and trigger local SW test below
  }

  let localShown = false;
  if (remoteSentCount === 0 && !customPayload?.delayMs) {
    localShown = await showServiceWorkerNotification({
      title: customPayload?.title || 'DVHIDEOUT Phone Notification',
      body:
        customPayload?.body ||
        (webPushConfigured
          ? 'Local test alert shown. Check Settings -> Notifications if remote background delivery failed.'
          : 'Browser & PWA notifications work! Add VAPID keys in Secrets to receive pushes when the app is closed.'),
      icon: fallbackIcon || '/pwa-192x192.png',
      url: customPayload?.url || '/settings/notifications',
      tag: customPayload?.tag || 'dvhideout-test-local',
    });
  }

  return {
    remoteSentCount,
    failedCount,
    matchedSubscriptions,
    webPushConfigured,
    vapidKeyPairValid,
    failureReasons,
    localShown,
  };
}
