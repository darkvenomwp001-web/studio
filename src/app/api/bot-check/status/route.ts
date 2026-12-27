import { NextRequest, NextResponse } from 'next/server';
import { BOT_CHECK_COOKIE_NAME, verifyPassToken } from '@/lib/bot-check-server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const token = req.cookies.get(BOT_CHECK_COOKIE_NAME)?.value;
  const pass = verifyPassToken(token);
  return NextResponse.json(
    { verified: pass.valid, expiresAt: pass.expiresAt },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
