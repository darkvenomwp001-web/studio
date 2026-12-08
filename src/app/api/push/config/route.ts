import { NextResponse } from 'next/server';
import { getWebPushConfig } from '@/lib/push-server';
import { APP_VERSION } from '@/lib/app-version';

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
      appVersion: APP_VERSION,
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
