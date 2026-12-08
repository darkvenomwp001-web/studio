'use client';

import { auth, db, getMessagingInstance } from '@/lib/firebase';
import { getToken } from 'firebase/messaging';
import { doc, getDoc, updateDoc, arrayUnion } from 'firebase/firestore';
import type { PushSubscriptionRecord } from '@/types';

export interface PushServerConfig {
  webPushConfigured: boolean;
  fcmConfigured: boolean;
  vapidPublicKey: string | null;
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
  | 'no_server_vapid'
  | 'subscribed';

export interface RegisterPushResult {
  ok: boolean;
  permission: NotificationPermission;
  reason?: RegisterPushReason;
  errorMessage?: string;
  webPushConfigured?: boolean;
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
  try {
    const res = await fetch('/api/push/config', { cache: 'no-store' });
    if (!res.ok) {
      return { webPushConfigured: false, fcmConfigured: false, vapidPublicKey: null };
    }
    return await res.json();
  } catch {
    return { webPushConfigured: false, fcmConfigured: false, vapidPublicKey: null };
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
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  try {
    if ('serviceWorker' in navigator) {
      const reg =
        (await navigator.serviceWorker.getRegistration('/')) ||
        (await navigator.serviceWorker.ready);

      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(payload.title || 'DVHIDEOUT', {
          body: payload.body || '',
          icon: payload.icon || '/pwa-192x192.png',
          badge: '/badge-72x72.png',
          tag: payload.tag || 'dvhideout-alert',
          renotify: true,
          vibrate: [110, 50, 110],
          data: { url: payload.url || '/notifications' },
        } as NotificationOptions);
        return true;
      }
    }
  } catch {
    // Fallback below for desktop browsers without active SW
  }

  try {
    new Notification(payload.title || 'DVHIDEOUT', {
      body: payload.body || '',
      icon: payload.icon || '/pwa-192x192.png',
    });
    return true;
  } catch {
    return false;
  }
}

export async function registerDeviceForPush(
  userId: string,
  options?: { silent?: boolean }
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
      // Re-check directly in case browser/OS setting just changed; some browsers still return 'denied'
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

  // 1. Standard Web Push API (Android Chrome, iOS 16.4+ PWA, Desktop)
  if ('serviceWorker' in navigator && 'PushManager' in window && config.vapidPublicKey) {
    try {
      const reg =
        (await navigator.serviceWorker.getRegistration('/')) ||
        (await navigator.serviceWorker.register('/sw.js', { scope: '/' }));
      await navigator.serviceWorker.ready;

      const desiredKey = urlBase64ToUint8Array(config.vapidPublicKey);
      let subscription = await reg.pushManager.getSubscription();

      if (subscription?.options?.applicationServerKey) {
        const existingKey = new Uint8Array(subscription.options.applicationServerKey);
        if (!uint8ArraysEqual(existingKey, desiredKey)) {
          await subscription.unsubscribe().catch(() => {});
          subscription = null;
        }
      }

      if (!subscription) {
        try {
          subscription = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: desiredKey as BufferSource,
          });
        } catch (err: any) {
          if (err?.name === 'InvalidStateError') {
            const stale = await reg.pushManager.getSubscription();
            if (stale) {
              await stale.unsubscribe().catch(() => {});
            }
            subscription = await reg.pushManager.subscribe({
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
        const subRecord: PushSubscriptionRecord = {
          endpoint: jsonSub.endpoint,
          keys: {
            p256dh: jsonSub.keys.p256dh,
            auth: jsonSub.keys.auth,
          },
          userAgent: navigator.userAgent.slice(0, 180),
          createdAt: new Date().toISOString(),
        };

        // Persist subscription cleanly to user's Firestore doc (deduped by endpoint)
        const userRef = doc(db, 'users', userId);
        const userSnap = await getDoc(userRef);
        const existingSubs: PushSubscriptionRecord[] = Array.isArray(
          userSnap.data()?.pushSubscriptions
        )
          ? userSnap.data()!.pushSubscriptions
          : [];
        const filtered = existingSubs.filter((s) => s.endpoint !== subRecord.endpoint);
        const updatedSubs = [...filtered.slice(-9), subRecord];
        await updateDoc(userRef, { pushSubscriptions: updatedSubs }).catch(() => {});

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
    }
  }

  // 2. Optional Firebase Cloud Messaging token registration
  const fcmVapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
  if (fcmVapidKey) {
    try {
      const messaging = await getMessagingInstance();
      if (messaging && db) {
        const token = await getToken(messaging, { vapidKey: fcmVapidKey }).catch(() => null);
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
      ok: true,
      permission,
      reason: 'subscribe_failed',
      errorMessage: subscribeError,
      webPushConfigured: config.webPushConfigured,
      hasSubscription: false,
    };
  }

  return {
    ok: true,
    permission,
    reason: config.webPushConfigured ? 'subscribed' : 'no_server_vapid',
    webPushConfigured: config.webPushConfigured,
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

    await fetch('/api/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    }).catch(() => {});
  } catch {
    // Best-effort non-blocking push dispatch
  }
}

export async function sendSelfTestPush(fallbackIcon?: string): Promise<{
  remoteSentCount: number;
  webPushConfigured: boolean;
  localShown: boolean;
}> {
  let remoteSentCount = 0;
  let webPushConfigured = false;

  try {
    const idToken = await auth?.currentUser?.getIdToken().catch(() => null);
    if (idToken) {
      const res = await fetch('/api/push/test', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (res.ok) {
        const data = await res.json();
        remoteSentCount = data?.sentCount || 0;
        webPushConfigured = Boolean(data?.webPushConfigured);
      }
    }
  } catch {
    // ignore and trigger local SW test below
  }

  let localShown = false;
  if (remoteSentCount === 0) {
    localShown = await showServiceWorkerNotification({
      title: 'DVHIDEOUT Phone Notification',
      body: webPushConfigured
        ? 'Device test notification displayed via your Service Worker.'
        : 'Browser & PWA notifications work! Add VAPID keys in Secrets to receive pushes when the app is closed.',
      icon: fallbackIcon || '/pwa-192x192.png',
      url: '/settings/notifications',
      tag: 'dvhideout-test-local',
    });
  }

  return { remoteSentCount, webPushConfigured, localShown };
}
