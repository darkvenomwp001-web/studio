import * as webpush from 'web-push';
import { getApps, initializeApp, cert, type App } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getMessaging as getAdminMessaging } from 'firebase-admin/messaging';
import { doc, getDoc } from 'firebase/firestore';
import firebaseServerApp, { db as serverDb } from '@/lib/firebase-server';
import type { PushSubscriptionRecord } from '@/types';

const PRIVATE_OR_LOOPBACK_HOST_REGEX =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|169\.254\.\d+\.\d+|\[?::1\]?)$/i;

let cachedAdminApp: App | null = null;
let adminInitAttempted = false;

function getAdminApp(): App | null {
  if (adminInitAttempted) return cachedAdminApp;
  adminInitAttempted = true;
  try {
    const existing = getApps().find((a) => a.name === 'push-admin');
    if (existing) {
      cachedAdminApp = existing;
      return cachedAdminApp;
    }

    const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
    if (rawServiceAccount && rawServiceAccount.trim().startsWith('{')) {
      const parsed = JSON.parse(rawServiceAccount);
      cachedAdminApp = initializeApp({ credential: cert(parsed) }, 'push-admin');
      return cachedAdminApp;
    }
  } catch (err) {
    console.warn('Firebase Admin push initialization skipped:', (err as Error)?.message);
  }
  return null;
}

export function getWebPushConfig() {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:notifications@dvhideout.app').trim();
  const fcmVapidKey = (process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || '').trim();

  const webPushConfigured = Boolean(publicKey && privateKey);
  const fcmConfigured = Boolean(fcmVapidKey && getAdminApp());

  if (webPushConfigured) {
    webpush.setVapidDetails(subject, publicKey, privateKey);
  }

  return {
    webPushConfigured,
    fcmConfigured,
    vapidPublicKey: publicKey || fcmVapidKey || null,
  };
}

export async function verifyFirebaseBearerToken(
  request: Request
): Promise<{ uid: string; email?: string } | null> {
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) return null;

  const adminApp = getAdminApp();
  if (adminApp) {
    try {
      const decoded = await getAdminAuth(adminApp).verifyIdToken(idToken);
      if (decoded?.uid) {
        return { uid: decoded.uid, email: decoded.email };
      }
    } catch {
      return null;
    }
  }

  const apiKey =
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY || firebaseServerApp?.options?.apiKey || '';
  if (!apiKey) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const userRecord = data?.users?.[0];
    if (!userRecord?.localId) return null;
    return { uid: userRecord.localId, email: userRecord.email };
  } catch {
    return null;
  }
}

export function isValidPushSubscription(input: unknown): input is PushSubscriptionRecord {
  if (!input || typeof input !== 'object') return false;
  const sub = input as Partial<PushSubscriptionRecord>;
  if (typeof sub.endpoint !== 'string' || sub.endpoint.length < 12 || sub.endpoint.length > 2048) {
    return false;
  }
  try {
    const parsed = new URL(sub.endpoint);
    if (parsed.protocol !== 'https:') return false;
    if (PRIVATE_OR_LOOPBACK_HOST_REGEX.test(parsed.hostname)) return false;
  } catch {
    return false;
  }
  if (!sub.keys || typeof sub.keys.p256dh !== 'string' || typeof sub.keys.auth !== 'string') {
    return false;
  }
  if (sub.keys.p256dh.length < 16 || sub.keys.auth.length < 8) {
    return false;
  }
  return true;
}

export function sanitizeRelativeUrl(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '/notifications';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.slice(0, 300);
  }
  return '/notifications';
}

export interface DispatchPushInput {
  recipientIds: string[];
  senderId: string;
  title: string;
  body: string;
  url?: string;
  tag?: string;
  icon?: string;
  allowSelf?: boolean;
}

export async function dispatchPushToRecipients(input: DispatchPushInput): Promise<{
  sentCount: number;
  failedCount: number;
  expiredEndpoints: string[];
  webPushConfigured: boolean;
}> {
  const { webPushConfigured, fcmConfigured } = getWebPushConfig();
  const uniqueRecipients = Array.from(
    new Set(
      (input.recipientIds || []).filter(
        (id): id is string =>
          typeof id === 'string' &&
          id.trim().length > 0 &&
          (input.allowSelf ? true : id !== input.senderId)
      )
    )
  ).slice(0, 100);

  if (uniqueRecipients.length === 0) {
    return { sentCount: 0, failedCount: 0, expiredEndpoints: [], webPushConfigured };
  }

  const cleanTitle = String(input.title || 'DVHIDEOUT').trim().slice(0, 100);
  const cleanBody = String(input.body || 'You have a new update.').trim().slice(0, 240);
  const cleanUrl = sanitizeRelativeUrl(input.url);
  const cleanTag = String(input.tag || 'dvhideout-push').slice(0, 64);
  const cleanIcon =
    typeof input.icon === 'string' && input.icon.startsWith('https://')
      ? input.icon.slice(0, 500)
      : '/pwa-192x192.png';

  const subscriptions: PushSubscriptionRecord[] = [];
  const fcmTokens: string[] = [];

  await Promise.all(
    uniqueRecipients.map(async (uid) => {
      try {
        const snap = await getDoc(doc(serverDb, 'users', uid));
        if (!snap.exists()) return;
        const data = snap.data();
        const blocked: string[] = Array.isArray(data?.blockedUserIds) ? data.blockedUserIds : [];
        if (!input.allowSelf && blocked.includes(input.senderId)) return;

        if (Array.isArray(data?.pushSubscriptions)) {
          data.pushSubscriptions.forEach((sub: unknown) => {
            if (isValidPushSubscription(sub)) {
              subscriptions.push(sub);
            }
          });
        }
        if (Array.isArray(data?.fcmTokens)) {
          data.fcmTokens.forEach((tok: unknown) => {
            if (typeof tok === 'string' && tok.length > 20) {
              fcmTokens.push(tok);
            }
          });
        }
      } catch {
        // Ignore single recipient read failure
      }
    })
  );

  let sentCount = 0;
  let failedCount = 0;
  const expiredEndpoints: string[] = [];

  if (webPushConfigured && subscriptions.length > 0) {
    const dedupSubs = Array.from(new Map(subscriptions.map((s) => [s.endpoint, s])).values());
    const payload = JSON.stringify({
      title: cleanTitle,
      body: cleanBody,
      icon: cleanIcon,
      badge: '/badge-72x72.png',
      url: cleanUrl,
      tag: cleanTag,
    });

    await Promise.allSettled(
      dedupSubs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
            },
            payload,
            { TTL: 86400 }
          );
          sentCount++;
        } catch (err: any) {
          failedCount++;
          const status = err?.statusCode;
          if (status === 404 || status === 410) {
            expiredEndpoints.push(sub.endpoint);
          }
        }
      })
    );
  }

  if (fcmConfigured && fcmTokens.length > 0) {
    const adminApp = getAdminApp();
    if (adminApp) {
      try {
        const uniqueTokens = Array.from(new Set(fcmTokens)).slice(0, 500);
        const result = await getAdminMessaging(adminApp).sendEachForMulticast({
          tokens: uniqueTokens,
          notification: {
            title: cleanTitle,
            body: cleanBody,
            imageUrl: cleanIcon.startsWith('https://') ? cleanIcon : undefined,
          },
          data: {
            title: cleanTitle,
            body: cleanBody,
            url: cleanUrl,
            tag: cleanTag,
          },
          webpush: {
            fcmOptions: {
              link: cleanUrl,
            },
          },
        });
        sentCount += result.successCount;
        failedCount += result.failureCount;
      } catch {
        failedCount += fcmTokens.length;
      }
    }
  }

  return { sentCount, failedCount, expiredEndpoints, webPushConfigured };
}
