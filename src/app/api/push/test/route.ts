import { NextResponse } from 'next/server';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase-server';
import {
  dispatchPushToRecipients,
  sanitizeRelativeUrl,
  verifyFirebaseBearerToken,
} from '@/lib/push-server';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipLimit = checkRateLimit(`push:test:ip:${ip}`, 15, 60 * 1000);
  if (!ipLimit.allowed) {
    return rateLimitResponse(ipLimit.retryAfterSec);
  }

  const caller = await verifyFirebaseBearerToken(request);
  if (!caller) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const userLimit = checkRateLimit(`push:test:user:${caller.uid}`, 5, 60 * 1000);
  if (!userLimit.allowed) {
    return rateLimitResponse(userLimit.retryAfterSec);
  }

  try {
    const callerSnap = await getDoc(doc(db, 'users', caller.uid));
    if (callerSnap.exists() && callerSnap.data()?.isBanned === true) {
      return NextResponse.json({ error: 'Account suspended' }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: 'Unable to verify account status' }, { status: 503 });
  }

  let custom: {
    title?: string;
    body?: string;
    url?: string;
    tag?: string;
    icon?: string;
    delayMs?: number;
  } | null = null;
  try {
    const raw = await request.text();
    if (raw.trim()) {
      custom = JSON.parse(raw);
    }
  } catch {
    custom = null;
  }

  const delayMs =
    typeof custom?.delayMs === 'number' && Number.isFinite(custom.delayMs)
      ? Math.max(0, Math.min(15000, Math.floor(custom.delayMs)))
      : 0;

  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  const title =
    typeof custom?.title === 'string' && custom.title.trim()
      ? custom.title.trim().slice(0, 140)
      : 'DVHIDEOUT Phone Test';
  const body =
    typeof custom?.body === 'string' && custom.body.trim()
      ? custom.body.trim().slice(0, 280)
      : delayMs > 0
        ? 'Background wake-up push delivered while outside the app!'
        : 'Push notifications are active and connected to your device.';
  const url = sanitizeRelativeUrl(typeof custom?.url === 'string' ? custom.url : '/settings/notifications');
  const tag =
    typeof custom?.tag === 'string' && custom.tag.trim()
      ? custom.tag.trim().slice(0, 80)
      : 'dvhideout-test-push';
  const icon =
    typeof custom?.icon === 'string' && /^https?:\/\//i.test(custom.icon)
      ? custom.icon.slice(0, 400)
      : undefined;

  const result = await dispatchPushToRecipients({
    recipientIds: [caller.uid],
    senderId: caller.uid,
    allowSelf: true,
    title,
    body,
    url,
    tag,
    icon,
  });

  return NextResponse.json({ ok: true, ...result });
}
