import crypto from 'node:crypto';
import * as webpush from 'web-push';
import { getApps, initializeApp, cert, type App } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { getMessaging as getAdminMessaging } from 'firebase-admin/messaging';
import { doc, getDoc } from 'firebase/firestore';
import firebaseServerApp, { db as serverDb } from '@/lib/firebase-server';
import type { PushSubscriptionRecord } from '@/types';

const PRIVATE_OR_LOOPBACK_HOST_REGEX =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|169\.254\.\d+\.\d+|\[?::1\]?)$/i;

let cachedAdminApp: App | null = null;
let adminInitAttempted = false;

function cleanEnvSecret(raw?: string): string {
  if (!raw) return '';
  let val = raw.trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function normalizeVapidSubject(raw?: string): string {
  const cleaned = cleanEnvSecret(raw);
  if (cleaned.startsWith('mailto:') || cleaned.startsWith('https://')) {
    return cleaned;
  }
  return 'mailto:notifications@dvhideout.app';
}

function checkVapidKeyPairMatches(publicKey: string, privateKey: string): boolean {
  if (!publicKey || !privateKey) return false;
  try {
    const privBuf = Buffer.from(privateKey, 'base64url');
    const pubBuf = Buffer.from(publicKey, 'base64url');
    if (privBuf.length !== 32 || pubBuf.length !== 65) return false;
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.setPrivateKey(privBuf);
    const derivedPub = ecdh.getPublicKey();
    return derivedPub.equals(pubBuf);
  } catch {
    return false;
  }
}

function parseServiceAccountJson(raw?: string): Record<string, any> | null {
  const cleaned = cleanEnvSecret(raw);
  if (!cleaned) return null;

  let jsonText = cleaned;
  if (!jsonText.startsWith('{')) {
    try {
      const decoded = Buffer.from(jsonText, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) {
        jsonText = decoded;
      }
    } catch {
      return null;
    }
  }

  if (!jsonText.startsWith('{')) return null;

  const parsed = JSON.parse(jsonText);
  if (parsed && typeof parsed.private_key === 'string') {
    parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
  }
  return parsed;
}

export function getAdminApp(): App | null {
  if (adminInitAttempted) return cachedAdminApp;
  try {
    const existing = getApps().find((a) => a.name === 'push-admin');
    if (existing) {
      cachedAdminApp = existing;
      adminInitAttempted = true;
      return cachedAdminApp;
    }

    const parsed = parseServiceAccountJson(
      process.env.FIREBASE_SERVICE_ACCOUNT_KEY ||
        process.env.FIREBASE_SERVICE_ACCOUNT ||
        process.env.FIREBASE_ADMIN_SDK_KEY ||
        process.env.GOOGLE_SERVICE_ACCOUNT_JSON
    );
    if (parsed) {
      cachedAdminApp = initializeApp({ credential: cert(parsed) }, 'push-admin');
      adminInitAttempted = true;
      return cachedAdminApp;
    }
  } catch (err) {
    console.warn('Firebase Admin push initialization skipped:', (err as Error)?.message);
  }
  adminInitAttempted = true;
  return null;
}

export function getWebPushConfig() {
  const publicKey =
    cleanEnvSecret(process.env.VAPID_PUBLIC_KEY) ||
    cleanEnvSecret(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) ||
    cleanEnvSecret(process.env.WEB_PUSH_PUBLIC_KEY) ||
    cleanEnvSecret(process.env.NEXT_PUBLIC_WEB_PUSH_PUBLIC_KEY);
  const privateKey =
    cleanEnvSecret(process.env.VAPID_PRIVATE_KEY) ||
    cleanEnvSecret(process.env.WEB_PUSH_PRIVATE_KEY) ||
    cleanEnvSecret(process.env.VAPID_SECRET_KEY);
  const subject = normalizeVapidSubject(
    process.env.VAPID_SUBJECT || process.env.WEB_PUSH_SUBJECT
  );
  const fcmVapidKey = cleanEnvSecret(process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY);
  const effectivePublicKey = publicKey || fcmVapidKey;
  const adminApp = getAdminApp();

  const webPushConfigured = Boolean(effectivePublicKey && privateKey);
  const vapidKeyPairValid = webPushConfigured
    ? checkVapidKeyPairMatches(effectivePublicKey, privateKey)
    : false;
  const adminSdkConfigured = Boolean(adminApp);
  const fcmConfigured = Boolean(fcmVapidKey && adminApp);

  if (webPushConfigured) {
    try {
      webpush.setVapidDetails(subject, effectivePublicKey, privateKey);
    } catch (err) {
      console.warn('Invalid VAPID configuration:', (err as Error)?.message);
    }
  }

  return {
    webPushConfigured,
    vapidKeyPairValid,
    fcmConfigured,
    adminSdkConfigured,
    hasVapidPublicKey: Boolean(effectivePublicKey),
    hasVapidPrivateKey: Boolean(privateKey),
    hasFcmVapidKey: Boolean(fcmVapidKey),
    isVercelHost: Boolean(process.env.VERCEL || process.env.VERCEL_ENV),
    vapidPublicKey: effectivePublicKey || null,
    fcmVapidKey: fcmVapidKey || null,
    subject,
    privateKey,
    publicKey: effectivePublicKey,
  };
}

export async function verifyFirebaseBearerToken(
  request: Request
): Promise<{ uid: string; email?: string; emailVerified?: boolean } | null> {
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) return null;

  const adminApp = getAdminApp();
  if (adminApp) {
    try {
      const decoded = await getAdminAuth(adminApp).verifyIdToken(idToken);
      if (decoded?.uid) {
        return {
          uid: decoded.uid,
          email: decoded.email,
          emailVerified: decoded.email_verified === true,
        };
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
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const userRecord = data?.users?.[0];
    if (!userRecord?.localId) return null;
    return {
      uid: userRecord.localId,
      email: userRecord.email,
      emailVerified: userRecord.emailVerified === true,
    };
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
  matchedSubscriptions: number;
  expiredEndpoints: string[];
  webPushConfigured: boolean;
  vapidKeyPairValid: boolean;
  failureReasons: string[];
}> {
  const {
    webPushConfigured,
    vapidKeyPairValid,
    fcmConfigured,
    subject,
    publicKey,
    privateKey,
  } = getWebPushConfig();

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
    return {
      sentCount: 0,
      failedCount: 0,
      matchedSubscriptions: 0,
      expiredEndpoints: [],
      webPushConfigured,
      vapidKeyPairValid,
      failureReasons: [],
    };
  }

  const cleanTitle = String(input.title || 'DVHIDEOUT').trim().slice(0, 100);
  const cleanBody = String(input.body || 'You have a new update.').trim().slice(0, 240);
  const cleanUrl = sanitizeRelativeUrl(input.url);
  const cleanTag = String(input.tag || 'dvhideout-push').slice(0, 64);
  const cleanIcon =
    typeof input.icon === 'string' &&
    input.icon.startsWith('https://') &&
    !input.icon.includes('placehold.co')
      ? input.icon.slice(0, 500)
      : '/pwa-192x192.png';

  const subscriptions: PushSubscriptionRecord[] = [];
  const endpointToUids = new Map<string, Set<string>>();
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
              if (!endpointToUids.has(sub.endpoint)) {
                endpointToUids.set(sub.endpoint, new Set());
              }
              endpointToUids.get(sub.endpoint)!.add(uid);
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
      } catch (err) {
        console.warn(`Push recipient lookup failed for ${uid}:`, (err as Error)?.message);
      }
    })
  );

  let sentCount = 0;
  let failedCount = 0;
  const expiredEndpoints: string[] = [];
  const failureReasons: string[] = [];

  const dedupSubs = Array.from(new Map(subscriptions.map((s) => [s.endpoint, s])).values());

  if (webPushConfigured && dedupSubs.length > 0) {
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
            {
              TTL: 86400,
              urgency: 'high',
              vapidDetails: {
                subject,
                publicKey,
                privateKey,
              },
            }
          );
          sentCount++;
        } catch (err: any) {
          failedCount++;
          const status = err?.statusCode;
          const bodyMsg = typeof err?.body === 'string' ? err.body.slice(0, 120) : '';
          const isGone =
            status === 404 ||
            status === 410 ||
            (vapidKeyPairValid && (status === 401 || status === 403));

          if (isGone) {
            expiredEndpoints.push(sub.endpoint);
            failureReasons.push(
              status === 410 || status === 404
                ? 'Device push subscription expired and needs re-registration.'
                : `${status}: Subscription key mismatch; refreshing device registration fixes this.`
            );
          } else {
            const reason = `${status || 'ERR'}: ${bodyMsg || err?.message || 'Push send failed'}`;
            failureReasons.push(reason);
            console.warn('Web Push unexpected delivery failure:', reason);
          }
        }
      })
    );
  }

  if (expiredEndpoints.length > 0) {
    const adminApp = getAdminApp();
    if (adminApp) {
      const expiredSet = new Set(expiredEndpoints);
      const affectedUids = new Set<string>();
      for (const ep of expiredEndpoints) {
        endpointToUids.get(ep)?.forEach((uid) => affectedUids.add(uid));
      }
      const adminDb = getAdminFirestore(adminApp);
      await Promise.allSettled(
        Array.from(affectedUids).map(async (uid) => {
          const ref = adminDb.collection('users').doc(uid);
          const snap = await ref.get();
          if (!snap.exists) return;
          const existing = Array.isArray(snap.data()?.pushSubscriptions)
            ? snap.data()!.pushSubscriptions
            : [];
          const cleaned = existing.filter(
            (s: any) => s && typeof s.endpoint === 'string' && !expiredSet.has(s.endpoint)
          );
          if (cleaned.length !== existing.length) {
            await ref.update({ pushSubscriptions: cleaned });
          }
        })
      );
    }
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
      } catch (err: any) {
        failedCount += fcmTokens.length;
        failureReasons.push(`FCM: ${err?.message || 'Multicast failed'}`);
      }
    }
  }

  return {
    sentCount,
    failedCount,
    matchedSubscriptions: dedupSubs.length,
    expiredEndpoints,
    webPushConfigured,
    vapidKeyPairValid,
    failureReasons: failureReasons.slice(0, 5),
  };
}
