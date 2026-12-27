import { NextRequest, NextResponse } from 'next/server';
import {
  BOT_CHECK_COOKIE_NAME,
  extractPassToken,
  setBotCheckCookie,
  verifyPassToken,
} from '@/lib/bot-check-server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const cookieToken = req.cookies.get(BOT_CHECK_COOKIE_NAME)?.value;
  const token = extractPassToken(req);
  const pass = verifyPassToken(token);
  const res = NextResponse.json(
    {
      verified: pass.valid,
      expiresAt: pass.expiresAt,
      token: pass.valid ? token : undefined,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );

  if (pass.valid && token && !cookieToken && pass.expiresAt) {
    const remainingSec = Math.max(Math.floor((pass.expiresAt - Date.now()) / 1000), 60);
    setBotCheckCookie(res, req, token, remainingSec);
  }

  return res;
}
