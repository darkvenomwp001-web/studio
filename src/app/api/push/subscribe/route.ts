import { NextResponse } from 'next/server';
import { isValidPushSubscription, verifyFirebaseBearerToken } from '@/lib/push-server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  const caller = await verifyFirebaseBearerToken(request);
  if (!caller) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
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
