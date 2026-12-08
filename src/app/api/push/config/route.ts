import { NextResponse } from 'next/server';
import { getWebPushConfig } from '@/lib/push-server';

export async function GET() {
  const { webPushConfigured, fcmConfigured, vapidPublicKey } = getWebPushConfig();
  return NextResponse.json(
    {
      webPushConfigured,
      fcmConfigured,
      vapidPublicKey,
    },
    { status: 200 }
  );
}
