import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { Chapter, Story } from '@/types';

const CHAPTER_CONTENT_SUBCOLLECTION = 'chapterContent';

/**
 * In-memory cache so navigating back and forth between chapters or snapshots
 * doesn't re-fetch unchanged chapter body text.
 */
const chapterContentCache = new Map<string, string>();

function makeCacheKey(storyId: string, chapterId: string): string {
  return `${storyId}::${chapterId}`;
}

export function getChapterContentDocRef(storyId: string, chapterId: string) {
  return doc(db, 'stories', storyId, CHAPTER_CONTENT_SUBCOLLECTION, chapterId);
}

/**
 * Reads a chapter's full HTML body from `stories/{storyId}/chapterContent/{chapterId}`
 * when stored externally, or immediately returns the inline `chapter.content` for legacy chapters.
 */
export async function fetchChapterContent(
  storyId: string,
  chapter: Pick<Chapter, 'id' | 'content' | 'hasExternalContent'>,
  options?: { bypassCache?: boolean }
): Promise<string> {
  if (!chapter) return '';
  const inline = typeof chapter.content === 'string' ? chapter.content : '';
  if (!chapter.hasExternalContent) {
    return inline;
  }

  // If offline copy already hydrated content inline, use it directly
  if (inline.length > 0 && !options?.bypassCache) {
    return inline;
  }

  const key = makeCacheKey(storyId, chapter.id);
  if (!options?.bypassCache && chapterContentCache.has(key)) {
    return chapterContentCache.get(key) || '';
  }

  if (!db) return inline;

  try {
    const snap = await getDoc(getChapterContentDocRef(storyId, chapter.id));
    if (snap.exists()) {
      const data = snap.data() as { content?: string };
      const body = typeof data.content === 'string' ? data.content : '';
      chapterContentCache.set(key, body);
      return body;
    }
  } catch {
    // Fall back gracefully to any inline content if offline or rule not yet deployed
  }

  return inline;
}

/**
 * Hydrates all externally stored chapter bodies onto a copy of the Story object
 * (used before saving a story to IndexedDB for offline reading).
 */
export async function hydrateStoryChapters(story: Story): Promise<Story> {
  const chapters = story.chapters || [];
  if (!chapters.some((ch) => ch.hasExternalContent && !ch.content)) {
    return story;
  }

  const hydratedChapters = await Promise.all(
    chapters.map(async (ch) => {
      if (!ch.hasExternalContent || ch.content) return ch;
      const body = await fetchChapterContent(story.id, ch);
      return { ...ch, content: body };
    })
  );

  return { ...story, chapters: hydratedChapters };
}

/**
 * Persists a chapter's full HTML body into `stories/{storyId}/chapterContent/{chapterId}`
 * and writes only lightweight metadata (`content: ''`, `hasExternalContent: true`) on the
 * main `stories/{storyId}` document so long books never hit Firestore's 1 MB document limit.
 *
 * Zero-data-loss safety: if the subcollection write fails (for example, before updated
 * Firestore rules are deployed on the live project), it automatically falls back to saving
 * inline inside `stories/{storyId}.chapters`.
 */
export async function saveChapterWithSubcollectionFallback(params: {
  storyId: string;
  chapterId: string;
  htmlContent: string;
  updatedChapters: Chapter[];
  extraStoryFields?: Record<string, any>;
}): Promise<{ storedExternally: boolean }> {
  const { storyId, chapterId, htmlContent, updatedChapters, extraStoryFields = {} } = params;
  const storyRef = doc(db, 'stories', storyId);

  let storedExternally = false;
  try {
    await setDoc(
      getChapterContentDocRef(storyId, chapterId),
      {
        storyId,
        chapterId,
        content: htmlContent,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    chapterContentCache.set(makeCacheKey(storyId, chapterId), htmlContent);
    storedExternally = true;
  } catch (err: any) {
    // Graceful inline fallback if rules haven't been deployed yet on production project
    const code = err?.code || '';
    if (code === 'permission-denied' || code === 'unavailable') {
      storedExternally = false;
    } else {
      console.warn('Subcollection chapter write failed, falling back inline:', code || err?.message);
      storedExternally = false;
    }
  }

  const chaptersForStoryDoc = updatedChapters.map((c) => {
    if (c.id !== chapterId) {
      // Keep already-externalized sibling chapters lightweight
      if (c.hasExternalContent) {
        return { ...c, content: '' };
      }
      return c;
    }
    if (storedExternally) {
      return { ...c, content: '', hasExternalContent: true };
    }
    return { ...c, content: htmlContent, hasExternalContent: false };
  });

  await updateDoc(storyRef, {
    chapters: chaptersForStoryDoc,
    lastUpdated: serverTimestamp(),
    ...extraStoryFields,
  });

  return { storedExternally };
}
