import { NextResponse } from 'next/server';
import { getWebPushConfig } from '@/lib/push-server';

export async function GET() {
  const { webPushConfigured, vapidKeyPairValid, fcmConfigured, vapidPublicKey } =
    getWebPushConfig();
  return NextResponse.json(
    {
      webPushConfigured,
      vapidKeyPairValid,
      fcmConfigured,
      vapidPublicKey,
    },
    { status: 200 }
  );
}
