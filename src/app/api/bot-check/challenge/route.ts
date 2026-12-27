import { NextRequest, NextResponse } from 'next/server';
import {
  BOT_CHECK_COOKIE_NAME,
  checkRateLimit,
  createPowChallenge,
  extractPassToken,
  getClientIp,
  setBotCheckCookie,
  verifyPassToken,
} from '@/lib/bot-check-server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const cookieToken = req.cookies.get(BOT_CHECK_COOKIE_NAME)?.value;
  const existingToken = extractPassToken(req);
  const pass = verifyPassToken(existingToken);
  if (pass.valid && existingToken) {
    const res = NextResponse.json(
      { alreadyVerified: true, expiresAt: pass.expiresAt, token: existingToken },
      { headers: { 'Cache-Control': 'no-store' } }
    );
    if (!cookieToken && pass.expiresAt) {
      const remainingSec = Math.max(Math.floor((pass.expiresAt - Date.now()) / 1000), 60);
      setBotCheckCookie(res, req, existingToken, remainingSec);
    }
    return res;
  }

  const ip = getClientIp(req);
  if (!checkRateLimit('challenge', ip)) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment and retry.' },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const challenge = createPowChallenge();
  return NextResponse.json(challenge, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
