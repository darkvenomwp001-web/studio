import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import type { NotificationType, User } from '@/types';

const TYPE_TO_SETTING_KEY: Partial<Record<NotificationType['type'], keyof NonNullable<User['notificationSettings']>>> = {
  new_follower: 'emailOnNewFollower',
  comment_reply: 'emailOnCommentReply',
  comment: 'emailOnCommentReply',
  mention: 'emailOnCommentReply',
  new_letter: 'emailOnNewLetter',
  letter_response: 'emailOnNewLetter',
  announcement: 'emailOnNews',
  author_announcement: 'emailOnNews',
  app_update: 'emailOnNews',
  notice_update: 'emailOnNews',
  new_chapter: 'emailOnNews',
  story_update: 'emailOnNews',
};

const DEFAULT_ENABLED_MAP: Record<keyof NonNullable<User['notificationSettings']>, boolean> = {
  emailOnNewFollower: true,
  emailOnCommentReply: true,
  emailOnNewLetter: true,
  emailOnNews: false,
};

export interface SendEmailPayload {
  to: string;
  subject: string;
  message: string;
  actionUrl?: string;
  recipientId?: string;
}

export async function sendEmailDirect(payload: SendEmailPayload): Promise<{
  delivered: boolean;
  configured: boolean;
  error?: string;
}> {
  try {
    const idToken = await auth.currentUser?.getIdToken().catch(() => null);
    if (!idToken) {
      return {
        delivered: false,
        configured: true,
        error: 'Please sign in to send email notifications.',
      };
    }
    const res = await fetch('/api/email/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        delivered: false,
        configured: Boolean(data?.configured ?? res.status !== 503),
        error: typeof data?.error === 'string' ? data.error : 'Unable to send email right now.',
      };
    }
    return {
      delivered: Boolean(data?.delivered),
      configured: Boolean(data?.configured ?? true),
    };
  } catch {
    return {
      delivered: false,
      configured: true,
      error: 'Network error while sending email.',
    };
  }
}

export async function fetchEmailDeliveryStatus(): Promise<{ configured: boolean }> {
  try {
    const res = await fetch('/api/email/send', { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    return { configured: Boolean(data?.configured) };
  } catch {
    return { configured: false };
  }
}

export async function sendNotificationEmailIfEnabled(params: {
  recipientId: string;
  type: NotificationType['type'];
  subject: string;
  message: string;
  link?: string;
}): Promise<void> {
  if (!db || !params.recipientId) return;
  const settingKey = TYPE_TO_SETTING_KEY[params.type];
  if (!settingKey) return;

  try {
    const userSnap = await getDoc(doc(db, 'users', params.recipientId));
    if (!userSnap.exists()) return;
    const recipient = userSnap.data() as Partial<User>;
    const recipientEmail = typeof recipient.email === 'string' ? recipient.email.trim() : '';
    if (!recipientEmail) return;

    const settings = recipient.notificationSettings;
    const isEnabled =
      typeof settings?.[settingKey] === 'boolean'
        ? Boolean(settings[settingKey])
        : DEFAULT_ENABLED_MAP[settingKey];

    if (!isEnabled) return;

    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : '';
    const fullUrl =
      params.link && params.link.startsWith('http')
        ? params.link
        : origin && params.link
          ? `${origin}${params.link.startsWith('/') ? '' : '/'}${params.link}`
          : origin || undefined;

    await sendEmailDirect({
      to: recipientEmail,
      recipientId: params.recipientId,
      subject: params.subject,
      message: params.message,
      actionUrl: fullUrl,
    });
  } catch {
    // Non-blocking: in-app & push notifications must never fail if email lookup fails.
  }
}
