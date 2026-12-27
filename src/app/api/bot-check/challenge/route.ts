import { NextRequest, NextResponse } from 'next/server';
import {
  BOT_CHECK_COOKIE_NAME,
  checkRateLimit,
  createPowChallenge,
  getClientIp,
  verifyPassToken,
} from '@/lib/bot-check-server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const existingToken = req.cookies.get(BOT_CHECK_COOKIE_NAME)?.value;
  const pass = verifyPassToken(existingToken);
  if (pass.valid) {
    return NextResponse.json(
      { alreadyVerified: true, expiresAt: pass.expiresAt },
      { headers: { 'Cache-Control': 'no-store' } }
    );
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
