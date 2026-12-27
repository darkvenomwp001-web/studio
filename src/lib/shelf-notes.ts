import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { CANONICAL_APP_ORIGIN } from '@/lib/app-version';
import type { CustomReadingList, SharedShelfNoteSnapshot, ShelfNote } from '@/types';

export interface LibraryMetaStorage {
  archivedStoryIds: string[];
  starredStoryIds: string[];
  customReadingLists: CustomReadingList[];
  shelfNotes: ShelfNote[];
}

export const SHELF_MOOD_OPTIONS = [
  'Masterpiece',
  'Page-Turner',
  'Emotional',
  'Comfort Read',
  'Dark & Gripping',
  'Mind-Bending',
  'Cozy',
  'Slow Burn',
  'Heartbreaking',
  'Witty',
  'Unfinished Thoughts',
] as const;

export const SHELF_STANDOUT_OPTIONS = [
  'Worldbuilding',
  'Character Chemistry',
  'Dialogue',
  'Plot Twists',
  'Pacing',
  'Atmosphere',
  'Prose Style',
  'Ending',
] as const;

export const READING_STATE_OPTIONS: Array<{
  id: NonNullable<ShelfNote['readingState']>;
  label: string;
}> = [
  { id: 'reading', label: 'Reading' },
  { id: 'completed', label: 'Completed' },
  { id: 'paused', label: 'On Hold' },
  { id: 'rereading', label: 'Re-reading' },
  { id: 'dnf', label: 'Stopped' },
];

export const SHELF_STATUS_GRADIENTS = [
  { label: 'Midnight', className: 'bg-gradient-to-br from-slate-900 via-zinc-900 to-neutral-950' },
  { label: 'Velvet', className: 'bg-gradient-to-br from-rose-700 via-fuchsia-900 to-indigo-950' },
  { label: 'Ocean', className: 'bg-gradient-to-br from-sky-800 via-indigo-900 to-slate-950' },
  { label: 'Forest', className: 'bg-gradient-to-br from-emerald-800 via-teal-900 to-zinc-950' },
  { label: 'Amber', className: 'bg-gradient-to-br from-amber-700 via-orange-800 to-stone-950' },
] as const;

export const REVIEW_PROMPT_SNIPPETS = [
  { label: 'First Impressions', text: 'First impressions:\n' },
  { label: 'Character Arcs', text: 'What stood out about the characters:\n' },
  { label: 'Favorite Scene', text: 'A moment I keep thinking about:\n' },
  { label: 'Final Verdict', text: 'Final thoughts:\n' },
] as const;

export type FeedCaptionPreset = 'clean' | 'quote' | 'verdict';

export function getLibraryMetaStorageKey(uid?: string | null) {
  return `dvhideout_library_meta_${uid || 'guest'}`;
}

export function readLocalLibraryMeta(uid?: string | null): Partial<LibraryMetaStorage> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(getLibraryMetaStorageKey(uid));
    return raw ? (JSON.parse(raw) as Partial<LibraryMetaStorage>) : {};
  } catch {
    return {};
  }
}

export function writeLocalLibraryMeta(uid: string | null | undefined, meta: LibraryMetaStorage) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getLibraryMetaStorageKey(uid), JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

export function sanitizeForFirestore<T>(val: T): T {
  return JSON.parse(JSON.stringify(val));
}

export async function persistShelfNotesList(
  notes: ShelfNote[],
  options: {
    userId?: string | null;
    isOffline?: boolean;
    fallbackMeta?: Partial<LibraryMetaStorage>;
  }
): Promise<void> {
  const { userId, isOffline, fallbackMeta } = options;
  const currentLocal = readLocalLibraryMeta(userId);
  const nextMeta: LibraryMetaStorage = {
    archivedStoryIds: fallbackMeta?.archivedStoryIds ?? currentLocal.archivedStoryIds ?? [],
    starredStoryIds: fallbackMeta?.starredStoryIds ?? currentLocal.starredStoryIds ?? [],
    customReadingLists: fallbackMeta?.customReadingLists ?? currentLocal.customReadingLists ?? [],
    shelfNotes: notes,
  };

  writeLocalLibraryMeta(userId, nextMeta);

  if (!userId || !db || isOffline) return;
  try {
    await updateDoc(doc(db, 'users', userId), sanitizeForFirestore({ shelfNotes: notes }));
  } catch {
    // Local cache preserves note immediately if offline or momentarily disconnected
  }
}

export function formatRatingStarsText(rating: number): string {
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  return `${'★'.repeat(filled)}${'☆'.repeat(5 - filled)}`;
}

export function formatShelfRatingNumber(rating: number): string {
  return Number.isInteger(rating) ? `${rating}/5` : `${rating.toFixed(1)}/5`;
}

export function getReadingStateLabel(state?: ShelfNote['readingState']): string | undefined {
  if (!state) return undefined;
  return READING_STATE_OPTIONS.find((item) => item.id === state)?.label;
}

export function buildSharedShelfNoteSnapshot(
  note: ShelfNote,
  options?: { overrideSpoilers?: boolean }
): SharedShelfNoteSnapshot {
  const moods =
    note.moods && note.moods.length > 0
      ? note.moods
      : note.mood
      ? [note.mood]
      : undefined;

  return sanitizeForFirestore({
    storyId: note.storyId,
    storyTitle: note.storyTitle,
    coverImageUrl: note.coverImageUrl || '',
    authorUsername: note.authorUsername || '',
    rating: note.rating,
    readingState: note.readingState,
    startedAt: note.startedAt,
    finishedAt: note.finishedAt,
    recommend: note.recommend,
    containsSpoilers:
      typeof options?.overrideSpoilers === 'boolean'
        ? options.overrideSpoilers
        : Boolean(note.containsSpoilers),
    headline: note.headline?.trim() || undefined,
    note: (note.note || '').trim(),
    moods,
    favoriteLine: note.favoriteLine?.trim() || undefined,
    favoriteMoment: note.favoriteMoment?.trim() || undefined,
    lovedMost: note.lovedMost && note.lovedMost.length > 0 ? note.lovedMost : undefined,
    critiqueNotes: note.critiqueNotes?.trim() || undefined,
    subRatings: note.subRatings,
    extraNotesCount: note.extraNotes?.length || 0,
    updatedAt: note.updatedAt || new Date().toISOString(),
  });
}

function truncateExcerpt(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen).trimEnd()}…`;
}

export function buildFeedCaptionPreset(
  note: ShelfNote,
  preset: FeedCaptionPreset,
  directReviewUrl?: string
): string {
  const score = formatShelfRatingNumber(note.rating);
  const statusLabel = getReadingStateLabel(note.readingState);
  const moods = note.moods && note.moods.length > 0 ? note.moods : note.mood ? [note.mood] : [];
  const primaryMood = moods[0];
  const noteExcerpt = note.containsSpoilers
    ? 'Contains spoilers — open the full review preview to read my thoughts.'
    : truncateExcerpt(note.note || note.favoriteMoment || '', 190);

  let body = '';
  if (preset === 'quote') {
    if (note.favoriteLine?.trim()) {
      body = `“${truncateExcerpt(note.favoriteLine, 180)}”`;
      if (note.headline?.trim()) {
        body += `\n\n${note.headline.trim()} — rated ${score} on "${note.storyTitle}".`;
      } else {
        body += `\n\nRated ${score} on "${note.storyTitle}".`;
      }
    } else {
      body = note.headline?.trim()
        ? `${note.headline.trim()}\n\nJust rated "${note.storyTitle}" ${score}.`
        : `Just rated "${note.storyTitle}" ${score}.`;
      if (noteExcerpt) body += `\n\n${noteExcerpt}`;
    }
  } else if (preset === 'verdict') {
    const metaParts = [score, statusLabel, primaryMood].filter(Boolean);
    body = `Finished thoughts on "${note.storyTitle}" (${metaParts.join(' · ')})`;
    if (note.recommend === 'yes') body += '\nWould recommend this read.';
    else if (note.recommend === 'maybe') body += '\nMixed feelings — worth a look depending on your mood.';
    if (note.lovedMost && note.lovedMost.length > 0) {
      body += `\nStandouts: ${note.lovedMost.slice(0, 3).join(', ')}.`;
    }
  } else {
    if (note.headline?.trim()) {
      body = note.headline.trim();
      if (noteExcerpt) body += `\n\n${noteExcerpt}`;
    } else if (noteExcerpt) {
      body = noteExcerpt;
    } else {
      body = `Shared my review of "${note.storyTitle}" (${score}).`;
    }
  }

  if (directReviewUrl?.trim()) {
    return `${body.trim()}\n\n${directReviewUrl.trim()}`;
  }
  return body.trim();
}

export function buildStatusCardExcerpt(note: ShelfNote): string {
  if (note.containsSpoilers) {
    return note.headline?.trim() || 'Spoiler review — tap below to read.';
  }
  if (note.favoriteLine?.trim()) {
    return truncateExcerpt(note.favoriteLine, 140);
  }
  if (note.headline?.trim()) {
    return truncateExcerpt(note.headline, 120);
  }
  if (note.note?.trim()) {
    return truncateExcerpt(note.note, 150);
  }
  return `Rated ${formatShelfRatingNumber(note.rating)}`;
}

export function buildShelfNoteShareDraft(note: ShelfNote): string {
  return buildFeedCaptionPreset(note, 'clean');
}

export function sanitizeReviewSlug(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function buildDefaultReviewSlug(storyTitle: string, username?: string): string {
  const titlePart = sanitizeReviewSlug(storyTitle).slice(0, 32).replace(/-+$/g, '');
  const userPart = username ? sanitizeReviewSlug(username).slice(0, 14).replace(/-+$/g, '') : '';
  const combined = [titlePart || 'book-review', userPart].filter(Boolean).join('-');
  return sanitizeReviewSlug(combined) || 'book-review';
}

export function buildCanonicalReviewPath(slugOrId: string): string {
  const clean = encodeURIComponent(slugOrId.trim());
  return `/reviews/${clean}`;
}

export function buildCanonicalReviewUrl(slugOrId: string): string {
  return `${CANONICAL_APP_ORIGIN}${buildCanonicalReviewPath(slugOrId)}`;
}

