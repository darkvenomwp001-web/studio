import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase-server';
import { verifyFirebaseBearerToken } from '@/lib/push-server';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';
import { requireBotCheckPass } from '@/lib/bot-check-server';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const APP_OWNER_UIDS = new Set(['rpTmIq5pnKc91aSSgMJiF26zIYy2', 'system_admin_id']);
const APP_OWNER_EMAIL = 'kyosukeguinto29@gmail.com';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeActionUrl(raw: string): string {
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function isAppOwner(caller: { uid: string; email?: string; emailVerified?: boolean }): boolean {
  if (APP_OWNER_UIDS.has(caller.uid)) return true;
  if (
    caller.emailVerified === true &&
    typeof caller.email === 'string' &&
    caller.email.toLowerCase() === APP_OWNER_EMAIL
  ) {
    return true;
  }
  return false;
}

export async function POST(req: NextRequest) {
  const botBlock = requireBotCheckPass(req);
  if (botBlock) return botBlock;

  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`email:ip:${ip}`, 15, 10 * 60 * 1000);
  if (!ipLimit.allowed) {
    return rateLimitResponse(ipLimit.retryAfterSec);
  }

  const caller = await verifyFirebaseBearerToken(req);
  if (!caller) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const userLimit = checkRateLimit(`email:user:${caller.uid}`, 5, 10 * 60 * 1000);
  if (!userLimit.allowed) {
    return rateLimitResponse(userLimit.retryAfterSec);
  }

  try {
    const callerSnap = await getDoc(doc(db, 'users', caller.uid));
    if (callerSnap.exists() && callerSnap.data()?.isBanned === true) {
      return NextResponse.json({ error: 'Account suspended.' }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: 'Unable to verify account status.' }, { status: 503 });
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const to = typeof body.to === 'string' ? body.to.trim() : '';
    const recipientId = typeof body.recipientId === 'string' ? body.recipientId.trim() : '';
    const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 140) : '';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
    const actionUrl = typeof body.actionUrl === 'string' ? body.actionUrl.trim().slice(0, 300) : '';

    if (!to || to.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return NextResponse.json({ error: 'A valid recipient email address is required.' }, { status: 400 });
    }
    if (!subject || !message) {
      return NextResponse.json({ error: 'Subject and message are required.' }, { status: 400 });
    }

    // Prevent arbitrary email relay: only owners, self-tests, or verified DVHIDEOUT recipients
    const normalizedTo = to.toLowerCase();
    const isSelf = typeof caller.email === 'string' && caller.email.toLowerCase() === normalizedTo;
    let isAuthorizedRecipient = isAppOwner(caller) || isSelf;

    if (!isAuthorizedRecipient && recipientId && recipientId.length <= 128 && !recipientId.includes('/')) {
      try {
        const recipientSnap = await getDoc(doc(db, 'users', recipientId));
        if (recipientSnap.exists()) {
          const recipientData = recipientSnap.data();
          const storedEmail = typeof recipientData?.email === 'string' ? recipientData.email.trim().toLowerCase() : '';
          if (recipientData?.isBanned !== true && storedEmail && storedEmail === normalizedTo) {
            isAuthorizedRecipient = true;
          }
        }
      } catch {
        return NextResponse.json({ error: 'Unable to verify recipient.' }, { status: 503 });
      }
    }

    if (!isAuthorizedRecipient) {
      return NextResponse.json({ error: 'Not authorized to send email to that address.' }, { status: 403 });
    }

    const resendApiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.EMAIL_FROM || 'DVHIDEOUT <notifications@dvhideout.app>';

    if (!resendApiKey) {
      return NextResponse.json(
        {
          delivered: false,
          configured: false,
          error:
            'Email delivery service is not connected yet. Add RESEND_API_KEY (and optional EMAIL_FROM) in your server environment to send live emails.',
        },
        { status: 503 }
      );
    }

    const safeSubject = escapeHtml(subject);
    const safeMessage = escapeHtml(message).replace(/\n/g, '<br/>');
    const safeUrl = sanitizeActionUrl(actionUrl);

    const html = `
      <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#0b0b0f;color:#f4f4f5;border-radius:16px;">
        <div style="margin-bottom:20px;font-weight:800;font-size:18px;letter-spacing:0.06em;">DVHIDEOUT</div>
        <h2 style="margin:0 0 12px;font-size:20px;color:#ffffff;">${safeSubject}</h2>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#d4d4d8;">${safeMessage}</p>
        ${
          safeUrl
            ? `<a href="${escapeHtml(safeUrl)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#f97316;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;">Open DVHIDEOUT</a>`
            : ''
        }
        <hr style="border:none;border-top:1px solid #27272a;margin:28px 0 14px;" />
        <p style="margin:0;font-size:12px;color:#71717a;">You received this email because you enabled Email Notifications in DVHIDEOUT Settings.</p>
      </div>
    `;

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject,
        html,
        text: `${subject}\n\n${message}${safeUrl ? `\n\nOpen: ${safeUrl}` : ''}`,
      }),
      signal: AbortSignal.timeout(8000),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return NextResponse.json(
        {
          delivered: false,
          configured: true,
          error: 'Email provider rejected the delivery request.',
        },
        { status: 502 }
      );
    }

    return NextResponse.json({ delivered: true, configured: true, id: data?.id || null });
  } catch {
    return NextResponse.json({ error: 'Unable to send email right now.' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`email:status:${ip}`, 30, 60 * 1000);
  if (!ipLimit.allowed) {
    return rateLimitResponse(ipLimit.retryAfterSec);
  }
  return NextResponse.json(
    {
      configured: Boolean(process.env.RESEND_API_KEY),
    },
    {
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}
