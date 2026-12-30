import type {
  AuthorSupportChannel,
  AuthorSupportSettings,
  ChapterSupportRequest,
  NotificationType,
  Story,
  SupportChannelProvider,
  UserSummary,
} from '@/types';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';

export interface SupportPreset {
  key: string;
  provider: SupportChannelProvider;
  label: string;
  bankName?: string;
  accountHint: string;
  accentClass: string;
}

export const PH_SUPPORT_PRESETS: SupportPreset[] = [
  {
    key: 'gcash',
    provider: 'gcash',
    label: 'GCash',
    accountHint: '09XX XXX XXXX',
    accentClass: 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/25',
  },
  {
    key: 'maya',
    provider: 'maya',
    label: 'Maya',
    accountHint: '09XX XXX XXXX or @handle',
    accentClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
  },
  {
    key: 'bpi',
    provider: 'bank',
    label: 'BPI',
    bankName: 'Bank of the Philippine Islands (BPI)',
    accountHint: '10-digit account number',
    accentClass: 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25',
  },
  {
    key: 'bdo',
    provider: 'bank',
    label: 'BDO',
    bankName: 'BDO Unibank',
    accountHint: '12-digit account number',
    accentClass: 'bg-blue-600/12 text-blue-600 dark:text-blue-400 border-blue-600/25',
  },
  {
    key: 'unionbank',
    provider: 'bank',
    label: 'UnionBank',
    bankName: 'UnionBank of the Philippines',
    accountHint: '12-digit account number',
    accentClass: 'bg-orange-500/12 text-orange-600 dark:text-orange-400 border-orange-500/25',
  },
  {
    key: 'gotyme',
    provider: 'bank',
    label: 'GoTyme Bank',
    bankName: 'GoTyme Bank',
    accountHint: 'Account number',
    accentClass: 'bg-cyan-500/12 text-cyan-600 dark:text-cyan-400 border-cyan-500/25',
  },
  {
    key: 'seabank',
    provider: 'bank',
    label: 'SeaBank / Maribank',
    bankName: 'SeaBank Philippines',
    accountHint: 'Account or mobile number',
    accentClass: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25',
  },
  {
    key: 'other-bank',
    provider: 'bank',
    label: 'Other PH Bank',
    bankName: '',
    accountHint: 'Bank account number',
    accentClass: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border-indigo-500/25',
  },
  {
    key: 'external',
    provider: 'external',
    label: 'External Tip Site',
    accountHint: 'Link to Ko-fi, Gank, Buy Me a Coffee, QR link, etc.',
    accentClass: 'bg-primary/12 text-primary border-primary/25',
  },
];

export const FREE_DONATION_SITE_EXAMPLES = [
  { name: 'Ko-fi', hint: 'https://ko-fi.com/yourname' },
  { name: 'Buy Me a Coffee', hint: 'https://buymeacoffee.com/yourname' },
  { name: 'Gank', hint: 'https://ganknow.com/yourname' },
  { name: 'Custom QR / Bank Page', hint: 'https://your-free-tip-page.example' },
];

/**
 * Strictly validates that an external donation or QR link uses http: or https:.
 * Rejects javascript:, data:, vbscript:, relative garbage, etc.
 */
export function sanitizeSupportUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Normalizes user-typed donation URLs before saving (e.g. prepends https:// if omitted).
 * Returns empty string if unsafe or invalid.
 */
export function normalizeSupportUrlInput(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const direct = sanitizeSupportUrl(trimmed);
  if (direct) return direct;

  // Reject explicit non-http schemes like javascript:, file:, data:
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return '';
  }

  // Only prepend https:// when it looks like a real hostname with a TLD
  if (/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(\/.*)?$/.test(trimmed)) {
    return sanitizeSupportUrl(`https://${trimmed}`) || '';
  }

  return '';
}

export function getProviderLabel(
  provider: SupportChannelProvider,
  customLabel?: string,
  bankName?: string
): string {
  const cleanLabel = (customLabel || '').trim();
  if (cleanLabel) return cleanLabel;
  if (provider === 'gcash') return 'GCash';
  if (provider === 'maya') return 'Maya';
  if (provider === 'bank') return (bankName || '').trim() || 'PH Bank Transfer';
  if (provider === 'external') return 'External Donations Site';
  return 'In-Kind Support';
}

export function createEmptySupportChannel(preset?: SupportPreset): AuthorSupportChannel {
  const id = `ch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  if (!preset) {
    return {
      id,
      provider: 'gcash',
      label: 'GCash',
      accountName: '',
      accountNumber: '',
      qrImageUrl: '',
      externalUrl: '',
      instructions: '',
    };
  }
  return {
    id,
    provider: preset.provider,
    label: preset.label,
    bankName: preset.bankName || '',
    accountName: '',
    accountNumber: '',
    qrImageUrl: '',
    externalUrl: '',
    instructions: '',
  };
}

export function sanitizeSupportChannel(channel: AuthorSupportChannel): AuthorSupportChannel {
  const safeQr = sanitizeSupportUrl(channel.qrImageUrl) || '';
  const safeExternal = normalizeSupportUrlInput(channel.externalUrl);
  return {
    id: (channel.id || '').trim() || `ch-${Date.now()}`,
    provider: channel.provider || 'other',
    label: getProviderLabel(channel.provider, channel.label, channel.bankName).slice(0, 60),
    bankName: (channel.bankName || '').trim().slice(0, 80),
    accountName: (channel.accountName || '').trim().slice(0, 80),
    accountNumber: (channel.accountNumber || '').trim().slice(0, 80),
    qrImageUrl: safeQr,
    externalUrl: safeExternal,
    instructions: (channel.instructions || '').trim().slice(0, 240),
  };
}

export function normalizeAuthorSupportSettings(
  raw?: Partial<AuthorSupportSettings> | null
): AuthorSupportSettings {
  const channels = Array.isArray(raw?.channels)
    ? raw.channels
        .slice(0, 12)
        .map((ch) => sanitizeSupportChannel(ch))
        .filter(
          (ch) =>
            Boolean(ch.accountNumber) ||
            Boolean(ch.accountName) ||
            Boolean(ch.qrImageUrl) ||
            Boolean(ch.externalUrl) ||
            Boolean(ch.bankName) ||
            Boolean(ch.label)
        )
    : [];

  return {
    enabled: Boolean(raw?.enabled),
    headline: (raw?.headline || '').trim().slice(0, 90),
    message: (raw?.message || '').trim().slice(0, 400),
    externalSupportUrl: normalizeSupportUrlInput(raw?.externalSupportUrl),
    externalPlatformName: (raw?.externalPlatformName || '').trim().slice(0, 60),
    channels,
    defaultChapterSupportLabel: (raw?.defaultChapterSupportLabel || '').trim().slice(0, 80),
    updatedAt: raw?.updatedAt || new Date().toISOString(),
  };
}

export function hasConfiguredAuthorSupport(settings?: AuthorSupportSettings | null): boolean {
  if (!settings || !settings.enabled) return false;
  if (sanitizeSupportUrl(settings.externalSupportUrl)) return true;
  return Array.isArray(settings.channels) && settings.channels.some(
    (ch) =>
      Boolean(ch.accountNumber?.trim()) ||
      Boolean(sanitizeSupportUrl(ch.qrImageUrl)) ||
      Boolean(sanitizeSupportUrl(ch.externalUrl))
  );
}

export interface SubmitChapterSupportInput {
  db: Firestore;
  story: Story;
  chapterId: string;
  chapterOrder: number;
  chapterTitle: string;
  reader: UserSummary;
  requestKind: 'special_access' | 'in_kind_tip';
  provider: SupportChannelProvider;
  channelLabel: string;
  amountText: string;
  referenceCode: string;
  receiptImageUrl?: string;
  note?: string;
  addNotification?: (
    notificationData: Omit<NotificationType, 'id' | 'timestamp' | 'isRead'>
  ) => Promise<void>;
}

export interface SubmitChapterSupportResult {
  requestId: string;
  storageSource: 'chapterSupportRequests' | 'letters';
}

/**
 * Persists a reader's in-kind donation / special-access chapter unlock verification request.
 * Uses `/chapterSupportRequests` primarily, with an automatic graceful fallback to `/letters`
 * (tagged as `letterKind: 'chapter_support'`) if live project security rules reject the new collection.
 */
export async function submitChapterSupportRequest(
  input: SubmitChapterSupportInput
): Promise<SubmitChapterSupportResult> {
  const {
    db,
    story,
    chapterId,
    chapterOrder,
    chapterTitle,
    reader,
    requestKind,
    provider,
    channelLabel,
    amountText,
    referenceCode,
    receiptImageUrl,
    note,
    addNotification,
  } = input;

  const authorId = story.author?.id || '';
  if (!authorId) {
    throw new Error('Author account not found for this story.');
  }

  const cleanAmount = amountText.trim().slice(0, 60);
  const cleanRef = referenceCode.trim().slice(0, 120);
  const cleanNote = (note || '').trim().slice(0, 400);
  const safeReceipt = sanitizeSupportUrl(receiptImageUrl) || '';
  const cleanChannelLabel = channelLabel.trim().slice(0, 60) || getProviderLabel(provider);

  const payload = {
    storyId: story.id,
    storyTitle: (story.title || 'Untitled Story').slice(0, 140),
    chapterId,
    chapterOrder,
    chapterTitle: (chapterTitle || `Part ${chapterOrder}`).slice(0, 140),
    authorId,
    readerId: reader.id,
    reader: {
      id: reader.id,
      username: (reader.username || 'reader').slice(0, 60),
      displayName: (reader.displayName || reader.username || 'Reader').slice(0, 80),
      ...(reader.avatarUrl ? { avatarUrl: reader.avatarUrl } : {}),
    },
    requestKind,
    provider,
    channelLabel: cleanChannelLabel,
    amountText: cleanAmount,
    referenceCode: cleanRef,
    ...(safeReceipt ? { receiptImageUrl: safeReceipt } : {}),
    ...(cleanNote ? { note: cleanNote } : {}),
    status: 'pending' as const,
    createdAt: serverTimestamp(),
  };

  let requestId = '';
  let storageSource: 'chapterSupportRequests' | 'letters' = 'chapterSupportRequests';

  try {
    const ref = await addDoc(collection(db, 'chapterSupportRequests'), payload);
    requestId = ref.id;
  } catch (err: any) {
    const msg = String(err?.message || '').toLowerCase();
    const isPermError = err?.code === 'permission-denied' || msg.includes('insufficient permissions');
    if (!isPermError) {
      throw err;
    }

    // Fallback to existing `/letters` collection when new collection rules haven't been deployed yet
    storageSource = 'letters';
    const summaryLines = [
      requestKind === 'special_access'
        ? `[Special Access Verification] Part ${chapterOrder}: ${chapterTitle}`
        : `[In-Kind Support] Part ${chapterOrder}: ${chapterTitle}`,
      `Channel: ${cleanChannelLabel}`,
      `Contribution: ${cleanAmount || 'In-kind support'}`,
      `Reference: ${cleanRef}`,
      cleanNote ? `Message: ${cleanNote}` : '',
      safeReceipt ? `Receipt: ${safeReceipt}` : '',
    ].filter(Boolean);

    const letterRef = await addDoc(collection(db, 'letters'), {
      storyId: story.id,
      storyTitle: (story.title || 'Untitled Story').slice(0, 140),
      chapterId,
      chapterTitle: (chapterTitle || `Part ${chapterOrder}`).slice(0, 140),
      authorId,
      author: {
        id: story.author.id,
        username: story.author.username || 'author',
        displayName: story.author.displayName || story.author.username || 'Author',
        ...(story.author.avatarUrl ? { avatarUrl: story.author.avatarUrl } : {}),
      },
      reader: payload.reader,
      content: summaryLines.join('\n'),
      visibility: 'private',
      timestamp: serverTimestamp(),
      isPinned: false,
      isReadByAuthor: false,
      letterKind: 'chapter_support',
      supportMeta: {
        chapterOrder,
        requestKind,
        provider,
        channelLabel: cleanChannelLabel,
        amountText: cleanAmount,
        referenceCode: cleanRef,
        ...(safeReceipt ? { receiptImageUrl: safeReceipt } : {}),
        ...(cleanNote ? { note: cleanNote } : {}),
        status: 'pending',
      },
    });
    requestId = letterRef.id;
  }

  if (addNotification && authorId !== reader.id) {
    const actorName = reader.displayName || `@${reader.username}`;
    const actionPhrase =
      requestKind === 'special_access'
        ? `sent an in-kind contribution (${cleanChannelLabel}${cleanAmount ? ` • ${cleanAmount}` : ''}) to unlock "${chapterTitle}" in "${story.title}".`
        : `sent an in-kind tip (${cleanChannelLabel}${cleanAmount ? ` • ${cleanAmount}` : ''}) on "${story.title}".`;

    await addNotification({
      userId: authorId,
      type: 'chapter_support',
      message: `${actorName} ${actionPhrase}`,
      link: `/write/edit-details?storyId=${story.id}&tab=chapters`,
      actor: payload.reader,
    }).catch(() => {});
  }

  return { requestId, storageSource };
}

/**
 * Fetches chapter support / special access requests for an author's story (or chapter),
 * combining primary `chapterSupportRequests` and fallback `letters` records.
 */
export async function fetchStoryChapterSupportRequests(
  db: Firestore,
  storyId: string,
  authorId: string,
  chapterId?: string
): Promise<ChapterSupportRequest[]> {
  const results: ChapterSupportRequest[] = [];

  try {
    const reqQuery = query(
      collection(db, 'chapterSupportRequests'),
      where('authorId', '==', authorId),
      where('storyId', '==', storyId),
      limit(60)
    );
    const snap = await getDocs(reqQuery);
    snap.docs.forEach((docSnap) => {
      const data = docSnap.data() as any;
      if (chapterId && data.chapterId !== chapterId) return;
      results.push({
        id: docSnap.id,
        storyId: data.storyId,
        storyTitle: data.storyTitle || '',
        chapterId: data.chapterId,
        chapterOrder: Number(data.chapterOrder) || 1,
        chapterTitle: data.chapterTitle || 'Untitled Part',
        authorId: data.authorId,
        readerId: data.readerId || data.reader?.id || '',
        reader: data.reader || { id: data.readerId || '', username: 'reader' },
        requestKind: data.requestKind || 'special_access',
        provider: data.provider || 'other',
        channelLabel: data.channelLabel || 'Support',
        amountText: data.amountText || '',
        referenceCode: data.referenceCode || '',
        receiptImageUrl: data.receiptImageUrl,
        note: data.note,
        status: data.status || 'pending',
        storageSource: 'chapterSupportRequests',
        createdAt: data.createdAt,
        reviewedAt: data.reviewedAt,
      });
    });
  } catch {
    // Primary collection may not be enabled yet; continue to fallback query cleanly
  }

  try {
    const lettersQuery = query(
      collection(db, 'letters'),
      where('authorId', '==', authorId),
      where('storyId', '==', storyId),
      limit(60)
    );
    const letterSnap = await getDocs(lettersQuery);
    letterSnap.docs.forEach((docSnap) => {
      const data = docSnap.data() as any;
      if (data.letterKind !== 'chapter_support' || !data.supportMeta) return;
      if (chapterId && data.chapterId !== chapterId) return;
      const meta = data.supportMeta;
      results.push({
        id: docSnap.id,
        storyId: data.storyId,
        storyTitle: data.storyTitle || '',
        chapterId: data.chapterId,
        chapterOrder: Number(meta.chapterOrder) || 1,
        chapterTitle: data.chapterTitle || 'Untitled Part',
        authorId: data.authorId,
        readerId: data.reader?.id || '',
        reader: data.reader || { id: '', username: 'reader' },
        requestKind: meta.requestKind || 'special_access',
        provider: meta.provider || 'other',
        channelLabel: meta.channelLabel || 'Support',
        amountText: meta.amountText || '',
        referenceCode: meta.referenceCode || '',
        receiptImageUrl: meta.receiptImageUrl,
        note: meta.note,
        status: meta.status || 'pending',
        storageSource: 'letters',
        createdAt: data.timestamp,
        reviewedAt: meta.reviewedAt,
      });
    });
  } catch {
    // Ignore secondary read failure
  }

  return results.sort((a, b) => {
    const statusWeight = (s: ChapterSupportRequest['status']) =>
      s === 'pending' ? 0 : s === 'approved' ? 1 : 2;
    const diff = statusWeight(a.status) - statusWeight(b.status);
    if (diff !== 0) return diff;
    const aMs = a.createdAt?.toMillis?.() ?? new Date(a.createdAt || 0).getTime() ?? 0;
    const bMs = b.createdAt?.toMillis?.() ?? new Date(b.createdAt || 0).getTime() ?? 0;
    return bMs - aMs;
  });
}

/**
 * Author approves or declines a reader's special-access support request.
 * On approve: grants the reader access by adding `readerId` to `chapter.invitedUserIds`
 * on the story document, updates request status, and sends a confirmation notification.
 */
export async function reviewChapterSupportRequest(params: {
  db: Firestore;
  request: ChapterSupportRequest;
  decision: 'approved' | 'declined';
  authorSummary: UserSummary;
  addNotification?: (
    notificationData: Omit<NotificationType, 'id' | 'timestamp' | 'isRead'>
  ) => Promise<void>;
}): Promise<void> {
  const { db, request, decision, authorSummary, addNotification } = params;

  if (decision === 'approved') {
    const storyRef = doc(db, 'stories', request.storyId);
    const storySnap = await getDoc(storyRef);
    if (storySnap.exists()) {
      const storyData = storySnap.data() as Story;
      const chapters = Array.isArray(storyData.chapters) ? storyData.chapters : [];
      const updatedChapters = chapters.map((ch) => {
        if (ch.id !== request.chapterId) return ch;
        const currentInvited = Array.isArray(ch.invitedUserIds) ? ch.invitedUserIds : [];
        const nextInvited = currentInvited.includes(request.readerId)
          ? currentInvited
          : [...currentInvited, request.readerId];
        return {
          ...ch,
          invitedUserIds: nextInvited,
        };
      });
      await updateDoc(storyRef, {
        chapters: updatedChapters,
        lastUpdated: serverTimestamp(),
      });
    }
  }

  if (request.storageSource === 'letters') {
    await updateDoc(doc(db, 'letters', request.id), {
      isReadByAuthor: true,
      'supportMeta.status': decision,
      'supportMeta.reviewedAt': serverTimestamp(),
    });
  } else {
    await updateDoc(doc(db, 'chapterSupportRequests', request.id), {
      status: decision,
      reviewedAt: serverTimestamp(),
    });
  }

  if (addNotification && request.readerId) {
    const authorLabel = authorSummary.displayName || `@${authorSummary.username}`;
    const msg =
      decision === 'approved'
        ? `${authorLabel} approved your special access for Part ${request.chapterOrder}: "${request.chapterTitle}" in "${request.storyTitle}".`
        : `${authorLabel} reviewed your special-access request for "${request.chapterTitle}" in "${request.storyTitle}". Please check or contact the author.`;

    await addNotification({
      userId: request.readerId,
      type: 'chapter_support',
      message: msg,
      link: `/stories/${request.storyId}/read/${request.chapterId}`,
      actor: authorSummary,
    }).catch(() => {});
  }
}
