import { NextResponse } from 'next/server';
import { dispatchPushToRecipients, verifyFirebaseBearerToken } from '@/lib/push-server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  const caller = await verifyFirebaseBearerToken(request);
  if (!caller) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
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
  const url =
    typeof custom?.url === 'string' && custom.url.startsWith('/')
      ? custom.url.slice(0, 200)
      : '/settings/notifications';
  const tag =
    typeof custom?.tag === 'string' && custom.tag.trim()
      ? custom.tag.trim().slice(0, 80)
      : 'dvhideout-test-push';
  const icon = typeof custom?.icon === 'string' ? custom.icon : undefined;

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
