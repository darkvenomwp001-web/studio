import { NextResponse } from 'next/server';
import { getWebPushConfig } from '@/lib/push-server';
import { APP_VERSION } from '@/lib/app-version';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const {
    webPushConfigured,
    vapidKeyPairValid,
    fcmConfigured,
    adminSdkConfigured,
    hasVapidPublicKey,
    hasVapidPrivateKey,
    hasFcmVapidKey,
    isVercelHost,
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
      hasVapidPublicKey,
      hasVapidPrivateKey,
      hasFcmVapidKey,
      isVercelHost,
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
