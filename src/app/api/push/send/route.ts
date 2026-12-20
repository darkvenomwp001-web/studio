import { NextResponse } from 'next/server';
import { dispatchPushToRecipients, verifyFirebaseBearerToken } from '@/lib/push-server';
import { db } from '@/lib/firebase-server';
import { doc, getDoc } from 'firebase/firestore';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  const caller = await verifyFirebaseBearerToken(request);
  if (!caller) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const callerSnap = await getDoc(doc(db, 'users', caller.uid));
    if (callerSnap.exists() && callerSnap.data()?.isBanned === true) {
      return NextResponse.json({ error: 'Account suspended' }, { status: 403 });
    }
  } catch {
    // Allow push dispatch if Firestore profile lookup fails transiently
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
        .filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0 && id.length <= 128)
        .map((id: string) => id.trim())
    )
  ).slice(0, 50);

  if (recipientIds.length === 0) {
    return NextResponse.json({ ok: true, sentCount: 0, skipped: true });
  }

  const safeTitle = typeof body?.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 140) : 'DVHIDEOUT';
  const safeBody = typeof body?.body === 'string' && body.body.trim() ? body.body.trim().slice(0, 300) : 'You have a new update.';
  const safeUrl = typeof body?.url === 'string' && body.url.startsWith('/') ? body.url.slice(0, 220) : '/notifications';
  const safeTag = typeof body?.tag === 'string' && body.tag.trim() ? body.tag.trim().slice(0, 80) : 'dvhideout-push';
  const safeIcon = typeof body?.icon === 'string' && /^https?:\/\//i.test(body.icon) ? body.icon.slice(0, 400) : undefined;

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
