import { NextResponse } from 'next/server';
import { dispatchPushToRecipients, verifyFirebaseBearerToken } from '@/lib/push-server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  const caller = await verifyFirebaseBearerToken(request);
  if (!caller) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const result = await dispatchPushToRecipients({
    recipientIds: [caller.uid],
    senderId: caller.uid,
    allowSelf: true,
    title: 'DVHIDEOUT Phone Test',
    body: 'Push notifications are active and connected to your device.',
    url: '/settings/notifications',
    tag: 'dvhideout-test-push',
  });

  return NextResponse.json({ ok: true, ...result });
}
