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

export interface RegisterPushResult {
  ok: boolean;
  permission: NotificationPermission;
  reason?:
    | 'unsupported'
    | 'ios_install_required'
    | 'permission_denied'
    | 'permission_dismissed'
    | 'no_server_vapid'
    | 'subscribed';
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

export function isIOSDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase());
}

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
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
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { ok: false, permission: 'default', reason: 'unsupported' };
  }

  if (isIOSDevice() && !isStandalonePWA() && !options?.silent) {
    return {
      ok: false,
      permission: Notification.permission,
      reason: 'ios_install_required',
    };
  }

  let permission = Notification.permission;
  if (!options?.silent || permission === 'default') {
    if (options?.silent && permission !== 'granted') {
      return { ok: false, permission, reason: 'permission_dismissed' };
    }
    permission = await Notification.requestPermission();
  }

  if (permission === 'denied') {
    return { ok: false, permission, reason: 'permission_denied' };
  }
  if (permission !== 'granted') {
    return { ok: false, permission, reason: 'permission_dismissed' };
  }

  const config = await fetchPushServerConfig();
  let hasSubscription = false;

  // 1. Standard Web Push API (Android Chrome, iOS 16.4+ PWA, Desktop)
  if ('serviceWorker' in navigator && 'PushManager' in window && config.vapidPublicKey) {
    try {
      const reg =
        (await navigator.serviceWorker.getRegistration('/')) ||
        (await navigator.serviceWorker.register('/sw.js', { scope: '/' }));
      await navigator.serviceWorker.ready;

      let subscription = await reg.pushManager.getSubscription();
      if (!subscription) {
        const keyBytes = urlBase64ToUint8Array(config.vapidPublicKey);
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes as BufferSource,
        });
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
    } catch {
      // Non-fatal; fallback to FCM or local SW alerts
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
