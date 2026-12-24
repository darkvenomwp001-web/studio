import { NextResponse } from 'next/server';
import {
  dispatchPushToRecipients,
  sanitizeRelativeUrl,
  verifyFirebaseBearerToken,
} from '@/lib/push-server';
import { db } from '@/lib/firebase-server';
import { doc, getDoc } from 'firebase/firestore';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function sanitizeIconUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, 400);
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const ipLimit = checkRateLimit(`push:send:ip:${ip}`, 40, 60 * 1000);
  if (!ipLimit.allowed) {
    return rateLimitResponse(ipLimit.retryAfterSec);
  }

  const caller = await verifyFirebaseBearerToken(request);
  if (!caller) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const userLimit = checkRateLimit(`push:send:user:${caller.uid}`, 20, 60 * 1000);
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

  let body: any = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const rawRecipients: unknown[] = Array.isArray(body?.recipientIds) ? body.recipientIds : [];
  const recipientIds: string[] = Array.from(
    new Set<string>(
      rawRecipients
        .filter(
          (id: unknown): id is string =>
            typeof id === 'string' &&
            id.trim().length > 0 &&
            id.length <= 128 &&
            !id.includes('/')
        )
        .map((id: string) => id.trim())
    )
  ).slice(0, 50);

  if (recipientIds.length === 0) {
    return NextResponse.json({ ok: true, sentCount: 0, skipped: true });
  }

  const safeTitle =
    typeof body?.title === 'string' && body.title.trim()
      ? body.title.trim().slice(0, 140)
      : 'DVHIDEOUT';
  const safeBody =
    typeof body?.body === 'string' && body.body.trim()
      ? body.body.trim().slice(0, 300)
      : 'You have a new update.';
  const safeUrl = sanitizeRelativeUrl(typeof body?.url === 'string' ? body.url : '/notifications');
  const safeTag =
    typeof body?.tag === 'string' && body.tag.trim()
      ? body.tag.trim().slice(0, 80)
      : 'dvhideout-push';
  const safeIcon = sanitizeIconUrl(body?.icon);

  const result = await dispatchPushToRecipients({
    recipientIds,
    senderId: caller.uid,
    title: safeTitle,
    body: safeBody,
    url: safeUrl,
    tag: safeTag,
    icon: safeIcon,
  });

  return NextResponse.json({ ok: true, ...result });
}
