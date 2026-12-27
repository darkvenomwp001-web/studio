import { NextResponse } from 'next/server';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase-server';
import { isValidPushSubscription, verifyFirebaseBearerToken } from '@/lib/push-server';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';
import { requireBotCheckPass } from '@/lib/bot-check-server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  const botBlock = requireBotCheckPass(request);
  if (botBlock) return botBlock;

  const ip = getClientIp(request);
  const ipLimit = checkRateLimit(`push:sub:ip:${ip}`, 30, 60 * 1000);
  if (!ipLimit.allowed) {
    return rateLimitResponse(ipLimit.retryAfterSec);
  }

  const caller = await verifyFirebaseBearerToken(request);
  if (!caller) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const userLimit = checkRateLimit(`push:sub:user:${caller.uid}`, 15, 60 * 1000);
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

  if (!isValidPushSubscription(body?.subscription)) {
    return NextResponse.json({ error: 'Invalid push subscription' }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    uid: caller.uid,
    endpoint: body.subscription.endpoint,
  });
}
