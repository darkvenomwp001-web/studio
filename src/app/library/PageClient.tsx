'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import Header from '@/components/layout/Header';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';
import LiquidGlassToolbarTrack, { type ToolbarNavItem } from '@/components/layout/LiquidGlassToolbarTrack';
import LibraryStoryTile from '@/components/library/LibraryStoryTile';
import ReadingListsTab from '@/components/library/ReadingListsTab';
import ShelfNotesTab from '@/components/library/ShelfNotesTab';
import {
  DEFAULT_TOOLBAR_APPEARANCE,
  TOOLBAR_EVENT_NAME,
  TOOLBAR_STORAGE_KEY,
  isToolbarConfigEqual,
  loadToolbarAppearance,
  sanitizeToolbarPatch,
  type ToolbarAppearanceConfig,
} from '@/lib/toolbarAppearance';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import {
  Loader2,
  Library,
  BookOpen,
  Archive,
  Layers,
  NotebookPen,
  Search,
  LayoutGrid,
  List,
  ArrowUpDown,
  DownloadCloud,
  Check,
  WifiOff,
  X,
  Trash2,
  Star,
  Plus,
} from 'lucide-react';
import {
  saveStoryOffline,
  clearAllOfflineStories,
  getAllOfflineStories,
  getAllReadingProgress,
  prefetchNextChapterForLibraryStory,
  parseSafeTimestamp,
  type OfflineStory,
  type ReadingProgress,
} from '@/lib/offline-db';
import type { CustomReadingList, ReadingListItem, ShelfNote } from '@/types';

type LibraryTab = 'current' | 'archive' | 'lists' | 'shelf-notes';
type SortOption = 'progress-desc' | 'updated-desc' | 'added-desc' | 'title-asc';
type SavedFilter = 'all' | 'starred';

interface LibraryMeta {
  archivedStoryIds: string[];
  starredStoryIds: string[];
  customReadingLists: CustomReadingList[];
  shelfNotes: ShelfNote[];
}

const SORT_LABELS: Record<SortOption, string> = {
  'progress-desc': 'Recently read',
  'updated-desc': 'Recently updated',
  'added-desc': 'Recently added',
  'title-asc': 'Title (A–Z)',
};

const LIBRARY_VERIFY_TTL_MS = 60_000;
let cachedVerifiedIds: { key: string; ids: Set<string>; at: number } | null = null;

function getStorageKey(uid?: string | null) {
  return `dvhideout_library_meta_${uid || 'guest'}`;
}

function readLocalMeta(uid?: string | null): Partial<LibraryMeta> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(getStorageKey(uid));
    return raw ? (JSON.parse(raw) as Partial<LibraryMeta>) : {};
  } catch {
    return {};
  }
}

function writeLocalMeta(uid: string | null | undefined, meta: LibraryMeta) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getStorageKey(uid), JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

function sanitizeForFirestore<T>(val: T): T {
  return JSON.parse(JSON.stringify(val));
}

export default function LibraryPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { toast } = useToast();
  const isOnline = useOnlineStatus();
  const isOffline = !isOnline;

  const [activeTab, setActiveTab] = useState<LibraryTab>('current');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('progress-desc');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [savedFilter, setSavedFilter] = useState<SavedFilter>('all');

  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{ done: number; total: number } | null>(null);
  const [isClearingOffline, setIsClearingOffline] = useState(false);
  const [existingStoryIds, setExistingStoryIds] = useState<Set<string> | null>(
    () => cachedVerifiedIds?.ids ?? null
  );
  const [offlineStories, setOfflineStories] = useState<OfflineStory[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgress>>({});
  const [toolbarConfig, setToolbarConfig] = useState<ToolbarAppearanceConfig>(DEFAULT_TOOLBAR_APPEARANCE);

  // Sync liquid-glass toolbar appearance with Home/Library/Search navigation dock
  useEffect(() => {
    setToolbarConfig(loadToolbarAppearance());

    const handleToolbarEvent = (event: Event) => {
      const customEvent = event as CustomEvent<ToolbarAppearanceConfig>;
      if (customEvent.detail) {
        setToolbarConfig(sanitizeToolbarPatch(customEvent.detail));
      } else {
        setToolbarConfig(loadToolbarAppearance());
      }
    };

    const handleStorageEvent = (event: StorageEvent) => {
      if (event.key === TOOLBAR_STORAGE_KEY) {
        setToolbarConfig(loadToolbarAppearance());
      }
    };

    window.addEventListener(TOOLBAR_EVENT_NAME, handleToolbarEvent);
    window.addEventListener('storage', handleStorageEvent);
    return () => {
      window.removeEventListener(TOOLBAR_EVENT_NAME, handleToolbarEvent);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, []);

  const appearancePrefs = user?.appearanceSettings;
  useEffect(() => {
    if (!appearancePrefs) return;
    if (
      !appearancePrefs.toolbarStyle &&
      appearancePrefs.toolbarTintColor === undefined &&
      appearancePrefs.toolbarSurfaceColor === undefined &&
      !appearancePrefs.toolbarIconStyle &&
      !appearancePrefs.toolbarLayout &&
      appearancePrefs.toolbarShowLabels === undefined &&
      !appearancePrefs.toolbarGlassIntensity
    ) {
      return;
    }
    setToolbarConfig((prev) => {
      const next = sanitizeToolbarPatch(
        {
          toolbarStyle: appearancePrefs.toolbarStyle,
          toolbarTintColor: appearancePrefs.toolbarTintColor,
          toolbarSurfaceColor: appearancePrefs.toolbarSurfaceColor,
          toolbarIconStyle: appearancePrefs.toolbarIconStyle,
          toolbarLayout: appearancePrefs.toolbarLayout,
          toolbarShowLabels: appearancePrefs.toolbarShowLabels,
          toolbarGlassIntensity: appearancePrefs.toolbarGlassIntensity,
        },
        prev
      );
      return isToolbarConfigEqual(prev, next) ? prev : next;
    });
  }, [
    appearancePrefs?.toolbarStyle,
    appearancePrefs?.toolbarTintColor,
    appearancePrefs?.toolbarSurfaceColor,
    appearancePrefs?.toolbarIconStyle,
    appearancePrefs?.toolbarLayout,
    appearancePrefs?.toolbarShowLabels,
    appearancePrefs?.toolbarGlassIntensity,
  ]);

  // Custom library organization metadata (Archive, Starred, Reading Lists, Shelf Notes)
  const [meta, setMeta] = useState<LibraryMeta>({
    archivedStoryIds: [],
    starredStoryIds: [],
    customReadingLists: [],
    shelfNotes: [],
  });

  // Cross-tab quick actions
  const [addToListStory, setAddToListStory] = useState<ReadingListItem | OfflineStory | null>(null);
  const [quickListName, setQuickListName] = useState('');

  const readingList = user?.readingList || [];

  // Read ?tab= query param cleanly on mount without requiring a Suspense boundary
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    if (tabParam === 'archive' || tabParam === 'lists' || tabParam === 'shelf-notes' || tabParam === 'current') {
      setActiveTab(tabParam);
    }
  }, []);

  // Hydrate library metadata from user profile + localStorage mirror
  useEffect(() => {
    const local = readLocalMeta(user?.id);
    const next: LibraryMeta = {
      archivedStoryIds: Array.isArray(user?.archivedStoryIds)
        ? user!.archivedStoryIds!
        : Array.isArray(local.archivedStoryIds)
        ? local.archivedStoryIds
        : [],
      starredStoryIds: Array.isArray(user?.starredStoryIds)
        ? user!.starredStoryIds!
        : Array.isArray(local.starredStoryIds)
        ? local.starredStoryIds
        : [],
      customReadingLists: Array.isArray(user?.customReadingLists)
        ? user!.customReadingLists!
        : Array.isArray(local.customReadingLists)
        ? local.customReadingLists
        : [],
      shelfNotes: Array.isArray(user?.shelfNotes)
        ? user!.shelfNotes!
        : Array.isArray(local.shelfNotes)
        ? local.shelfNotes
        : [],
    };
    setMeta(next);
    writeLocalMeta(user?.id, next);
  }, [
    user?.id,
    user?.archivedStoryIds,
    user?.starredStoryIds,
    user?.customReadingLists,
    user?.shelfNotes,
  ]);

  const persistMetaPatch = useCallback(
    async (patch: Partial<LibraryMeta>) => {
      setMeta((prev) => {
        const merged = { ...prev, ...patch };
        writeLocalMeta(user?.id, merged);
        return merged;
      });
      if (!user?.id || !db || isOffline) return;
      try {
        await updateDoc(doc(db, 'users', user.id), sanitizeForFirestore(patch));
      } catch {
        // Optimistic localStorage copy remains intact if network drops momentarily
      }
    },
    [user?.id, isOffline]
  );

  const refreshOfflineData = useCallback(async () => {
    const [saved, progress] = await Promise.all([
      getAllOfflineStories(),
      getAllReadingProgress(),
    ]);
    setOfflineStories(saved);
    setProgressMap(progress);
  }, []);

  useEffect(() => {
    refreshOfflineData();
    const handler = () => refreshOfflineData();
    window.addEventListener('offline-stories-updated', handler);
    return () => window.removeEventListener('offline-stories-updated', handler);
  }, [refreshOfflineData]);

  const offlineStoryMap = useMemo(() => {
    const map = new Map<string, OfflineStory>();
    for (const s of offlineStories) {
      if (s && s.id) {
        const cleanId = String(s.id).trim();
        if (cleanId) map.set(cleanId, { ...s, id: cleanId });
      }
    }
    return map;
  }, [offlineStories]);

  const offlineStoryIds = useMemo(() => new Set(offlineStoryMap.keys()), [offlineStoryMap]);
  const archivedStoryIds = useMemo(() => new Set(meta.archivedStoryIds), [meta.archivedStoryIds]);
  const starredStoryIds = useMemo(() => new Set(meta.starredStoryIds), [meta.starredStoryIds]);
  const shelfNoteStoryIds = useMemo(
    () => new Set(meta.shelfNotes.map((n) => n.storyId)),
    [meta.shelfNotes]
  );

  // Silently verify cloud reading list items in the background without blocking navigation or UI
  useEffect(() => {
    if (isOffline) return;

    if (!user?.readingList || user.readingList.length === 0) {
      setExistingStoryIds(new Set());
      cachedVerifiedIds = null;
      return;
    }

    const ids = Array.from(
      new Set(
        user.readingList
          .filter((s) => s && s.id)
          .map((s) => String(s.id).trim())
          .filter(Boolean)
      )
    );
    const cacheKey = ids.slice().sort().join(',');

    if (
      cachedVerifiedIds &&
      cachedVerifiedIds.key === cacheKey &&
      Date.now() - cachedVerifiedIds.at < LIBRARY_VERIFY_TTL_MS
    ) {
      setExistingStoryIds(cachedVerifiedIds.ids);
      return;
    }

    let cancelled = false;
    const verifyStories = async () => {
      const results = new Set<string>();
      try {
        if (ids.length > 0 && db) {
          const settled = await Promise.allSettled(
            ids.map((id) => getDoc(doc(db, 'stories', id)))
          );
          if (cancelled) return;
          settled.forEach((res) => {
            if (res.status === 'fulfilled' && res.value.exists()) {
              results.add(res.value.id);
            }
          });
        }
        if (!cancelled) {
          cachedVerifiedIds = { key: cacheKey, ids: results, at: Date.now() };
          setExistingStoryIds(results);
        }
      } catch {
        if (!cancelled) {
          setExistingStoryIds(new Set(ids));
        }
      }
    };

    verifyStories();
    return () => {
      cancelled = true;
    };
  }, [user?.readingList, isOffline]);

  const combinedLibraryStories = useMemo(() => {
    const map = new Map<string, ReadingListItem | OfflineStory>();

    if (!isOffline) {
      for (const item of readingList) {
        if (!item || !item.id) continue;
        const cleanId = String(item.id).trim();
        if (!cleanId) continue;
        if (existingStoryIds && existingStoryIds.size > 0 && !existingStoryIds.has(cleanId)) {
          continue;
        }
        map.set(cleanId, offlineStoryMap.get(cleanId) || { ...item, id: cleanId });
      }
    }

    for (const offlineItem of offlineStories) {
      if (offlineItem && offlineItem.id) {
        const cleanId = String(offlineItem.id).trim();
        if (cleanId) map.set(cleanId, { ...offlineItem, id: cleanId });
      }
    }

    return Array.from(map.values());
  }, [isOffline, readingList, existingStoryIds, offlineStories, offlineStoryMap]);

  // Background-cache next chapter for library stories when online
  useEffect(() => {
    if (isOffline || isSyncingAll || combinedLibraryStories.length === 0) return;

    let cancelled = false;
    const backgroundCacheNextChapters = async () => {
      for (const item of combinedLibraryStories) {
        if (cancelled) break;
        await prefetchNextChapterForLibraryStory(
          item,
          undefined,
          progressMap[item.id] || null
        ).catch(() => {});
      }
    };

    backgroundCacheNextChapters();
    return () => {
      cancelled = true;
    };
  }, [isOffline, isSyncingAll, combinedLibraryStories, progressMap]);

  const indexMap = useMemo(() => {
    const m = new Map<string, number>();
    readingList.forEach((story, index) => {
      if (story?.id && !m.has(story.id)) m.set(story.id, index);
    });
    return m;
  }, [readingList]);

  const sortStories = useCallback(
    (list: (ReadingListItem | OfflineStory)[], prioritizeStarred = false) => {
      const copy = [...list];
      copy.sort((a, b) => {
        if (prioritizeStarred) {
          const sa = starredStoryIds.has(a.id) ? 1 : 0;
          const sb = starredStoryIds.has(b.id) ? 1 : 0;
          if (sa !== sb) return sb - sa;
        }
        switch (sortBy) {
          case 'title-asc':
            return a.title.localeCompare(b.title);
          case 'added-desc':
            return (indexMap.get(b.id) ?? -1) - (indexMap.get(a.id) ?? -1);
          case 'updated-desc': {
            const dateA = parseSafeTimestamp(a.lastUpdated)?.getTime() || 0;
            const dateB = parseSafeTimestamp(b.lastUpdated)?.getTime() || 0;
            return dateB - dateA;
          }
          case 'progress-desc':
          default: {
            const pA = progressMap[a.id]?.updatedAt || 0;
            const pB = progressMap[b.id]?.updatedAt || 0;
            if (pA !== pB) return pB - pA;
            const dA = parseSafeTimestamp(a.lastUpdated)?.getTime() || 0;
            const dB = parseSafeTimestamp(b.lastUpdated)?.getTime() || 0;
            return dB - dA;
          }
        }
      });
      return copy;
    },
    [sortBy, progressMap, indexMap, starredStoryIds]
  );

  const filterBySearch = useCallback(
    (list: (ReadingListItem | OfflineStory)[]) => {
      const q = searchTerm.trim().toLowerCase();
      if (!q) return list;
      return list.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.author?.username?.toLowerCase().includes(q)
      );
    },
    [searchTerm]
  );

  const currentReadStories = useMemo(
    () => combinedLibraryStories.filter((s) => !archivedStoryIds.has(s.id)),
    [combinedLibraryStories, archivedStoryIds]
  );

  const archivedStories = useMemo(
    () => sortStories(filterBySearch(combinedLibraryStories.filter((s) => archivedStoryIds.has(s.id)))),
    [combinedLibraryStories, archivedStoryIds, filterBySearch, sortStories]
  );

  const availableOfflineStories = useMemo(
    () =>
      sortStories(
        filterBySearch(currentReadStories.filter((s) => offlineStoryIds.has(s.id)))
      ),
    [currentReadStories, offlineStoryIds, filterBySearch, sortStories]
  );

  const savedStories = useMemo(() => {
    const base =
      savedFilter === 'starred'
        ? currentReadStories.filter((s) => starredStoryIds.has(s.id))
        : currentReadStories;
    return sortStories(filterBySearch(base), savedFilter === 'all');
  }, [currentReadStories, savedFilter, starredStoryIds, filterBySearch, sortStories]);

  const totalOfflineCount = useMemo(
    () => combinedLibraryStories.filter((s) => offlineStoryIds.has(s.id)).length,
    [combinedLibraryStories, offlineStoryIds]
  );

  const allSavedOffline = useMemo(() => {
    if (combinedLibraryStories.length === 0) return false;
    return combinedLibraryStories.every((s) => offlineStoryIds.has(s.id));
  }, [combinedLibraryStories, offlineStoryIds]);

  // Actions
  const handleToggleStar = useCallback(
    async (storyId: string) => {
      const isStarred = meta.starredStoryIds.includes(storyId);
      const next = isStarred
        ? meta.starredStoryIds.filter((id) => id !== storyId)
        : [storyId, ...meta.starredStoryIds];
      await persistMetaPatch({ starredStoryIds: next });
      toast({
        title: isStarred ? 'Removed from starred' : 'Starred to Saved Stories',
      });
    },
    [meta.starredStoryIds, persistMetaPatch, toast]
  );

  const handleToggleArchive = useCallback(
    async (storyId: string) => {
      const isArchived = meta.archivedStoryIds.includes(storyId);
      const next = isArchived
        ? meta.archivedStoryIds.filter((id) => id !== storyId)
        : [storyId, ...meta.archivedStoryIds];
      await persistMetaPatch({ archivedStoryIds: next });
      toast({
        title: isArchived ? 'Moved to Current Reads' : 'Moved to Archive',
      });
    },
    [meta.archivedStoryIds, persistMetaPatch, toast]
  );

  const handleCreateReadingList = useCallback(
    async (name: string, description: string, isPublic: boolean) => {
      const now = new Date().toISOString();
      const newList: CustomReadingList = {
        id: `list_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name,
        description: description || undefined,
        storyIds: [],
        isPublic,
        createdAt: now,
        updatedAt: now,
      };
      await persistMetaPatch({ customReadingLists: [newList, ...meta.customReadingLists] });
    },
    [meta.customReadingLists, persistMetaPatch]
  );

  const handleUpdateReadingList = useCallback(
    async (
      listId: string,
      patch: Partial<Pick<CustomReadingList, 'name' | 'description' | 'isPublic' | 'storyIds'>>
    ) => {
      const now = new Date().toISOString();
      const next = meta.customReadingLists.map((list) =>
        list.id === listId ? { ...list, ...patch, updatedAt: now } : list
      );
      await persistMetaPatch({ customReadingLists: next });
    },
    [meta.customReadingLists, persistMetaPatch]
  );

  const handleDeleteReadingList = useCallback(
    async (listId: string) => {
      const next = meta.customReadingLists.filter((list) => list.id !== listId);
      await persistMetaPatch({ customReadingLists: next });
    },
    [meta.customReadingLists, persistMetaPatch]
  );

  const handleQuickToggleStoryInList = useCallback(
    async (list: CustomReadingList, storyId: string) => {
      const exists = list.storyIds.includes(storyId);
      const nextIds = exists
        ? list.storyIds.filter((id) => id !== storyId)
        : [...list.storyIds, storyId];
      await handleUpdateReadingList(list.id, { storyIds: nextIds });
    },
    [handleUpdateReadingList]
  );

  const handleQuickCreateAndAdd = useCallback(async () => {
    const trimmed = quickListName.trim();
    if (!trimmed || !addToListStory) return;
    const now = new Date().toISOString();
    const newList: CustomReadingList = {
      id: `list_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: trimmed,
      storyIds: [addToListStory.id],
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    };
    await persistMetaPatch({ customReadingLists: [newList, ...meta.customReadingLists] });
    setQuickListName('');
    toast({ title: 'Created & added', description: `Added to "${trimmed}".` });
  }, [quickListName, addToListStory, meta.customReadingLists, persistMetaPatch, toast]);

  const handleDeleteShelfNote = useCallback(
    async (storyId: string) => {
      const next = meta.shelfNotes.filter((n) => n.storyId !== storyId);
      await persistMetaPatch({ shelfNotes: next });
    },
    [meta.shelfNotes, persistMetaPatch]
  );

  const handleLinkShelfNoteReview = useCallback(
    (storyId: string, reviewPostId: string, reviewSlug?: string) => {
      const existing = meta.shelfNotes.find((n) => n.storyId === storyId);
      if (!existing) return;
      if (
        existing.publicReviewPostId === reviewPostId &&
        (!reviewSlug || existing.publicReviewSlug === reviewSlug)
      ) {
        return;
      }
      const next = meta.shelfNotes.map((n) =>
        n.storyId === storyId
          ? {
              ...n,
              publicReviewPostId: reviewPostId,
              publicReviewSlug: reviewSlug || n.publicReviewSlug,
            }
          : n
      );
      void persistMetaPatch({ shelfNotes: next });
    },
    [meta.shelfNotes, persistMetaPatch]
  );

  const handleOpenShelfNoteForStory = useCallback(
    (story: ReadingListItem | OfflineStory) => {
      router.push(`/library/notes?storyId=${encodeURIComponent(story.id)}`);
    },
    [router]
  );

  const handleSyncAll = async () => {
    if (combinedLibraryStories.length === 0 || isOffline || isSyncingAll) return;

    const toSync = combinedLibraryStories;
    setIsSyncingAll(true);
    setSyncProgress({ done: 0, total: toSync.length });
    toast({
      title: 'Saving offline',
      description: `Downloading ${toSync.length} ${toSync.length === 1 ? 'story' : 'stories'} to this device...`,
    });

    let savedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < toSync.length; i++) {
      try {
        await saveStoryOffline(toSync[i], { silent: true });
        savedCount++;
      } catch {
        failedCount++;
      }
      setSyncProgress({ done: i + 1, total: toSync.length });
    }

    await refreshOfflineData();
    setIsSyncingAll(false);
    setSyncProgress(null);

    if (failedCount === 0) {
      toast({
        title: 'All stories saved',
        description: `${savedCount} ${savedCount === 1 ? 'story is' : 'stories are'} available offline.`,
      });
    } else if (savedCount > 0) {
      toast({
        title: 'Partially saved',
        description: `Saved ${savedCount} stories. ${failedCount} failed.`,
        variant: 'destructive',
      });
    } else {
      toast({
        title: 'Save failed',
        description: 'Check your connection and try again.',
        variant: 'destructive',
      });
    }
  };

  const handleClearAllOffline = async () => {
    setIsClearingOffline(true);
    try {
      await clearAllOfflineStories();
      await refreshOfflineData();
      toast({ title: 'Offline storage cleared' });
    } finally {
      setIsClearingOffline(false);
    }
  };

  const showSignInPrompt = !user && !isOffline && offlineStories.length === 0;
  const isInitialLoading = loading && !user && offlineStories.length === 0;
  const syncPercent = syncProgress
    ? Math.round((syncProgress.done / Math.max(1, syncProgress.total)) * 100)
    : 0;

  const tabs: { id: LibraryTab; label: string; icon: typeof BookOpen }[] = useMemo(
    () => [
      { id: 'current', label: 'Current Reads', icon: BookOpen },
      { id: 'archive', label: 'Archive', icon: Archive },
      { id: 'lists', label: 'Reading Lists', icon: Layers },
      { id: 'shelf-notes', label: 'Shelf Notes', icon: NotebookPen },
    ],
    []
  );

  const libraryDockItems: ToolbarNavItem[] = useMemo(
    () =>
      tabs.map((tab) => ({
        id: tab.id,
        href: tab.id === 'current' ? '/library' : `/library?tab=${tab.id}`,
        label: tab.label,
        icon: tab.icon,
      })),
    [tabs]
  );

  const activeTabIndex = Math.max(
    0,
    tabs.findIndex((t) => t.id === activeTab)
  );

  const handleSelectLibraryTab = useCallback(
    (index: number, _item: ToolbarNavItem, viaDrag: boolean) => {
      const targetTab = tabs[index]?.id;
      if (!targetTab) return;
      if (targetTab === activeTab) {
        if (!viaDrag && typeof window !== 'undefined' && window.scrollY > 80) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }
      setActiveTab(targetTab);
      if (typeof window !== 'undefined') {
        const nextUrl = targetTab === 'current' ? '/library' : `/library?tab=${targetTab}`;
        window.history.replaceState(null, '', nextUrl);
      }
    },
    [tabs, activeTab]
  );

  const renderUtilityBar = (count: number, noun = 'story') => (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 min-h-[40px]">
        <span className="text-sm text-muted-foreground tabular-nums whitespace-nowrap">
          {count} {count === 1 ? noun : noun === 'story' ? 'stories' : `${noun}s`}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Frosted glass Search toggle */}
          <button
            type="button"
            onClick={() => {
              setSearchOpen((prev) => {
                if (prev) setSearchTerm('');
                return !prev;
              });
            }}
            aria-label="Search library"
            className={cn(
              'h-9 w-9 rounded-full flex items-center justify-center border backdrop-blur-xl transition-all',
              searchOpen
                ? 'bg-primary/15 border-primary/35 text-primary shadow-sm'
                : 'bg-background/60 dark:bg-white/[0.06] border-border/50 dark:border-white/15 text-muted-foreground hover:text-foreground hover:bg-background/85 dark:hover:bg-white/10'
            )}
          >
            {searchOpen ? <X className="h-[17px] w-[17px]" /> : <Search className="h-[17px] w-[17px]" />}
          </button>

          {/* Compact frosted glass Sort pill */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="h-9 px-3 rounded-full bg-background/60 dark:bg-white/[0.06] hover:bg-background/85 dark:hover:bg-white/10 backdrop-blur-xl border border-border/50 dark:border-white/15 text-foreground text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shadow-sm transition-all"
              >
                <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" />
                <span>{SORT_LABELS[sortBy]}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 rounded-2xl backdrop-blur-2xl bg-card/90 border-border/60 dark:border-white/15">
              {(Object.keys(SORT_LABELS) as SortOption[]).map((opt) => (
                <DropdownMenuItem
                  key={opt}
                  onClick={() => setSortBy(opt)}
                  className="justify-between cursor-pointer py-2.5 rounded-xl"
                >
                  <span>{SORT_LABELS[opt]}</span>
                  {sortBy === opt && <Check className="h-4 w-4 text-primary" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Frosted glass Grid / List toggle */}
          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'grid' ? 'list' : 'grid'))}
            aria-label={viewMode === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
            title={viewMode === 'grid' ? 'List view' : 'Grid view'}
            className="h-9 w-9 rounded-full flex items-center justify-center bg-background/60 dark:bg-white/[0.06] hover:bg-background/85 dark:hover:bg-white/10 backdrop-blur-xl border border-border/50 dark:border-white/15 text-foreground shadow-sm transition-all"
          >
            {viewMode === 'grid' ? (
              <List className="h-[18px] w-[18px]" />
            ) : (
              <LayoutGrid className="h-[18px] w-[18px]" />
            )}
          </button>
        </div>
      </div>

      {searchOpen && (
        <div className="relative animate-in fade-in slide-in-from-top-1 duration-200">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            autoFocus
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search stories or authors..."
            className="pl-10 pr-10 h-10 rounded-2xl bg-background/65 dark:bg-white/[0.05] backdrop-blur-xl border-border/50 dark:border-white/15 shadow-sm"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );

  const renderStoryCollection = (stories: (ReadingListItem | OfflineStory)[]) => {
    if (viewMode === 'list') {
      return (
        <div className="space-y-2.5 max-w-4xl">
          {stories.map((story) => (
            <LibraryStoryTile
              key={story.id}
              story={story}
              viewMode="list"
              isOffline={isOffline}
              isSavedOffline={offlineStoryIds.has(story.id)}
              isStarred={starredStoryIds.has(story.id)}
              isArchived={archivedStoryIds.has(story.id)}
              hasShelfNote={shelfNoteStoryIds.has(story.id)}
              progress={progressMap[story.id] || null}
              onOfflineStatusChange={refreshOfflineData}
              onToggleStar={handleToggleStar}
              onToggleArchive={handleToggleArchive}
              onOpenAddToList={(s) => setAddToListStory(s)}
              onOpenShelfNote={handleOpenShelfNoteForStory}
            />
          ))}
        </div>
      );
    }

    return (
      <div className="book-card-grid">
        {stories.map((story) => (
          <LibraryStoryTile
            key={story.id}
            story={story}
            viewMode="grid"
            isOffline={isOffline}
            isSavedOffline={offlineStoryIds.has(story.id)}
            isStarred={starredStoryIds.has(story.id)}
            isArchived={archivedStoryIds.has(story.id)}
            hasShelfNote={shelfNoteStoryIds.has(story.id)}
            progress={progressMap[story.id] || null}
            onOfflineStatusChange={refreshOfflineData}
            onToggleStar={handleToggleStar}
            onToggleArchive={handleToggleArchive}
            onOpenAddToList={(s) => setAddToListStory(s)}
            onOpenShelfNote={handleOpenShelfNoteForStory}
          />
        ))}
      </div>
    );
  };

  return (
    <>
      <Header />
      <main className="w-full min-w-0 max-w-7xl mx-auto pt-4 sm:pt-5 pb-28 md:pb-14 px-3 sm:px-6 lg:px-8">
        {isInitialLoading ? (
          <div className="flex flex-col justify-center items-center min-h-[55vh] gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm font-medium text-muted-foreground">Loading your library...</p>
          </div>
        ) : showSignInPrompt ? (
          <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-8 bg-card/50 rounded-3xl border border-border/50 max-w-xl mx-auto mt-6">
            <div className="h-16 w-16 rounded-2xl bg-muted flex items-center justify-center mb-5">
              <Library className="h-8 w-8 text-muted-foreground" />
            </div>
            <h1 className="text-2xl font-headline font-bold mb-2">Your Library</h1>
            <p className="text-sm text-muted-foreground max-w-xs mx-auto mb-6 leading-relaxed">
              Sign in to save stories, organize reading lists, write shelf notes, and download chapters offline.
            </p>
            <Link href="/auth/signin">
              <Button size="lg" className="rounded-xl px-8 h-11 font-semibold">
                Sign In to Continue
              </Button>
            </Link>
          </div>
        ) : (
          <div>
            {/* Clean Title Row with glass quick-action pills */}
            <div className="flex items-center justify-between gap-3 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <h1 className="text-2xl sm:text-3xl font-headline font-bold tracking-tight text-foreground">
                  Library
                </h1>
                {isOffline && (
                  <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium text-amber-500 bg-amber-500/10 border border-amber-500/25 backdrop-blur-md">
                    <WifiOff className="h-3.5 w-3.5" />
                    <span>Offline</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {combinedLibraryStories.length > 0 && !isOffline && (
                  <button
                    type="button"
                    onClick={handleSyncAll}
                    disabled={isSyncingAll}
                    className={cn(
                      'inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full backdrop-blur-xl border text-xs font-semibold transition-all disabled:opacity-60 shadow-sm',
                      allSavedOffline
                        ? 'text-emerald-500 bg-emerald-500/10 border-emerald-500/30 hover:bg-emerald-500/15'
                        : 'text-foreground/85 bg-background/60 dark:bg-white/[0.06] border-border/50 dark:border-white/15 hover:bg-background/85 dark:hover:bg-white/10'
                    )}
                  >
                    {isSyncingAll ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : allSavedOffline ? (
                      <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                    ) : (
                      <DownloadCloud className="h-3.5 w-3.5" />
                    )}
                    <span className="whitespace-nowrap">
                      {isSyncingAll && syncProgress
                        ? `${syncProgress.done}/${syncProgress.total}`
                        : allSavedOffline
                        ? 'Saved'
                        : 'Save All'}
                    </span>
                  </button>
                )}

                {totalOfflineCount > 0 && !isOffline && (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <button
                        type="button"
                        disabled={isSyncingAll || isClearingOffline}
                        aria-label="Clear offline downloads"
                        title="Clear offline downloads"
                        className="h-9 w-9 rounded-full flex items-center justify-center bg-background/60 dark:bg-white/[0.06] backdrop-blur-xl border border-border/50 dark:border-white/15 text-muted-foreground hover:text-destructive hover:bg-destructive/10 hover:border-destructive/30 transition-all disabled:opacity-60 shadow-sm"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </AlertDialogTrigger>
                    <AlertDialogContent className="rounded-2xl">
                      <AlertDialogHeader>
                        <AlertDialogTitle>Clear offline downloads?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This removes {totalOfflineCount} downloaded{' '}
                          {totalOfflineCount === 1 ? 'story' : 'stories'} from this device. Your cloud library stays safe.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-xl">Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={handleClearAllOffline}
                          className="rounded-xl bg-destructive hover:bg-destructive/90"
                        >
                          Clear Downloads
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
              </div>
            </div>

            {/* Sticky Liquid-Glass Library Section Switcher (matches Home/Library/Search dock) */}
            <div className="sticky top-[62px] md:top-[72px] z-30 pb-1.5">
              <div className="w-full max-w-2xl md:max-w-3xl md:mx-auto">
                <LiquidGlassToolbarTrack
                  items={libraryDockItems}
                  activeIndex={activeTabIndex}
                  config={toolbarConfig}
                  ariaLabel="Library sections"
                  onSelectIndex={handleSelectLibraryTab}
                  hapticsEnabled={user?.appearanceSettings?.hapticFeedback !== false}
                  className="!h-[58px] sm:!h-[62px] [&_.liquid-glass-icon]:h-[19px] [&_.liquid-glass-icon]:w-[19px] [&_.liquid-glass-label]:text-[9.5px] sm:[&_.liquid-glass-label]:text-[10.5px]"
                />
              </div>
            </div>

            {/* Progress bar when syncing all stories offline */}
            {isSyncingAll && syncProgress && (
              <div className="pt-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                  <span>Saving stories for offline reading</span>
                  <span>{syncPercent}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all duration-300"
                    style={{ width: `${syncPercent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Offline Notice */}
            {isOffline && (
              <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-foreground/90 flex items-center gap-2.5">
                <WifiOff className="h-4 w-4 text-amber-500 shrink-0" />
                <p>You&apos;re offline. Tap any saved story below to read right away.</p>
              </div>
            )}

            {/* Tab Content */}
            <div className="pt-4 space-y-7">
              {activeTab === 'current' && (
                <>
                  {renderUtilityBar(currentReadStories.length)}

                  {/* Category 1: Available Offline */}
                  <section className="space-y-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-base sm:text-lg font-headline font-bold text-foreground">
                        Available Offline
                      </h2>
                      <span className="text-xs sm:text-sm text-muted-foreground tabular-nums">
                        {availableOfflineStories.length} of {currentReadStories.length}{' '}
                        {currentReadStories.length === 1 ? 'story' : 'stories'}
                      </span>
                    </div>

                    {availableOfflineStories.length > 0 ? (
                      renderStoryCollection(availableOfflineStories)
                    ) : (
                      <div className="flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-muted/35 border border-dashed border-border/60">
                        <p className="text-xs sm:text-sm text-muted-foreground">
                          {searchTerm
                            ? 'No offline stories match your search.'
                            : 'Tap the download icon below any book to read it offline.'}
                        </p>
                        {!searchTerm && !isOffline && currentReadStories.length > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={handleSyncAll}
                            disabled={isSyncingAll}
                            className="rounded-full h-8 px-3.5 text-xs shrink-0 gap-1.5"
                          >
                            <DownloadCloud className="h-3.5 w-3.5" />
                            <span>Save All</span>
                          </Button>
                        )}
                      </div>
                    )}
                  </section>

                  {/* Category 2: Saved Stories (with Star filter) */}
                  <section className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-baseline gap-2.5">
                        <h2 className="text-base sm:text-lg font-headline font-bold text-foreground">
                          Saved Stories
                        </h2>
                        <span className="text-xs sm:text-sm text-muted-foreground tabular-nums">
                          {savedStories.length}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 rounded-full bg-muted/60 p-0.5">
                        <button
                          type="button"
                          onClick={() => setSavedFilter('all')}
                          className={cn(
                            'px-3 h-7 rounded-full text-xs font-medium transition-colors',
                            savedFilter === 'all'
                              ? 'bg-background text-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          All
                        </button>
                        <button
                          type="button"
                          onClick={() => setSavedFilter('starred')}
                          className={cn(
                            'px-3 h-7 rounded-full text-xs font-medium inline-flex items-center gap-1 transition-colors',
                            savedFilter === 'starred'
                              ? 'bg-background text-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          <Star
                            className={cn(
                              'h-3 w-3',
                              savedFilter === 'starred' ? 'fill-amber-400 text-amber-400' : ''
                            )}
                          />
                          <span>Starred</span>
                        </button>
                      </div>
                    </div>

                    {savedStories.length > 0 ? (
                      renderStoryCollection(savedStories)
                    ) : (
                      <div className="text-center py-14 px-6 bg-card/40 rounded-2xl border border-dashed border-border/60 max-w-lg mx-auto">
                        <BookOpen className="h-8 w-8 text-muted-foreground/70 mx-auto mb-3" />
                        <h3 className="text-base font-headline font-bold text-foreground mb-1">
                          {savedFilter === 'starred'
                            ? 'No starred stories yet'
                            : searchTerm
                            ? 'No matching stories'
                            : 'Your library is empty'}
                        </h3>
                        <p className="text-sm text-muted-foreground mb-5">
                          {savedFilter === 'starred'
                            ? 'Tap the star icon on any saved story to pin it to your shortlist.'
                            : searchTerm
                            ? 'Try a different title or author.'
                            : 'Save stories you love to keep them ready to read anytime.'}
                        </p>
                        {savedFilter === 'starred' ? (
                          <Button
                            variant="outline"
                            onClick={() => setSavedFilter('all')}
                            className="rounded-xl h-10 px-5"
                          >
                            Show All Saved
                          </Button>
                        ) : searchTerm ? (
                          <Button
                            variant="outline"
                            onClick={() => setSearchTerm('')}
                            className="rounded-xl h-10 px-5"
                          >
                            Clear Search
                          </Button>
                        ) : !isOffline ? (
                          <Link href="/stories">
                            <Button className="rounded-xl h-10 px-6">Explore Stories</Button>
                          </Link>
                        ) : null}
                      </div>
                    )}
                  </section>
                </>
              )}

              {activeTab === 'archive' && (
                <div className="space-y-5">
                  {renderUtilityBar(archivedStories.length)}
                  {archivedStories.length > 0 ? (
                    renderStoryCollection(archivedStories)
                  ) : (
                    <div className="text-center py-16 px-6 bg-card/40 rounded-2xl border border-dashed border-border/60 max-w-lg mx-auto">
                      <Archive className="h-8 w-8 text-muted-foreground/70 mx-auto mb-3" />
                      <h2 className="text-base font-headline font-bold text-foreground mb-1">
                        {searchTerm ? 'No matching archived stories' : 'Nothing archived yet'}
                      </h2>
                      <p className="text-sm text-muted-foreground max-w-xs mx-auto">
                        Open the menu on any book in Current Reads and choose &ldquo;Move to Archive&rdquo; to tuck finished or paused reads here.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'lists' && (
                <ReadingListsTab
                  lists={meta.customReadingLists}
                  stories={combinedLibraryStories}
                  starredStoryIds={starredStoryIds}
                  offlineStoryIds={offlineStoryIds}
                  archivedStoryIds={archivedStoryIds}
                  shelfNoteStoryIds={shelfNoteStoryIds}
                  progressMap={progressMap}
                  isOffline={isOffline}
                  username={user?.username}
                  onCreateList={handleCreateReadingList}
                  onUpdateList={handleUpdateReadingList}
                  onDeleteList={handleDeleteReadingList}
                  onOfflineStatusChange={refreshOfflineData}
                  onToggleStar={handleToggleStar}
                  onToggleArchive={handleToggleArchive}
                  onOpenAddToList={(s) => setAddToListStory(s)}
                  onOpenShelfNote={handleOpenShelfNoteForStory}
                  onViewStarredInCurrentReads={() => {
                    setSavedFilter('starred');
                    setActiveTab('current');
                  }}
                />
              )}

              {activeTab === 'shelf-notes' && (
                <ShelfNotesTab
                  user={user}
                  shelfNotes={meta.shelfNotes}
                  stories={combinedLibraryStories}
                  isOffline={isOffline}
                  onDeleteShelfNote={handleDeleteShelfNote}
                  onPublicReviewLinked={handleLinkShelfNoteReview}
                />
              )}
            </div>
          </div>
        )}
      </main>

      {/* Quick Add to Reading List Dialog (opened from any story tile menu) */}
      <Dialog open={Boolean(addToListStory)} onOpenChange={(o) => !o && setAddToListStory(null)}>
        <DialogContent className="rounded-2xl max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-headline">Add to Reading List</DialogTitle>
            <DialogDescription className="line-clamp-1">
              {addToListStory?.title}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            {meta.customReadingLists.length > 0 ? (
              <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-1">
                {meta.customReadingLists.map((list) => {
                  const isMember = addToListStory
                    ? list.storyIds.includes(addToListStory.id)
                    : false;
                  return (
                    <button
                      key={list.id}
                      type="button"
                      onClick={() =>
                        addToListStory && handleQuickToggleStoryInList(list, addToListStory.id)
                      }
                      className={cn(
                        'w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-left transition-colors',
                        isMember ? 'bg-primary/10 ring-1 ring-primary/30' : 'hover:bg-muted/70'
                      )}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground line-clamp-1">
                          {list.name}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {list.storyIds.length}{' '}
                          {list.storyIds.length === 1 ? 'story' : 'stories'}
                        </p>
                      </div>
                      <div
                        className={cn(
                          'h-6 w-6 rounded-full flex items-center justify-center shrink-0',
                          isMember ? 'bg-primary text-primary-foreground' : 'border border-border'
                        )}
                      >
                        {isMember && <Check className="h-3.5 w-3.5" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground text-center py-3">
                No reading lists yet. Create one below.
              </p>
            )}

            <div className="flex items-center gap-2 pt-2 border-t border-border/50">
              <Input
                value={quickListName}
                onChange={(e) => setQuickListName(e.target.value)}
                placeholder="New list name..."
                maxLength={80}
                className="rounded-xl h-10 flex-1"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleQuickCreateAndAdd();
                }}
              />
              <Button
                size="icon"
                onClick={handleQuickCreateAndAdd}
                disabled={!quickListName.trim()}
                aria-label="Create list and add story"
                className="rounded-xl h-10 w-10 shrink-0"
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <DialogFooter>
            <Button onClick={() => setAddToListStory(null)} className="rounded-xl w-full">
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BottomNavigationBar />
    </>
  );
}
