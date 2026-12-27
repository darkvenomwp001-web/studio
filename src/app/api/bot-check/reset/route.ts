import { NextRequest, NextResponse } from 'next/server';
import {
  isSameOriginPost,
  setBotCheckCookie,
} from '@/lib/bot-check-server';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!isSameOriginPost(req)) {
    return NextResponse.json(
      { ok: false, error: 'Cross-origin request rejected.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const res = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
  setBotCheckCookie(res, req, '', 0);
  return res;
}
