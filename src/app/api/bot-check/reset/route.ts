import { NextRequest, NextResponse } from 'next/server';
import {
  BOT_CHECK_COOKIE_NAME,
  isHttpsRequest,
  isSameOriginPost,
} from '@/lib/bot-check-server';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!isSameOriginPost(req)) {
    return NextResponse.json(
      { ok: false, error: 'Cross-origin request rejected.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const secure = isHttpsRequest(req);
  const res = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  res.cookies.set({
    name: BOT_CHECK_COOKIE_NAME,
    value: '',
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    partitioned: secure,
    path: '/',
    maxAge: 0,
  });
  return res;
}
