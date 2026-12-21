'use client';

import { useAuth } from '@/hooks/useAuth';
import Link from 'next/link';
import {
  Loader2,
  Library,
  BookOpen,
  Search,
  LayoutGrid,
  List,
  DownloadCloud,
  CheckCircle2,
  WifiOff,
  X,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import YourStoryCard from '@/components/shared/YourStoryCard';
import { useState, useMemo, useEffect, useCallback } from 'react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import LibraryListItemCard from '@/components/shared/LibraryListItemCard';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useToast } from '@/hooks/use-toast';
import Header from '@/components/layout/Header';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';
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
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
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
import type { ReadingListItem } from '@/types';

type FilterTab = 'all' | 'reading' | 'offline' | 'ongoing' | 'completed';

const LIBRARY_VERIFY_TTL_MS = 60_000;
let cachedVerifiedIds: { key: string; ids: Set<string>; at: number } | null = null;

export default function LibraryPage() {
  const { user, loading } = useAuth();
  const { toast } = useToast();
  const isOnline = useOnlineStatus();
  const isOffline = !isOnline;

  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState('updated-desc');
  const [filterStatus, setFilterStatus] = useState<FilterTab>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{ done: number; total: number } | null>(null);
  const [isClearingOffline, setIsClearingOffline] = useState(false);
  const [existingStoryIds, setExistingStoryIds] = useState<Set<string> | null>(() => cachedVerifiedIds?.ids ?? null);
  const [offlineStories, setOfflineStories] = useState<OfflineStory[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgress>>({});

  const readingList = user?.readingList || [];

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
          const fallback = new Set(ids);
          setExistingStoryIds(fallback);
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

  // Automatically background-cache the next chapter for library stories when connected
  useEffect(() => {
    if (isOffline || isSyncingAll || combinedLibraryStories.length === 0) return;

    let cancelled = false;
    const backgroundCacheNextChapters = async () => {
      for (const item of combinedLibraryStories) {
        if (cancelled) break;
        await prefetchNextChapterForLibraryStory(item, undefined, progressMap[item.id] || null).catch(() => {});
      }
    };

    backgroundCacheNextChapters();
    return () => {
      cancelled = true;
    };
  }, [isOffline, isSyncingAll, combinedLibraryStories, progressMap]);

  const counts = useMemo(() => {
    let offline = 0;
    let reading = 0;
    let ongoing = 0;
    let completed = 0;

    for (const s of combinedLibraryStories) {
      if (offlineStoryMap.has(s.id)) offline++;
      if (progressMap[s.id]) reading++;
      const status = s.status?.toLowerCase();
      if (status === 'ongoing') ongoing++;
      if (status === 'completed') completed++;
    }

    return {
      all: combinedLibraryStories.length,
      reading,
      offline,
      ongoing,
      completed,
    };
  }, [combinedLibraryStories, offlineStoryMap, progressMap]);

  const filteredAndSortedList = useMemo(() => {
    // Strictly deduplicate before filtering/sorting
    const uniqueMap = new Map<string, ReadingListItem | OfflineStory>();
    for (const s of combinedLibraryStories) {
      if (s && s.id && !uniqueMap.has(s.id)) {
        uniqueMap.set(s.id, s);
      }
    }
    let stories = Array.from(uniqueMap.values());

    if (searchTerm.trim()) {
      const term = searchTerm.trim().toLowerCase();
      stories = stories.filter(
        (s) =>
          s.title.toLowerCase().includes(term) ||
          s.author?.username?.toLowerCase().includes(term)
      );
    }

    switch (filterStatus) {
      case 'reading':
        stories = stories.filter((s) => Boolean(progressMap[s.id]));
        break;
      case 'offline':
        stories = stories.filter((s) => offlineStoryMap.has(s.id));
        break;
      case 'ongoing':
        stories = stories.filter((s) => s.status?.toLowerCase() === 'ongoing');
        break;
      case 'completed':
        stories = stories.filter((s) => s.status?.toLowerCase() === 'completed');
        break;
      case 'all':
      default:
        break;
    }

    const indexMap = new Map<string, number>();
    readingList.forEach((story, index) => {
      if (story?.id && !indexMap.has(story.id)) {
        indexMap.set(story.id, index);
      }
    });

    stories.sort((a, b) => {
      switch (sortBy) {
        case 'title-asc':
          return a.title.localeCompare(b.title);
        case 'progress-desc': {
          const pA = progressMap[a.id]?.updatedAt || 0;
          const pB = progressMap[b.id]?.updatedAt || 0;
          return pB - pA;
        }
        case 'added-desc':
          return (indexMap.get(b.id) ?? -1) - (indexMap.get(a.id) ?? -1);
        case 'updated-desc':
        default: {
          const dateA = parseSafeTimestamp(a.lastUpdated)?.getTime() || 0;
          const dateB = parseSafeTimestamp(b.lastUpdated)?.getTime() || 0;
          return dateB - dateA;
        }
      }
    });

    return stories;
  }, [combinedLibraryStories, searchTerm, filterStatus, sortBy, readingList, progressMap, offlineStoryMap]);

  const allSavedOffline = useMemo(() => {
    if (combinedLibraryStories.length === 0) return false;
    return combinedLibraryStories.every((s) => offlineStoryMap.has(s.id));
  }, [combinedLibraryStories, offlineStoryMap]);

  const handleSyncAll = async () => {
    if (combinedLibraryStories.length === 0 || isOffline || isSyncingAll) return;

    const toSync = combinedLibraryStories;
    setIsSyncingAll(true);
    setSyncProgress({ done: 0, total: toSync.length });
    toast({
      title: 'Saving to device',
      description: `Downloading ${toSync.length} ${toSync.length === 1 ? 'story' : 'stories'} for offline reading...`,
    });

    let savedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < toSync.length; i++) {
      const item = toSync[i];
      try {
        // Silent per-item saves prevent mid-loop state cascades and card duplication
        await saveStoryOffline(item, { silent: true });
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
        title: 'Stories Saved',
        description: `${savedCount} ${savedCount === 1 ? 'story is' : 'stories are'} ready to read offline.`,
      });
    } else if (savedCount > 0) {
      toast({
        title: 'Partially Saved',
        description: `Saved ${savedCount} stories. ${failedCount} failed to sync.`,
        variant: 'destructive',
      });
    } else {
      toast({
        title: 'Save Failed',
        description: 'Make sure you have a stable connection to finish saving.',
        variant: 'destructive',
      });
    }
  };

  const handleClearAllOffline = async () => {
    setIsClearingOffline(true);
    try {
      await clearAllOfflineStories();
      await refreshOfflineData();
      toast({ title: 'Offline storage cleared', description: 'Removed downloaded stories from this device.' });
    } finally {
      setIsClearingOffline(false);
    }
  };

  const showSignInPrompt = !user && !isOffline && offlineStories.length === 0;
  const isInitialLoading = loading && !user && offlineStories.length === 0;

  const filterTabs: { id: FilterTab; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'reading', label: 'In Progress', count: counts.reading },
    { id: 'offline', label: 'Offline Saved', count: counts.offline },
    { id: 'ongoing', label: 'Ongoing', count: counts.ongoing },
    { id: 'completed', label: 'Completed', count: counts.completed },
  ];

  const syncPercent = syncProgress ? Math.round((syncProgress.done / Math.max(1, syncProgress.total)) * 100) : 0;

  return (
    <>
      <Header />
      <main className="w-full min-w-0 max-w-7xl mx-auto pt-5 sm:pt-6 pb-28 md:pb-14 px-3 sm:px-6 lg:px-8">
        {isInitialLoading ? (
          <div className="flex flex-col justify-center items-center min-h-[55vh] gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm font-medium text-muted-foreground">Loading your library...</p>
          </div>
        ) : showSignInPrompt ? (
          <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-8 bg-card/50 rounded-3xl border border-border/50 max-w-xl mx-auto">
            <div className="h-16 w-16 rounded-2xl bg-muted flex items-center justify-center mb-5">
              <Library className="h-8 w-8 text-muted-foreground" />
            </div>
            <h1 className="text-2xl font-headline font-bold mb-2">Your Reading Library</h1>
            <p className="text-sm text-muted-foreground max-w-xs mx-auto mb-6 leading-relaxed">
              Sign in to save stories, track your reading progress, and download chapters for offline reading.
            </p>
            <Link href="/auth/signin">
              <Button size="lg" className="rounded-xl px-8 h-11 font-semibold">
                Sign In to Continue
              </Button>
            </Link>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Editorial Library Header */}
            <header className="flex flex-col gap-5 border-b border-border/50 pb-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h1 className="text-2xl sm:text-3xl font-headline font-bold tracking-tight text-foreground">
                    My Library
                  </h1>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground tabular-nums">
                    <span>{counts.all} {counts.all === 1 ? 'story' : 'stories'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{counts.offline} saved offline</span>
                    {counts.reading > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{counts.reading} in progress</span>
                      </>
                    )}
                    {isOffline && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1.5 text-amber-500 font-medium">
                          <WifiOff className="h-3.5 w-3.5" />
                          Offline Mode
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  <Button
                    variant={allSavedOffline ? 'outline' : 'default'}
                    onClick={handleSyncAll}
                    disabled={isSyncingAll || combinedLibraryStories.length === 0 || isOffline}
                    className={cn(
                      'rounded-xl h-11 px-4 font-semibold gap-2 whitespace-nowrap shrink-0',
                      allSavedOffline && 'border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10'
                    )}
                  >
                    {isSyncingAll ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : allSavedOffline ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <DownloadCloud className="h-4 w-4" />
                    )}
                    {isSyncingAll && syncProgress
                      ? `Saving ${syncProgress.done}/${syncProgress.total}`
                      : isOffline
                      ? 'Offline Ready'
                      : allSavedOffline
                      ? 'All Saved Offline'
                      : 'Save All Offline'}
                  </Button>

                  {counts.offline > 0 && !isOffline && (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="outline"
                          disabled={isSyncingAll || isClearingOffline}
                          className="rounded-xl h-11 px-3.5 font-medium gap-1.5 text-muted-foreground hover:text-destructive hover:border-destructive/40 whitespace-nowrap shrink-0"
                        >
                          <Trash2 className="h-4 w-4" />
                          <span className="hidden sm:inline">Clear Offline</span>
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent className="rounded-2xl">
                        <AlertDialogHeader>
                          <AlertDialogTitle>Clear offline downloads?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This removes {counts.offline} downloaded {counts.offline === 1 ? 'story' : 'stories'} from your device storage. Your cloud library remains untouched.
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

              {isSyncingAll && syncProgress && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                    <span>Downloading stories and chapters for offline reading</span>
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

              {isOffline && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-foreground/90 flex items-center gap-3">
                  <WifiOff className="h-4 w-4 text-amber-500 shrink-0" />
                  <p>
                    You&apos;re offline. Tap any saved story to jump straight into reading. Voting, commenting, and library edits are paused until you reconnect.
                  </p>
                </div>
              )}

              {/* Filter Tabs + Search / Sort / View Controls */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
                  {filterTabs.map((tab) => {
                    const isActive = filterStatus === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFilterStatus(tab.id)}
                        className={cn(
                          'px-3.5 h-10 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 tabular-nums',
                          isActive
                            ? 'bg-primary text-primary-foreground shadow-sm'
                            : 'bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted'
                        )}
                      >
                        <span>{tab.label}</span>
                        <span className={cn('text-xs', isActive ? 'opacity-90' : 'opacity-65')}>
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                  <div className="relative flex-grow">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                    <Input
                      placeholder="Search saved stories or authors..."
                      className="pl-10 pr-10 rounded-xl bg-muted/40 border-border/50 h-11"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                    {searchTerm && (
                      <button
                        type="button"
                        onClick={() => setSearchTerm('')}
                        aria-label="Clear search"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="flex gap-2 h-11">
                    <Select value={sortBy} onValueChange={setSortBy}>
                      <SelectTrigger className="flex-1 sm:w-44 h-11 rounded-xl bg-card border-border/50">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl">
                        <SelectItem value="updated-desc">Recently Updated</SelectItem>
                        <SelectItem value="added-desc">Recently Added</SelectItem>
                        <SelectItem value="progress-desc">Last Read</SelectItem>
                        <SelectItem value="title-asc">Title (A–Z)</SelectItem>
                      </SelectContent>
                    </Select>

                    <div className="flex items-center rounded-xl border border-border/50 bg-card p-1 gap-0.5">
                      <Button
                        type="button"
                        variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
                        size="icon"
                        onClick={() => setViewMode('grid')}
                        aria-label="Grid view"
                        className="rounded-lg h-9 w-9"
                      >
                        <LayoutGrid className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant={viewMode === 'list' ? 'secondary' : 'ghost'}
                        size="icon"
                        onClick={() => setViewMode('list')}
                        aria-label="List view"
                        className="rounded-lg h-9 w-9"
                      >
                        <List className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </header>

            {filteredAndSortedList.length > 0 ? (
              viewMode === 'grid' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-4 gap-y-8">
                  {filteredAndSortedList.map((item) => (
                    <YourStoryCard
                      key={item.id}
                      story={item}
                      isOffline={isOffline}
                      isSavedOffline={offlineStoryMap.has(item.id)}
                      progress={progressMap[item.id] || null}
                      onOfflineStatusChange={refreshOfflineData}
                    />
                  ))}
                </div>
              ) : (
                <div className="space-y-3 max-w-4xl">
                  {filteredAndSortedList.map((item) => (
                    <LibraryListItemCard
                      key={item.id}
                      story={item}
                      isOffline={isOffline}
                      isSavedOffline={offlineStoryMap.has(item.id)}
                      progress={progressMap[item.id] || null}
                      onOfflineStatusChange={refreshOfflineData}
                    />
                  ))}
                </div>
              )
            ) : (
              <div className="text-center py-20 px-6 bg-card/40 rounded-3xl border border-dashed border-border/60 max-w-xl mx-auto flex flex-col items-center">
                <div className="h-14 w-14 rounded-2xl bg-muted/60 flex items-center justify-center mb-4">
                  <BookOpen className="h-7 w-7 text-muted-foreground" />
                </div>
                <h2 className="text-xl font-headline font-bold text-foreground mb-2">
                  {searchTerm || filterStatus !== 'all'
                    ? 'No matching stories'
                    : isOffline
                    ? 'No Saved Offline Stories'
                    : 'Your library is empty'}
                </h2>
                <p className="text-sm text-muted-foreground max-w-sm leading-relaxed">
                  {searchTerm || filterStatus !== 'all'
                    ? 'No stories matched your current search or filter.'
                    : isOffline
                    ? 'Connect to the internet and tap "Save All Offline" or the download button on any story to read offline.'
                    : 'Save stories you want to read later or download to your device.'}
                </p>
                {searchTerm || filterStatus !== 'all' ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearchTerm('');
                      setFilterStatus('all');
                    }}
                    className="mt-6 rounded-xl h-10 px-6 font-medium"
                  >
                    Clear Filters
                  </Button>
                ) : !isOffline ? (
                  <Link href="/stories" className="mt-6">
                    <Button className="rounded-xl px-8 h-11 font-semibold">
                      Explore Stories
                    </Button>
                  </Link>
                ) : null}
              </div>
            )}
          </div>
        )}
      </main>
      <BottomNavigationBar />
    </>
  );
}
