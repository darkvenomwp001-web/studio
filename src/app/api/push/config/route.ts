import { NextResponse } from 'next/server';
import { getWebPushConfig } from '@/lib/push-server';

export async function GET() {
  const {
    webPushConfigured,
    vapidKeyPairValid,
    fcmConfigured,
    adminSdkConfigured,
    vapidPublicKey,
    fcmVapidKey,
  } = getWebPushConfig();

  return NextResponse.json(
    {
      webPushConfigured,
      vapidKeyPairValid,
      fcmConfigured,
      adminSdkConfigured,
      vapidPublicKey,
      fcmVapidKey,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    }
  );
}
