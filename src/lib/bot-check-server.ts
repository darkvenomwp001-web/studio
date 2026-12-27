import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';

export const BOT_CHECK_COOKIE_NAME = 'dv_pow_pass';
export const BOT_CHECK_HEADER_NAME = 'x-dv-pow-token';
export const DEFAULT_POW_DIFFICULTY = 4; // ~65k avg hashes (~0.5–3s in browser)
export const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes to solve
export const PASS_TTL_MS = 24 * 60 * 60 * 1000; // 24-hour verified pass

const MAX_USED_NONCES = 10_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 300; // Supports shared campus/mobile CGNAT IPs

interface BotCheckGlobalState {
  secret?: Buffer;
  usedNonces: Map<string, number>;
  rateLimits: Map<string, { count: number; resetAt: number }>;
}

const g = globalThis as unknown as { __dvBotCheckState?: BotCheckGlobalState };
if (!g.__dvBotCheckState) {
  g.__dvBotCheckState = {
    usedNonces: new Map(),
    rateLimits: new Map(),
  };
}
const state = g.__dvBotCheckState;

function getStableProjectSeed(): string {
  const parts: string[] = [];
  const envSeed = [
    process.env.SESSION_SECRET,
    process.env.NEXTAUTH_SECRET,
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY,
    process.env.VAPID_PRIVATE_KEY,
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());

  if (envSeed.length > 0) {
    parts.push(...envSeed);
  }

  try {
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const key of ['projectId', 'appId', 'apiKey', 'messagingSenderId']) {
        const val = parsed[key];
        if (typeof val === 'string' && val.trim()) {
          parts.push(val.trim());
        }
      }
    }
  } catch {
    // Ignore optional config file read errors
  }

  if (parts.length > 0) {
    return `dvhideout-pow-hmac-v1:${parts.join(':')}`;
  }

  return `dvhideout-pow-hmac-v1:${process.cwd()}:fallback`;
}

function getSigningKey(): Buffer {
  if (state.secret) {
    return state.secret;
  }
  const envSecret = process.env.BOT_CHECK_SECRET?.trim();
  const keyMaterial =
    envSecret && envSecret.length >= 16 ? envSecret : getStableProjectSeed();
  state.secret = crypto.createHash('sha256').update(keyMaterial).digest();
  return state.secret;
}

function hmacSign(payload: string): string {
  return crypto.createHmac('sha256', getSigningKey()).update(payload).digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  if (!/^[a-f0-9]+$/i.test(a) || !/^[a-f0-9]+$/i.test(b)) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim().slice(0, 64) || 'unknown';
  }
  return req.headers.get('x-real-ip')?.trim().slice(0, 64) || 'unknown';
}

export function checkRateLimit(bucket: string, ip: string): boolean {
  const now = Date.now();
  if (state.rateLimits.size > 5000) {
    for (const [k, v] of state.rateLimits.entries()) {
      if (v.resetAt <= now) state.rateLimits.delete(k);
    }
  }
  const key = `${bucket}:${ip}`;
  const entry = state.rateLimits.get(key);
  if (!entry || entry.resetAt <= now) {
    state.rateLimits.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

export function isSameOriginPost(req: NextRequest): boolean {
  const xRequestedWith = req.headers.get('x-requested-with');
  if (xRequestedWith && xRequestedWith.toLowerCase() === 'fetch') {
    return true;
  }
  const origin = req.headers.get('origin');
  if (!origin) {
    return false;
  }
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = (
      req.headers.get('x-forwarded-host') ||
      req.headers.get('host') ||
      ''
    )
      .split(',')[0]
      .trim()
      .toLowerCase();
    return Boolean(expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}

export function isHttpsRequest(req: NextRequest): boolean {
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  return req.nextUrl.protocol === 'https:';
}

function isEmbeddedIframeRequest(req: NextRequest): boolean {
  const secFetchDest = req.headers.get('sec-fetch-dest')?.toLowerCase();
  const secFetchSite = req.headers.get('sec-fetch-site')?.toLowerCase();
  return secFetchDest === 'iframe' || secFetchSite === 'cross-site';
}

export function setBotCheckCookie(
  res: NextResponse,
  req: NextRequest,
  token: string,
  maxAgeSec = Math.floor(PASS_TTL_MS / 1000)
): void {
  const secure = isHttpsRequest(req);
  const crossSite = secure && isEmbeddedIframeRequest(req);
  res.cookies.set({
    name: BOT_CHECK_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure,
    sameSite: crossSite ? 'none' : 'lax',
    partitioned: crossSite,
    path: '/',
    maxAge: maxAgeSec,
  });
}

export function extractPassToken(req: NextRequest | Request): string | undefined {
  let cookieToken: string | undefined;
  if ('cookies' in req && typeof req.cookies?.get === 'function') {
    cookieToken = req.cookies.get(BOT_CHECK_COOKIE_NAME)?.value;
  } else {
    const cookieHeader = req.headers.get('cookie') || '';
    const match = cookieHeader
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${BOT_CHECK_COOKIE_NAME}=`));
    if (match) {
      try {
        cookieToken = decodeURIComponent(match.slice(BOT_CHECK_COOKIE_NAME.length + 1));
      } catch {
        cookieToken = match.slice(BOT_CHECK_COOKIE_NAME.length + 1);
      }
    }
  }
  if (cookieToken) {
    return cookieToken;
  }
  const headerToken = req.headers.get(BOT_CHECK_HEADER_NAME)?.trim();
  return headerToken || undefined;
}

export interface PowChallenge {
  nonce: string;
  difficulty: number;
  expiresAt: number;
  signature: string;
}

export function createPowChallenge(difficulty = DEFAULT_POW_DIFFICULTY): PowChallenge {
  const safeDifficulty = Math.min(Math.max(Math.trunc(difficulty), 3), 5);
  const nonce = crypto.randomBytes(16).toString('hex');
  const expiresAt = Date.now() + CHALLENGE_TTL_MS;
  const payload = `c:${nonce}:${safeDifficulty}:${expiresAt}`;
  const signature = hmacSign(payload);
  return { nonce, difficulty: safeDifficulty, expiresAt, signature };
}

export function verifyPowSolution(params: {
  nonce: string;
  difficulty: number;
  expiresAt: number;
  signature: string;
  solution: string;
}): { ok: true; hash: string } | { ok: false; reason: string } {
  const { nonce, difficulty, expiresAt, signature, solution } = params;

  if (
    typeof nonce !== 'string' ||
    !/^[a-f0-9]{32}$/i.test(nonce) ||
    typeof difficulty !== 'number' ||
    !Number.isInteger(difficulty) ||
    difficulty < 3 ||
    difficulty > 5 ||
    typeof expiresAt !== 'number' ||
    !Number.isFinite(expiresAt) ||
    typeof signature !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(signature) ||
    typeof solution !== 'string' ||
    !/^\d{1,12}$/.test(solution)
  ) {
    return { ok: false, reason: 'Invalid challenge payload.' };
  }

  const now = Date.now();
  if (expiresAt < now) {
    return { ok: false, reason: 'Challenge expired. Please retry.' };
  }
  if (expiresAt > now + CHALLENGE_TTL_MS + 10_000) {
    return { ok: false, reason: 'Invalid challenge expiry.' };
  }

  const expectedSig = hmacSign(`c:${nonce}:${difficulty}:${expiresAt}`);
  if (!timingSafeHexEqual(signature, expectedSig)) {
    return { ok: false, reason: 'Challenge signature mismatch.' };
  }

  if (state.usedNonces.size > MAX_USED_NONCES) {
    for (const [n, exp] of state.usedNonces.entries()) {
      if (exp <= now) state.usedNonces.delete(n);
    }
  }
  if (state.usedNonces.has(nonce)) {
    return { ok: false, reason: 'Challenge already used.' };
  }

  const digest = crypto.createHash('sha256').update(`${nonce}:${solution}`).digest('hex');
  const targetPrefix = '0'.repeat(difficulty);
  if (!digest.startsWith(targetPrefix)) {
    return { ok: false, reason: 'Proof-of-Work check failed.' };
  }

  state.usedNonces.set(nonce, expiresAt);
  return { ok: true, hash: digest };
}

export function createPassToken(nonce: string): { token: string; expiresAt: number } {
  const issuedAt = Date.now();
  const expiresAt = issuedAt + PASS_TTL_MS;
  const tag = nonce.slice(0, 12);
  const payload = `p:${issuedAt}:${expiresAt}:${tag}`;
  const sig = hmacSign(payload);
  return {
    token: `${issuedAt}.${expiresAt}.${tag}.${sig}`,
    expiresAt,
  };
}

export function verifyPassToken(token: string | undefined): { valid: boolean; expiresAt?: number } {
  if (!token || typeof token !== 'string') {
    return { valid: false };
  }
  const parts = token.split('.');
  if (parts.length !== 4) {
    return { valid: false };
  }
  const [issuedRaw, expiresRaw, tag, sig] = parts;
  if (
    !/^\d+$/.test(issuedRaw) ||
    !/^\d+$/.test(expiresRaw) ||
    !/^[a-f0-9]{12}$/i.test(tag) ||
    !/^[a-f0-9]{64}$/i.test(sig)
  ) {
    return { valid: false };
  }
  const expiresAt = Number(expiresRaw);
  const issuedAt = Number(issuedRaw);
  const now = Date.now();
  if (!Number.isFinite(expiresAt) || !Number.isFinite(issuedAt) || expiresAt <= now || issuedAt > now + 60_000) {
    return { valid: false };
  }
  const expectedSig = hmacSign(`p:${issuedAt}:${expiresAt}:${tag}`);
  if (!timingSafeHexEqual(sig, expectedSig)) {
    return { valid: false };
  }
  return { valid: true, expiresAt };
}

export function requireBotCheckPass(req: NextRequest | Request): NextResponse | null {
  const token = extractPassToken(req);
  const status = verifyPassToken(token);
  if (!status.valid) {
    return NextResponse.json(
      {
        error: 'Bot check verification required.',
        code: 'BOT_CHECK_REQUIRED',
      },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  return null;
}
