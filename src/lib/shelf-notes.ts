import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { CustomReadingList, ShelfNote } from '@/types';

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
  { label: 'Obsidian', className: 'bg-gradient-to-br from-gray-700 via-gray-900 to-black' },
  { label: 'Twilight', className: 'bg-gradient-to-br from-rose-400 via-fuchsia-500 to-indigo-500' },
  { label: 'Aurora', className: 'bg-gradient-to-br from-green-300 via-blue-500 to-purple-600' },
  { label: 'Ember', className: 'bg-gradient-to-br from-amber-500 via-orange-600 to-rose-700' },
] as const;

export const REVIEW_PROMPT_SNIPPETS = [
  { label: 'First Impressions', text: 'First impressions:\n' },
  { label: 'Character Arcs', text: 'What stood out about the characters:\n' },
  { label: 'Favorite Scene', text: 'A moment I keep thinking about:\n' },
  { label: 'Final Verdict', text: 'Final thoughts:\n' },
] as const;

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

export function buildShelfNoteShareDraft(note: ShelfNote): string {
  const moodSummary = note.moods && note.moods.length > 0 ? note.moods.slice(0, 2).join(' · ') : note.mood;
  const header = note.headline?.trim()
    ? `${note.headline.trim()} — "${note.storyTitle}"`
    : `My Shelf Note on "${note.storyTitle}"`;

  const lines = [
    header,
    `${formatRatingStarsText(note.rating)} (${formatShelfRatingNumber(note.rating)})${moodSummary ? ` · ${moodSummary}` : ''}`,
  ];

  if (note.favoriteLine?.trim()) {
    lines.push(`"${note.favoriteLine.trim()}"`);
  }
  if (note.note.trim()) {
    lines.push(note.note.trim());
  }
  return lines.join('\n\n');
}
