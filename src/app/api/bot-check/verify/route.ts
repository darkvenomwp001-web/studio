import { NextRequest, NextResponse } from 'next/server';
import {
  BOT_CHECK_COOKIE_NAME,
  PASS_TTL_MS,
  checkRateLimit,
  createPassToken,
  getClientIp,
  isHttpsRequest,
  isSameOriginPost,
  verifyPowSolution,
} from '@/lib/bot-check-server';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!isSameOriginPost(req)) {
    return NextResponse.json(
      { ok: false, error: 'Cross-origin request rejected.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const ip = getClientIp(req);
  if (!checkRateLimit('verify', ip)) {
    return NextResponse.json(
      { ok: false, error: 'Too many verification attempts. Please wait a moment.' },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid JSON body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json(
      { ok: false, error: 'Invalid request body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const { nonce, difficulty, expiresAt, signature, solution } = body as Record<string, unknown>;
  const check = verifyPowSolution({
    nonce: String(nonce ?? ''),
    difficulty: Number(difficulty),
    expiresAt: Number(expiresAt),
    signature: String(signature ?? ''),
    solution: String(solution ?? ''),
  });

  if (!check.ok) {
    return NextResponse.json(
      { ok: false, error: check.reason },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const pass = createPassToken(String(nonce));
  const res = NextResponse.json(
    {
      ok: true,
      expiresAt: pass.expiresAt,
      verifiedAt: Date.now(),
      hash: check.hash,
      nonce: String(nonce),
      solution: String(solution),
      difficulty: Number(difficulty),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );

  const secure = isHttpsRequest(req);
  res.cookies.set({
    name: BOT_CHECK_COOKIE_NAME,
    value: pass.token,
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    partitioned: secure,
    path: '/',
    maxAge: Math.floor(PASS_TTL_MS / 1000),
  });

  return res;
}
