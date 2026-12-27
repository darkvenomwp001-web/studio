import type { Story, ReadingListItem } from '@/types';
import { db } from '@/lib/firebase';
import { doc, getDoc, getDocFromServer } from 'firebase/firestore';
import { hydrateStoryChapters } from '@/lib/chapter-storage';

const DB_NAME = 'd4rkv3nom_offline_v1';
const DB_VERSION = 1;
const STORIES_STORE = 'stories';
const PROGRESS_STORE = 'progress';
const MEDIA_CACHE_NAME = 'd4rkv3nom-media-v2';

export interface OfflineStory extends Story {
  savedAt: number;
}

export interface ReadingProgress {
  storyId: string;
  chapterId: string;
  chapterTitle: string;
  chapterOrder: number;
  scrollProgress: number;
  updatedAt: number;
}

/**
 * Safely parses Firestore Timestamps, plain {seconds, nanoseconds} objects,
 * ISO strings, numbers, or Date instances into a JS Date.
 */
export function parseSafeTimestamp(val: any): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val?.toDate === 'function') {
    const d = val.toDate();
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === 'object' && typeof val.seconds === 'number') {
    const d = new Date(val.seconds * 1000);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Recursively converts Firestore Timestamp objects into plain JSON-safe objects
 * so stories can be stored cleanly in IndexedDB without losing date values.
 */
function serializeForStorage<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof (value as any).toDate === 'function') {
    return (value as any).toDate().toISOString() as unknown as T;
  }
  if (value instanceof Date) {
    return value.toISOString() as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => serializeForStorage(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    if (
      typeof (value as any).seconds === 'number' &&
      typeof (value as any).nanoseconds === 'number' &&
      Object.keys(value).length <= 3
    ) {
      return new Date((value as any).seconds * 1000).toISOString() as unknown as T;
    }
    const result: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined && typeof v !== 'function') {
        result[k] = serializeForStorage(v);
      }
    }
    return result as T;
  }
  return value;
}

const PAGES_CACHE_NAME = 'd4rkv3nom-pages-v3';
const STATIC_CACHE_NAME = 'd4rkv3nom-static-v3';

let dbOpenPromise: Promise<IDBDatabase> | null = null;

function openOfflineDB(): Promise<IDBDatabase> {
  if (dbOpenPromise) return dbOpenPromise;
  dbOpenPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      dbOpenPromise = null;
      reject(new Error('IndexedDB is not supported in this environment.'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const database = (event.target as IDBOpenDBRequest).result;
      if (!database.objectStoreNames.contains(STORES.STORIES)) {
        database.createObjectStore(STORES.STORIES, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(STORES.PROGRESS)) {
        database.createObjectStore(STORES.PROGRESS, { keyPath: 'storyId' });
      }
    };

    request.onsuccess = () => {
      const database = request.result;
      database.onclose = () => {
        dbOpenPromise = null;
      };
      resolve(database);
    };
    request.onerror = () => {
      dbOpenPromise = null;
      reject(request.error || new Error('Failed to open offline database.'));
    };
  });
  return dbOpenPromise;
}

const STORES = {
  STORIES: STORIES_STORE,
  PROGRESS: PROGRESS_STORE,
};

async function cacheMediaAsset(url?: string): Promise<void> {
  if (!url || typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cache = await caches.open(MEDIA_CACHE_NAME);
    const existing = await cache.match(url);
    if (existing) return;
    const response = await fetch(url, { mode: 'no-cors' });
    if (response) {
      await cache.put(url, response);
    }
  } catch {
    // Best-effort image caching; ignore CORS or transient failures
  }
}

async function warmHtmlAndStaticChunks(route: string): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const res = await fetch(route, { credentials: 'same-origin' });
    if (!res || !res.ok) return;

    const pagesCache = await caches.open(PAGES_CACHE_NAME);
    await pagesCache.put(route, res.clone());

    const html = await res.text();
    const assetMatches = html.match(/\/_next\/static\/[^"'\s<>)]+/g) || [];
    const uniqueAssets = Array.from(new Set(assetMatches));
    if (uniqueAssets.length > 0) {
      const staticCache = await caches.open(STATIC_CACHE_NAME);
      await Promise.allSettled(
        uniqueAssets.map(async (assetUrl) => {
          const existing = await staticCache.match(assetUrl);
          if (existing) return;
          const assetRes = await fetch(assetUrl, { credentials: 'same-origin' });
          if (assetRes && assetRes.ok) {
            await staticCache.put(assetUrl, assetRes);
          }
        })
      );
    }
  } catch {
    // Best-effort warming
  }
}

async function warmReaderRouteCache(story: Story): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const publishedChapters = (story.chapters || [])
      .filter((ch) => ch.status === 'Published' || ch.accessType === 'premium')
      .sort((a, b) => a.order - b.order);

    const routesToWarm = ['/library'];
    if (publishedChapters.length > 0) {
      // Warm up first chapter and up to first 5 chapters to ensure reader chunks & shell are cached
      for (const ch of publishedChapters.slice(0, 5)) {
        routesToWarm.push(`/stories/${story.id}/read/${ch.id}`);
      }
    } else if (story.chapters?.length > 0) {
      routesToWarm.push(`/stories/${story.id}/read/${story.chapters[0].id}`);
    }

    await Promise.allSettled(routesToWarm.map((route) => warmHtmlAndStaticChunks(route)));
  } catch {
    // Best-effort warming
  }
}

/**
 * Fetches the freshest story document (if online) and persists it + its assets
 * to IndexedDB and Cache Storage for reliable offline reading.
 */
export async function saveStoryOffline(
  storyOrId: Story | ReadingListItem | string,
  options?: { silent?: boolean }
): Promise<OfflineStory> {
  const storyId = String(typeof storyOrId === 'string' ? storyOrId : storyOrId.id).trim();
  let fullStory: Story | null = typeof storyOrId === 'string' ? null : (storyOrId as Story);

  if (db && typeof navigator !== 'undefined' && navigator.onLine) {
    try {
      const storyRef = doc(db, 'stories', storyId);
      const snap = await getDocFromServer(storyRef).catch(() => getDoc(storyRef));
      if (snap.exists()) {
        fullStory = { id: snap.id, ...snap.data() } as Story;
      }
    } catch {
      // Fall back to provided story object or cached doc
      if (db) {
        try {
          const snap = await getDoc(doc(db, 'stories', storyId));
          if (snap.exists()) {
            fullStory = { id: snap.id, ...snap.data() } as Story;
          }
        } catch {
          // ignore
        }
      }
    }
  }

  if (!fullStory) {
    const existing = await getOfflineStory(storyId);
    if (existing) return existing;
    throw new Error('Could not retrieve story data to save offline.');
  }

  const hydratedStory = await hydrateStoryChapters(fullStory);

  const serializedStory: OfflineStory = {
    ...serializeForStorage(hydratedStory),
    id: storyId,
    savedAt: Date.now(),
  };

  const database = await openOfflineDB();
  await new Promise<void>((resolve, reject) => {
    const tx = database.transaction(STORES.STORIES, 'readwrite');
    const store = tx.objectStore(STORES.STORIES);
    const req = store.put(serializedStory);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });

  // Cache cover & chapter artwork best-effort, and warm reader routes
  const assetTasks: Promise<void>[] = [];
  if (serializedStory.coverImageUrl) {
    assetTasks.push(cacheMediaAsset(serializedStory.coverImageUrl));
  }
  if (serializedStory.author?.avatarUrl) {
    assetTasks.push(cacheMediaAsset(serializedStory.author.avatarUrl));
  }
  for (const ch of serializedStory.chapters || []) {
    if (ch.artworkUrl) assetTasks.push(cacheMediaAsset(ch.artworkUrl));
  }
  assetTasks.push(warmReaderRouteCache(serializedStory));
  await Promise.allSettled(assetTasks);

  if (typeof window !== 'undefined' && !options?.silent) {
    window.dispatchEvent(new CustomEvent('offline-stories-updated', { detail: { storyId } }));
  }

  return serializedStory;
}

export async function getOfflineStory(storyId: string): Promise<OfflineStory | null> {
  try {
    const database = await openOfflineDB();
    return await new Promise<OfflineStory | null>((resolve, reject) => {
      const tx = database.transaction(STORES.STORIES, 'readonly');
      const store = tx.objectStore(STORES.STORIES);
      const req = store.get(storyId);
      req.onsuccess = () => resolve((req.result as OfflineStory) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function getAllOfflineStories(): Promise<OfflineStory[]> {
  try {
    const database = await openOfflineDB();
    const rawList = await new Promise<OfflineStory[]>((resolve, reject) => {
      const tx = database.transaction(STORES.STORIES, 'readonly');
      const store = tx.objectStore(STORES.STORIES);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as OfflineStory[]) || []);
      req.onerror = () => reject(req.error);
    });
    const deduped = new Map<string, OfflineStory>();
    for (const story of rawList) {
      if (!story || !story.id) continue;
      const cleanId = String(story.id).trim();
      if (!cleanId) continue;
      const prev = deduped.get(cleanId);
      if (!prev || (story.savedAt || 0) >= (prev.savedAt || 0)) {
        deduped.set(cleanId, { ...story, id: cleanId });
      }
    }
    return Array.from(deduped.values());
  } catch {
    return [];
  }
}

export async function removeOfflineStory(storyId: string): Promise<void> {
  try {
    const cleanId = String(storyId).trim();
    const database = await openOfflineDB();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(STORES.STORIES, 'readwrite');
      const store = tx.objectStore(STORES.STORIES);
      const req = store.delete(cleanId);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('offline-stories-updated', { detail: { storyId: cleanId } }));
    }
  } catch {
    // ignore
  }
}

export async function clearAllOfflineStories(): Promise<void> {
  try {
    const database = await openOfflineDB();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(STORES.STORIES, 'readwrite');
      const store = tx.objectStore(STORES.STORIES);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('offline-stories-updated'));
    }
  } catch {
    // ignore
  }
}

export async function isStorySavedOffline(storyId: string): Promise<boolean> {
  const story = await getOfflineStory(storyId);
  return !!story;
}

export async function saveReadingProgress(progress: Omit<ReadingProgress, 'updatedAt'>): Promise<void> {
  const entry: ReadingProgress = {
    ...progress,
    updatedAt: Date.now(),
  };

  try {
    const database = await openOfflineDB();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(STORES.PROGRESS, 'readwrite');
      const store = tx.objectStore(STORES.PROGRESS);
      const req = store.put(entry);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback to localStorage if IndexedDB fails
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(`reading_progress_${progress.storyId}`, JSON.stringify(entry));
      }
    } catch {
      // ignore
    }
  }
}

export async function getReadingProgress(storyId: string): Promise<ReadingProgress | null> {
  try {
    const database = await openOfflineDB();
    const res = await new Promise<ReadingProgress | null>((resolve, reject) => {
      const tx = database.transaction(STORES.PROGRESS, 'readonly');
      const store = tx.objectStore(STORES.PROGRESS);
      const req = store.get(storyId);
      req.onsuccess = () => resolve((req.result as ReadingProgress) || null);
      req.onerror = () => reject(req.error);
    });
    if (res) return res;
  } catch {
    // fallback below
  }

  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem(`reading_progress_${storyId}`);
      return raw ? (JSON.parse(raw) as ReadingProgress) : null;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function getAllReadingProgress(): Promise<Record<string, ReadingProgress>> {
  const map: Record<string, ReadingProgress> = {};
  try {
    const database = await openOfflineDB();
    const list = await new Promise<ReadingProgress[]>((resolve, reject) => {
      const tx = database.transaction(STORES.PROGRESS, 'readonly');
      const store = tx.objectStore(STORES.PROGRESS);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as ReadingProgress[]) || []);
      req.onerror = () => reject(req.error);
    });
    for (const item of list) {
      map[item.storyId] = item;
    }
  } catch {
    // ignore
  }
  return map;
}

/**
 * Resolves the best chapter ID to open for a story (resuming last-read progress if available,
 * or picking the first published chapter).
 */
export function resolveTargetChapterId(
  story: Pick<Story, 'id' | 'chapters'>,
  progress?: ReadingProgress | null
): string | null {
  const chapters = story.chapters || [];
  const published = chapters
    .filter((ch) => ch.status === 'Published' || ch.accessType === 'premium')
    .sort((a, b) => a.order - b.order);

  if (progress?.chapterId && chapters.some((c) => c.id === progress.chapterId)) {
    return progress.chapterId;
  }
  if (published.length > 0) {
    return published[0].id;
  }
  if (chapters.length > 0) {
    return [...chapters].sort((a, b) => a.order - b.order)[0].id;
  }
  return null;
}

/**
 * Resolves the next chapter to prefetch for seamless offline reading.
 */
export function getNextChapterForStory(
  story: Pick<Story, 'id' | 'chapters'>,
  currentChapterId?: string | null,
  progress?: ReadingProgress | null
) {
  const chapters = (story.chapters || [])
    .filter((ch) => ch.status === 'Published' || ch.accessType === 'premium')
    .sort((a, b) => a.order - b.order);

  if (chapters.length === 0) return null;

  const anchorId = currentChapterId || progress?.chapterId;
  if (!anchorId) {
    return chapters[0] || null;
  }

  const currentIdx = chapters.findIndex((c) => c.id === anchorId);
  if (currentIdx >= 0 && currentIdx + 1 < chapters.length) {
    return chapters[currentIdx + 1];
  }

  return null;
}

const prefetchedRoutesSession = new Set<string>();
const prefetchedStoryKeysSession = new Set<string>();

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    prefetchedRoutesSession.clear();
    prefetchedStoryKeysSession.clear();
  });
}

/**
 * Sends next-chapter routes and artwork URLs to the active Service Worker
 * so they are automatically fetched and cached in the background while connected.
 */
export async function prefetchNextChaptersViaServiceWorker(
  routes: string[],
  mediaUrls: string[] = []
): Promise<void> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || !navigator.onLine) {
    return;
  }
  if (!('serviceWorker' in navigator)) return;

  const newRoutes = routes.filter((r) => r && !prefetchedRoutesSession.has(r));
  const newMedia = mediaUrls.filter((m) => m && !prefetchedRoutesSession.has(m));
  if (newRoutes.length === 0 && newMedia.length === 0) return;

  try {
    const reg = await navigator.serviceWorker.ready;
    if (reg.active) {
      newRoutes.forEach((r) => prefetchedRoutesSession.add(r));
      newMedia.forEach((m) => prefetchedRoutesSession.add(m));
      reg.active.postMessage({
        type: 'PRECACHE_NEXT_CHAPTERS',
        routes: newRoutes,
        mediaUrls: newMedia,
      });
    }
  } catch {
    // Best-effort background precaching
  }
}

/**
 * Automatically caches the next chapter (both IndexedDB story snapshot and SW route/media cache)
 * for stories in the user's library when online.
 */
export async function prefetchNextChapterForLibraryStory(
  story: Story | ReadingListItem,
  currentChapterId?: string | null,
  progress?: ReadingProgress | null
): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.onLine) return;

  const nextChapter = getNextChapterForStory(story, currentChapterId, progress);
  const currentId = currentChapterId || resolveTargetChapterId(story, progress);
  const dedupeKey = `${story.id}:${currentId || ''}:${nextChapter?.id || ''}`;

  if (prefetchedStoryKeysSession.has(dedupeKey)) {
    return;
  }
  prefetchedStoryKeysSession.add(dedupeKey);

  const routes: string[] = [];
  const mediaUrls: string[] = [];

  if (currentId) {
    routes.push(`/stories/${story.id}/read/${currentId}`);
  }
  if (nextChapter) {
    routes.push(`/stories/${story.id}/read/${nextChapter.id}`);
    if (nextChapter.artworkUrl) {
      mediaUrls.push(nextChapter.artworkUrl);
    }
  }
  if (story.coverImageUrl) {
    mediaUrls.push(story.coverImageUrl);
  }

  // Only refresh an already-saved offline copy silently so we don't duplicate or spam UI updates
  const existingOffline = await getOfflineStory(story.id);
  if (existingOffline) {
    await saveStoryOffline(story, { silent: true }).catch(() => {});
  }
  await prefetchNextChaptersViaServiceWorker(routes, mediaUrls);
}
