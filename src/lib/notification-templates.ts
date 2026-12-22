import { db } from '@/lib/firebase';
import { doc, getDoc, setDoc, serverTimestamp, type Firestore } from 'firebase/firestore';
import { isAppOwner } from '@/lib/ownership';

export type NotificationTemplateKey =
  | 'comment'
  | 'comment_reply'
  | 'mention'
  | 'new_chapter'
  | 'story_update'
  | 'new_follower'
  | 'reaction'
  | 'repost'
  | 'new_letter'
  | 'letter_response'
  | 'announcement'
  | 'achievement_unlocked'
  | 'direct_message';

export interface NotificationTemplateEntry {
  key: NotificationTemplateKey;
  label: string;
  description: string;
  enabled: boolean;
  titleTemplate: string;
  bodyTemplate: string;
  exampleMessage: string;
}

export interface NotificationFormatPreset {
  id: string;
  label: string;
  titleTemplate: string;
  bodyTemplate: string;
  exampleMessage?: string;
  createdAt?: string;
}

export interface NotificationAdminConfig {
  brandName: string;
  defaultTitleTemplate: string;
  templates: Record<string, NotificationTemplateEntry>;
  customFormats: NotificationFormatPreset[];
  updatedAt?: any;
  updatedBy?: string;
}

export const NOTIFICATION_TEMPLATES_COLLECTION = 'featuredCarousel';
export const NOTIFICATION_TEMPLATES_DOC_ID = '__notification_templates__';

export const DEFAULT_NOTIFICATION_TEMPLATES: Record<
  NotificationTemplateKey,
  NotificationTemplateEntry
> = {
  comment: {
    key: 'comment',
    label: 'New Comment',
    description: 'Sent when someone comments on a story, post, status, or highlight.',
    enabled: true,
    titleTemplate: '{{actor}}',
    bodyTemplate: '{{message}}',
    exampleMessage: 'commented on your story chapter.',
  },
  comment_reply: {
    key: 'comment_reply',
    label: 'Comment Reply',
    description: 'Sent when someone replies directly to a user comment.',
    enabled: true,
    titleTemplate: '{{actor}}',
    bodyTemplate: '{{message}}',
    exampleMessage: 'replied to your comment.',
  },
  mention: {
    key: 'mention',
    label: 'Mention (@username)',
    description: 'Sent when a user is tagged with @username in a post or comment.',
    enabled: true,
    titleTemplate: '{{actor}}',
    bodyTemplate: '{{message}}',
    exampleMessage: 'mentioned you in a discussion.',
  },
  new_chapter: {
    key: 'new_chapter',
    label: 'New Chapter Published',
    description: 'Sent to your Circle when an author publishes a new chapter.',
    enabled: true,
    titleTemplate: '{{actor}}',
    bodyTemplate: '{{message}}',
    exampleMessage: 'published "Chapter 4" in Highschool Detectives.',
  },
  story_update: {
    key: 'story_update',
    label: 'New Book Published',
    description: 'Sent to your Circle when an author publishes a new book.',
    enabled: true,
    titleTemplate: '{{actor}}',
    bodyTemplate: '{{message}}',
    exampleMessage: 'published a new book: "Midnight File".',
  },
  new_follower: {
    key: 'new_follower',
    label: 'New Circle Member',
    description: 'Sent when another reader adds your profile to their Circle.',
    enabled: true,
    titleTemplate: '{{actor}}',
    bodyTemplate: '{{message}}',
    exampleMessage: 'added you to their Circle.',
  },
  reaction: {
    key: 'reaction',
    label: 'Likes & Reactions',
    description: 'Sent when someone reacts to a thread, status, or post.',
    enabled: true,
    titleTemplate: '{{actor}}',
    bodyTemplate: '{{message}}',
    exampleMessage: 'reacted ❤️ to your post.',
  },
  repost: {
    key: 'repost',
    label: 'Reposts',
    description: 'Sent when someone reposts a user thread or status.',
    enabled: true,
    titleTemplate: '{{actor}}',
    bodyTemplate: '{{message}}',
    exampleMessage: 'reposted your transmission.',
  },
  new_letter: {
    key: 'new_letter',
    label: 'New Reader Letter',
    description: 'Sent when a reader sends a letter to an author.',
    enabled: true,
    titleTemplate: '{{actor}}',
    bodyTemplate: '{{message}}',
    exampleMessage: 'sent you a letter on your story.',
  },
  letter_response: {
    key: 'letter_response',
    label: 'Author Letter Reply',
    description: 'Sent when an author replies to a reader letter.',
    enabled: true,
    titleTemplate: '{{actor}}',
    bodyTemplate: '{{message}}',
    exampleMessage: 'replied to your letter.',
  },
  announcement: {
    key: 'announcement',
    label: 'Broadcasts & Announcements',
    description: 'Sent when platform updates or broadcasts are posted.',
    enabled: true,
    titleTemplate: '{{actor}}',
    bodyTemplate: '{{message}}',
    exampleMessage: 'posted a new announcement.',
  },
  achievement_unlocked: {
    key: 'achievement_unlocked',
    label: 'Achievement Unlocked',
    description: 'Sent automatically when a reader unlocks a milestone.',
    enabled: true,
    titleTemplate: '{{brand}}',
    bodyTemplate: '{{message}}',
    exampleMessage: 'Achievement Unlocked: First Vote!',
  },
  direct_message: {
    key: 'direct_message',
    label: 'Direct Message (Chat)',
    description: 'Sent when a user receives a new private message.',
    enabled: true,
    titleTemplate: '{{actor}}',
    bodyTemplate: '{{message}}',
    exampleMessage: 'Hey, did you read the new chapter?',
  },
};

export function createDefaultNotificationAdminConfig(): NotificationAdminConfig {
  const templates = Object.fromEntries(
    Object.entries(DEFAULT_NOTIFICATION_TEMPLATES).map(([k, v]) => [k, { ...v }])
  ) as Record<string, NotificationTemplateEntry>;

  return {
    brandName: 'DVHIDEOUT',
    defaultTitleTemplate: '{{actor}}',
    templates,
    customFormats: [],
  };
}

function mergeWithDefaults(raw: Partial<NotificationAdminConfig> | undefined): NotificationAdminConfig {
  const base = createDefaultNotificationAdminConfig();
  if (!raw || typeof raw !== 'object') return base;

  const brandName =
    typeof raw.brandName === 'string' && raw.brandName.trim()
      ? raw.brandName.trim()
      : base.brandName;
  const defaultTitleTemplate =
    typeof raw.defaultTitleTemplate === 'string'
      ? raw.defaultTitleTemplate
      : base.defaultTitleTemplate;

  const rawTemplates = (raw.templates || {}) as Record<string, Partial<NotificationTemplateEntry>>;
  // Merge all known default template keys
  (Object.keys(DEFAULT_NOTIFICATION_TEMPLATES) as NotificationTemplateKey[]).forEach((key) => {
    const incoming = rawTemplates[key];
    if (incoming && typeof incoming === 'object') {
      base.templates[key] = {
        ...base.templates[key],
        enabled: typeof incoming.enabled === 'boolean' ? incoming.enabled : base.templates[key].enabled,
        titleTemplate:
          typeof incoming.titleTemplate === 'string'
            ? incoming.titleTemplate
            : base.templates[key].titleTemplate,
        bodyTemplate:
          typeof incoming.bodyTemplate === 'string'
            ? incoming.bodyTemplate
            : base.templates[key].bodyTemplate,
        label:
          typeof incoming.label === 'string' && incoming.label.trim()
            ? incoming.label.trim()
            : base.templates[key].label,
        description:
          typeof incoming.description === 'string'
            ? incoming.description
            : base.templates[key].description,
        exampleMessage:
          typeof incoming.exampleMessage === 'string' && incoming.exampleMessage.trim()
            ? incoming.exampleMessage
            : base.templates[key].exampleMessage,
      };
    }
  });

  // Preserve ANY custom template entries added by the owner
  Object.entries(rawTemplates).forEach(([key, incoming]) => {
    if (key in DEFAULT_NOTIFICATION_TEMPLATES) return;
    if (!incoming || typeof incoming !== 'object') return;
    const safeKey = key.trim();
    if (!safeKey) return;
    base.templates[safeKey] = {
      key: safeKey as NotificationTemplateKey,
      label: typeof incoming.label === 'string' && incoming.label.trim() ? incoming.label.trim() : safeKey,
      description: typeof incoming.description === 'string' ? incoming.description : 'Custom notification format.',
      enabled: typeof incoming.enabled === 'boolean' ? incoming.enabled : true,
      titleTemplate: typeof incoming.titleTemplate === 'string' ? incoming.titleTemplate : '{{actor}}',
      bodyTemplate: typeof incoming.bodyTemplate === 'string' ? incoming.bodyTemplate : '{{message}}',
      exampleMessage: typeof incoming.exampleMessage === 'string' ? incoming.exampleMessage : 'shared a new update.',
    };
  });

  const customFormats: NotificationFormatPreset[] = Array.isArray(raw.customFormats)
    ? raw.customFormats
        .filter((f): f is NotificationFormatPreset => Boolean(f && typeof f === 'object' && f.id && f.label))
        .map((f) => ({
          id: String(f.id).slice(0, 80),
          label: String(f.label).trim().slice(0, 80),
          titleTemplate: typeof f.titleTemplate === 'string' ? f.titleTemplate.slice(0, 140) : '{{actor}}',
          bodyTemplate: typeof f.bodyTemplate === 'string' ? f.bodyTemplate.slice(0, 280) : '{{message}}',
          exampleMessage: typeof f.exampleMessage === 'string' ? f.exampleMessage.slice(0, 160) : 'shared a new update.',
          createdAt: typeof f.createdAt === 'string' ? f.createdAt : new Date().toISOString(),
        }))
    : [];

  return {
    brandName,
    defaultTitleTemplate: defaultTitleTemplate.trim() ? defaultTitleTemplate : '{{actor}}',
    templates: base.templates,
    customFormats,
    ...(raw.updatedAt !== undefined ? { updatedAt: raw.updatedAt } : {}),
    ...(raw.updatedBy !== undefined ? { updatedBy: raw.updatedBy } : {}),
  };
}

let cachedConfig: NotificationAdminConfig | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 60_000;

export function invalidateNotificationAdminConfigCache(): void {
  cachedConfig = null;
  cachedAt = 0;
}

export async function getNotificationAdminConfig(
  forceFresh = false,
  firestoreDb?: Firestore | null
): Promise<NotificationAdminConfig> {
  if (!forceFresh && cachedConfig && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedConfig;
  }

  const activeDb = firestoreDb ?? db;
  if (!activeDb) {
    return createDefaultNotificationAdminConfig();
  }

  try {
    const snap = await getDoc(
      doc(activeDb, NOTIFICATION_TEMPLATES_COLLECTION, NOTIFICATION_TEMPLATES_DOC_ID)
    );
    const merged = snap.exists()
      ? mergeWithDefaults(snap.data() as Partial<NotificationAdminConfig>)
      : createDefaultNotificationAdminConfig();
    cachedConfig = merged;
    cachedAt = Date.now();
    return merged;
  } catch {
    return cachedConfig || createDefaultNotificationAdminConfig();
  }
}

export async function saveNotificationAdminConfig(
  config: NotificationAdminConfig,
  ownerId: string,
  ownerUsername?: string
): Promise<NotificationAdminConfig> {
  if (!db) {
    throw new Error('Could not connect to storage. Please refresh and try again.');
  }
  if (!isAppOwner({ id: ownerId, username: ownerUsername })) {
    throw new Error('Only the owner account can save notification formats.');
  }

  const sanitized = mergeWithDefaults(config);
  sanitized.brandName = sanitized.brandName.trim().slice(0, 60) || 'DVHIDEOUT';
  sanitized.defaultTitleTemplate = sanitized.defaultTitleTemplate.trim().slice(0, 120) || '{{actor}}';

  const cleanTemplates: Record<string, NotificationTemplateEntry> = {};
  Object.entries(sanitized.templates).forEach(([key, entry]) => {
    cleanTemplates[key] = {
      key: entry.key,
      label: (entry.label || key).slice(0, 80),
      description: (entry.description || '').slice(0, 200),
      enabled: Boolean(entry.enabled),
      titleTemplate: (entry.titleTemplate || '{{actor}}').slice(0, 140),
      bodyTemplate: (entry.bodyTemplate || '{{message}}').slice(0, 280),
      exampleMessage: (entry.exampleMessage || 'shared a new update.').slice(0, 160),
    };
  });

  const cleanCustomFormats: NotificationFormatPreset[] = (sanitized.customFormats || []).map((f) => ({
    id: f.id,
    label: f.label.trim().slice(0, 80),
    titleTemplate: (f.titleTemplate || '{{actor}}').slice(0, 140),
    bodyTemplate: (f.bodyTemplate || '{{message}}').slice(0, 280),
    exampleMessage: (f.exampleMessage || 'shared a new update.').slice(0, 160),
    createdAt: f.createdAt || new Date().toISOString(),
  }));

  await setDoc(
    doc(db, NOTIFICATION_TEMPLATES_COLLECTION, NOTIFICATION_TEMPLATES_DOC_ID),
    {
      isSystemConfig: true,
      configKind: 'notification_templates',
      brandName: sanitized.brandName,
      defaultTitleTemplate: sanitized.defaultTitleTemplate,
      templates: cleanTemplates,
      customFormats: cleanCustomFormats,
      updatedBy: ownerId,
      updatedAt: serverTimestamp(),
    }
  );

  const finalConfig: NotificationAdminConfig = {
    brandName: sanitized.brandName,
    defaultTitleTemplate: sanitized.defaultTitleTemplate,
    templates: cleanTemplates,
    customFormats: cleanCustomFormats,
    updatedBy: ownerId,
  };

  cachedConfig = finalConfig;
  cachedAt = Date.now();
  return finalConfig;
}

export function interpolateTemplate(
  template: string,
  vars: {
    actor: string;
    handle?: string;
    message: string;
    brand?: string;
    storyTitle?: string;
    chapterTitle?: string;
  }
): string {
  const brand = vars.brand || 'DVHIDEOUT';
  const handle = vars.handle ? `@${vars.handle.replace(/^@/, '')}` : vars.actor;
  return template
    .replace(/\{\{\s*actor\s*\}\}/gi, vars.actor || brand)
    .replace(/\{\{\s*handle\s*\}\}/gi, handle)
    .replace(/\{\{\s*message\s*\}\}/gi, vars.message || '')
    .replace(/\{\{\s*brand\s*\}\}/gi, brand)
    .replace(/\{\{\s*storyTitle\s*\}\}/gi, vars.storyTitle || '')
    .replace(/\{\{\s*chapterTitle\s*\}\}/gi, vars.chapterTitle || '')
    .trim();
}

export function resolveNotificationContent(
  config: NotificationAdminConfig,
  type: string,
  vars: {
    actorName: string;
    actorUsername?: string;
    rawMessage: string;
    storyTitle?: string;
    chapterTitle?: string;
  }
): { enabled: boolean; title: string; message: string } {
  const mappedKey: NotificationTemplateKey | null =
    type === 'author_announcement'
      ? 'announcement'
      : type in config.templates
        ? (type as NotificationTemplateKey)
        : null;

  const entry = mappedKey ? config.templates[mappedKey] : null;
  if (entry && !entry.enabled) {
    return { enabled: false, title: '', message: vars.rawMessage };
  }

  const templateVars = {
    actor: vars.actorName || config.brandName || 'DVHIDEOUT',
    handle: vars.actorUsername,
    message: vars.rawMessage,
    brand: config.brandName || 'DVHIDEOUT',
    storyTitle: vars.storyTitle,
    chapterTitle: vars.chapterTitle,
  };

  const title = interpolateTemplate(
    entry?.titleTemplate || config.defaultTitleTemplate || '{{actor}}',
    templateVars
  );
  const message = interpolateTemplate(entry?.bodyTemplate || '{{message}}', templateVars);

  return {
    enabled: true,
    title: title || vars.actorName || config.brandName,
    message: message || vars.rawMessage,
  };
}
