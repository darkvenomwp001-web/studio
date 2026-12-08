import { NextResponse } from 'next/server';
import { dispatchPushToRecipients, verifyFirebaseBearerToken } from '@/lib/push-server';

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

  const recipientIds = Array.isArray(body?.recipientIds) ? body.recipientIds : [];
  if (recipientIds.length === 0) {
    return NextResponse.json({ ok: true, sentCount: 0, skipped: true });
  }

  const result = await dispatchPushToRecipients({
    recipientIds,
    senderId: caller.uid,
    title: typeof body?.title === 'string' ? body.title : 'DVHIDEOUT',
    body: typeof body?.body === 'string' ? body.body : 'You have a new update.',
    url: typeof body?.url === 'string' ? body.url : '/notifications',
    tag: typeof body?.tag === 'string' ? body.tag : 'dvhideout-push',
    icon: typeof body?.icon === 'string' ? body.icon : undefined,
  });

  return NextResponse.json({ ok: true, ...result });
}
