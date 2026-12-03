'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, useMemo, useRef, Suspense } from 'react';
import type { Story, User as AppUser } from '@/types';
import StoryCard from '@/components/shared/StoryCard';
import StorySpotlightOverlay, { type SpotlightStory } from '@/components/shared/StorySpotlightOverlay';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  BookOpen,
  Users,
  Search as SearchIcon,
  Loader2,
  X,
  SlidersHorizontal,
  Eye,
  ListOrdered,
  ChevronDown,
  TrendingUp,
  Clock,
  BookmarkPlus,
  BookmarkCheck,
  Sparkles,
  WifiOff,
  RotateCcw,
  Hash,
} from 'lucide-react';
import { db } from '@/lib/firebase';
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  onSnapshot,
} from 'firebase/firestore';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { getAllOfflineStories, parseSafeTimestamp } from '@/lib/offline-db';
import { cn, formatCompactNumber } from '@/lib/utils';
import NextImage from 'next/image';
import Header from '@/components/layout/Header';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';

type SearchStory = Story & {
  rating?: number;
  isMature?: boolean;
  dataAiHint?: string;
};

type SortOrder = 'relevance' | 'views' | 'newest' | 'rating';
type StatusFilter = 'all' | 'Ongoing' | 'Completed';
type LengthFilter = 'all' | 'short' | 'medium' | 'long';

const GENRES = [
  'Romance',
  'General Fiction',
  'Teen Fiction',
  'Fantasy',
  'Mystery',
  'Thriller',
  'Horror',
  'Sci-Fi',
  'Adventure',
  'Historical',
  'Poetry',
  'Non-Fiction',
  'Fanfiction',
  'Action',
];

const RECENT_SEARCHES_KEY = 'dvhideout_recent_searches_v1';
const MAX_RECENT_SEARCHES = 6;

const glassSurfaceStyle: React.CSSProperties = {
  backdropFilter: 'blur(24px) saturate(160%)',
  WebkitBackdropFilter: 'blur(24px) saturate(160%)',
};

const glassCardStyle: React.CSSProperties = {
  backdropFilter: 'blur(18px) saturate(150%)',
  WebkitBackdropFilter: 'blur(18px) saturate(150%)',
};

function scoreStoryMatch(story: SearchStory, rawTerm: string): number {
  const term = rawTerm.trim().toLowerCase();
  if (!term) return 1;
  const cleanTerm = term.startsWith('#') ? term.slice(1) : term;
  if (!cleanTerm) return 1;

  const title = (story.title || '').toLowerCase();
  const authorUser = (story.author?.username || '').toLowerCase();
  const authorDisplay = (story.author?.displayName || '').toLowerCase();
  const genre = (story.genre || '').toLowerCase();
  const summary = (story.summary || '').toLowerCase();
  const tags = Array.isArray(story.tags) ? story.tags.map((t) => String(t).toLowerCase()) : [];

  let score = 0;

  if (!term.startsWith('#')) {
    if (title === cleanTerm) score += 120;
    else if (title.startsWith(cleanTerm)) score += 90;
    else if (title.includes(cleanTerm)) score += 65;

    if (authorUser.includes(cleanTerm) || authorDisplay.includes(cleanTerm)) score += 50;
    if (genre.includes(cleanTerm)) score += 35;
    if (summary.includes(cleanTerm)) score += 20;
  }

  if (tags.some((t) => t === cleanTerm)) score += 80;
  else if (tags.some((t) => t.includes(cleanTerm))) score += 45;

  return score;
}

function SearchResults() {
  const searchParamsHook = useSearchParams();
  const router = useRouter();
  const { user, addToLibrary, removeFromLibrary } = useAuth();
  const { toast } = useToast();
  const isOnline = useOnlineStatus();

  const queryFromUrl = searchParamsHook.get('q') || '';
  const genreFromUrl = searchParamsHook.get('genre') || 'all';

  const [searchTerm, setSearchTerm] = useState(queryFromUrl);
  const [debouncedTerm, setDebouncedTerm] = useState(queryFromUrl);
  const [activeGenre, setActiveGenre] = useState(genreFromUrl);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [lengthFilter, setLengthFilter] = useState<LengthFilter>('all');
  const [matureFilter, setMatureFilter] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<SortOrder>('relevance');

  const [catalogStories, setCatalogStories] = useState<SearchStory[]>([]);
  const [cachedAuthors, setCachedAuthors] = useState<AppUser[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [isCatalogLoading, setIsCatalogLoading] = useState(true);
  const [isAuthorsLoading, setIsAuthorsLoading] = useState(false);
  const [togglingLibraryId, setTogglingLibraryId] = useState<string | null>(null);
  const [spotlightState, setSpotlightState] = useState<{ stories: SpotlightStory[]; index: number } | null>(null);
  const [isCategoryPopoverOpen, setIsCategoryPopoverOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const didLongPressRef = useRef(false);

  // Sync URL params cleanly if external link navigates here
  useEffect(() => {
    setSearchTerm(queryFromUrl);
    setDebouncedTerm(queryFromUrl);
    setActiveGenre(genreFromUrl);
  }, [queryFromUrl, genreFromUrl]);

  // Load recent searches from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setRecentSearches(parsed.filter((item): item is string => typeof item === 'string').slice(0, MAX_RECENT_SEARCHES));
        }
      }
    } catch {
      // ignore storage failure
    }
  }, []);

  // Keyboard shortcut: '/' focuses search input, 'Escape' blurs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTypingElsewhere =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (e.key === '/' && !isTypingElsewhere) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Debounce search text & persist recent searches when settled
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedTerm(searchTerm);
    }, 220);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const saveRecentSearch = (term: string) => {
    const clean = term.trim();
    if (clean.length < 2) return;
    setRecentSearches((prev) => {
      const next = [clean, ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(
        0,
        MAX_RECENT_SEARCHES
      );
      try {
        localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    const clean = debouncedTerm.trim();
    if (clean.length >= 2) {
      const saveTimer = setTimeout(() => saveRecentSearch(clean), 900);
      return () => clearTimeout(saveTimer);
    }
  }, [debouncedTerm]);

  // Live catalog subscription (online) + offline IndexedDB fallback
  useEffect(() => {
    let active = true;
    setIsCatalogLoading(true);

    if (!isOnline || !db) {
      getAllOfflineStories()
        .then((offline) => {
          if (!active) return;
          setCatalogStories(offline as SearchStory[]);
          setIsCatalogLoading(false);
        })
        .catch(() => {
          if (!active) return;
          setIsCatalogLoading(false);
        });
      return () => {
        active = false;
      };
    }

    const storiesQuery = query(
      collection(db, 'stories'),
      where('visibility', '==', 'Public'),
      orderBy('lastUpdated', 'desc'),
      limit(150)
    );

    const unsub = onSnapshot(
      storiesQuery,
      (snap) => {
        if (!active) return;
        const list = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ...data,
              tags: Array.isArray(data.tags) ? data.tags : [],
              chapters: Array.isArray(data.chapters) ? data.chapters : [],
              author: data.author || { id: '', username: 'unknown' },
              lastUpdated: data.lastUpdated?.toDate ? data.lastUpdated.toDate().toISOString() : data.lastUpdated,
            } as SearchStory;
          })
          .filter((s) => s.status !== 'Draft' && Boolean(s.title));
        setCatalogStories(list);
        setIsCatalogLoading(false);
      },
      async () => {
        if (!active) return;
        const offline = await getAllOfflineStories().catch(() => []);
        setCatalogStories(offline as SearchStory[]);
        setIsCatalogLoading(false);
      }
    );

    return () => {
      active = false;
      unsub();
    };
  }, [isOnline]);

  // Fetch authors batch for case-insensitive matching when searching
  useEffect(() => {
    if (!isOnline || !db || !debouncedTerm.trim()) return;
    if (cachedAuthors.length > 0) return;

    let active = true;
    setIsAuthorsLoading(true);
    getDocs(query(collection(db, 'users'), limit(120)))
      .then((snap) => {
        if (!active) return;
        setCachedAuthors(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as AppUser))
            .filter((u) => Boolean(u.username) && !u.isBanned)
        );
      })
      .catch(() => {
        // ignore author query issues
      })
      .finally(() => {
        if (active) setIsAuthorsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [debouncedTerm, isOnline, cachedAuthors.length]);

  const syncUrlParams = (nextTerm: string, nextGenre: string) => {
    const params = new URLSearchParams();
    if (nextTerm.trim()) params.set('q', nextTerm.trim());
    if (nextGenre !== 'all') params.set('genre', nextGenre);
    const qs = params.toString();
    router.replace(qs ? `/search?${qs}` : '/search', { scroll: false });
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchTerm(val);
    syncUrlParams(val, activeGenre);
  };

  const handleGenreClick = (genre: string) => {
    const nextGenre = activeGenre === genre ? 'all' : genre;
    setActiveGenre(nextGenre);
    syncUrlParams(searchTerm, nextGenre);
    setIsCategoryPopoverOpen(false);
  };

  const handleTagClick = (tag: string) => {
    const tagTerm = `#${tag}`;
    setSearchTerm(tagTerm);
    setDebouncedTerm(tagTerm);
    saveRecentSearch(tagTerm);
    syncUrlParams(tagTerm, activeGenre);
  };

  const handleRecentClick = (term: string) => {
    setSearchTerm(term);
    setDebouncedTerm(term);
    syncUrlParams(term, activeGenre);
  };

  const removeRecentSearch = (term: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setRecentSearches((prev) => {
      const next = prev.filter((item) => item !== term);
      try {
        localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const clearAllRecentSearches = () => {
    setRecentSearches([]);
    try {
      localStorage.removeItem(RECENT_SEARCHES_KEY);
    } catch {
      // ignore
    }
  };

  const handleClearSearch = () => {
    setSearchTerm('');
    setDebouncedTerm('');
    setActiveGenre('all');
    syncUrlParams('', 'all');
  };

  const resetRefineFilters = () => {
    setStatusFilter('all');
    setLengthFilter('all');
    setMatureFilter(false);
    setSortBy('relevance');
  };

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (lengthFilter !== 'all' ? 1 : 0) +
    (matureFilter ? 1 : 0) +
    (sortBy !== 'relevance' ? 1 : 0);

  // Extract top live tags from public catalog
  const popularTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const story of catalogStories) {
      for (const rawTag of story.tags || []) {
        const clean = String(rawTag).replace(/^#/, '').trim();
        if (!clean || clean.length > 24) continue;
        counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag]) => tag);
  }, [catalogStories]);

  // Apply genre + refine filters + sort to catalog
  const applyCommonFilters = (stories: SearchStory[]) => {
    return stories.filter((story) => {
      if (activeGenre !== 'all' && (story.genre || '').toLowerCase() !== activeGenre.toLowerCase()) {
        return false;
      }
      if (statusFilter !== 'all' && story.status !== statusFilter) {
        return false;
      }
      if (!matureFilter && story.isMature) {
        return false;
      }
      const partCount = story.chapters?.length || 0;
      if (lengthFilter === 'short' && (partCount < 1 || partCount > 5)) return false;
      if (lengthFilter === 'medium' && (partCount < 6 || partCount > 15)) return false;
      if (lengthFilter === 'long' && partCount < 16) return false;
      return true;
    });
  };

  const sortStories = (stories: (SearchStory & { _score?: number })[]) => {
    const copy = [...stories];
    copy.sort((a, b) => {
      if (sortBy === 'views') return (b.views || 0) - (a.views || 0);
      if (sortBy === 'rating') return (b.rating || 0) - (a.rating || 0);
      if (sortBy === 'newest') {
        const ta = parseSafeTimestamp(a.lastUpdated)?.getTime() || 0;
        const tb = parseSafeTimestamp(b.lastUpdated)?.getTime() || 0;
        return tb - ta;
      }
      // Relevance (or trending score when browsing)
      const scoreDiff = (b._score || 0) - (a._score || 0);
      if (scoreDiff !== 0) return scoreDiff;
      return ((b.views || 0) + (b.rating || 0) * 100) - ((a.views || 0) + (a.rating || 0) * 100);
    });
    return copy;
  };

  const trendingCarouselStories = useMemo(() => {
    return [...catalogStories]
      .filter((s) => matureFilter || !s.isMature)
      .sort((a, b) => ((b.views || 0) + (b.rating || 0) * 100) - ((a.views || 0) + (a.rating || 0) * 100))
      .slice(0, 10);
  }, [catalogStories, matureFilter]);

  const discoveryStories = useMemo(() => {
    const filtered = applyCommonFilters(catalogStories);
    return sortStories(filtered);
  }, [catalogStories, activeGenre, statusFilter, lengthFilter, matureFilter, sortBy]);

  const storyResults = useMemo(() => {
    const term = debouncedTerm.trim();
    if (!term && activeGenre === 'all' && activeFilterCount === 0) return [];
    const filtered = applyCommonFilters(catalogStories);
    if (!term) return sortStories(filtered);

    const scored = filtered
      .map((story) => ({ ...story, _score: scoreStoryMatch(story, term) }))
      .filter((story) => story._score > 0);
    return sortStories(scored);
  }, [catalogStories, debouncedTerm, activeGenre, statusFilter, lengthFilter, matureFilter, sortBy, activeFilterCount]);

  const userResults = useMemo(() => {
    const term = debouncedTerm.trim().toLowerCase().replace(/^@/, '');
    if (!term || term.startsWith('#')) return [];
    return cachedAuthors
      .filter((u) => {
        const uname = (u.username || '').toLowerCase();
        const dname = (u.displayName || '').toLowerCase();
        return uname.includes(term) || dname.includes(term);
      })
      .sort((a, b) => (b.followersCount || 0) - (a.followersCount || 0))
      .slice(0, 12);
  }, [cachedAuthors, debouncedTerm]);

  const libraryIds = useMemo(
    () => new Set((user?.readingList || []).filter((i) => i && i.id).map((i) => i.id)),
    [user?.readingList]
  );

  const handleToggleLibrary = async (story: SearchStory, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!user) {
      toast({ title: 'Sign in required', description: 'Sign in to save stories to your library.' });
      router.push('/auth/signin');
      return;
    }

    if (togglingLibraryId === story.id) return;
    setTogglingLibraryId(story.id);
    try {
      if (libraryIds.has(story.id)) {
        await removeFromLibrary(story.id);
      } else {
        await addToLibrary(story);
      }
    } finally {
      setTogglingLibraryId(null);
    }
  };

  // Long-press helper for editorial glass cards
  const clearCardLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleCardPointerDown = (
    e: React.PointerEvent,
    storyList: SearchStory[],
    idx: number
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    didLongPressRef.current = false;
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = setTimeout(() => {
      didLongPressRef.current = true;
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(14);
        } catch {
          // ignore
        }
      }
      setSpotlightState({ stories: storyList, index: idx });
    }, 420);
  };

  const handleCardPointerMove = (e: React.PointerEvent) => {
    if (!longPressStartRef.current) return;
    const dx = e.clientX - longPressStartRef.current.x;
    const dy = e.clientY - longPressStartRef.current.y;
    if (Math.hypot(dx, dy) > 10) {
      clearCardLongPress();
      longPressStartRef.current = null;
    }
  };

  const isBrowsing = !debouncedTerm.trim() && activeGenre === 'all' && activeFilterCount === 0;
  const hasResults = storyResults.length > 0 || userResults.length > 0;

  const renderEditorialStoryCard = (story: SearchStory, idx: number, sourceList: SearchStory[], showRank?: boolean) => {
    const inLibrary = libraryIds.has(story.id);
    const isBusy = togglingLibraryId === story.id;
    const coverSrc = story.coverImageUrl || '';
    const partCount = story.chapters?.length || 0;

    return (
      <Link
        href={`/stories/${story.id}`}
        key={story.id}
        onPointerDown={(e) => handleCardPointerDown(e, sourceList, idx)}
        onPointerMove={handleCardPointerMove}
        onPointerUp={clearCardLongPress}
        onPointerCancel={clearCardLongPress}
        onPointerLeave={clearCardLongPress}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          if (didLongPressRef.current) {
            didLongPressRef.current = false;
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className="group relative flex gap-4 sm:gap-5 p-4 rounded-3xl bg-white/60 dark:bg-white/[0.05] hover:bg-white/80 dark:hover:bg-white/[0.09] border border-white/75 dark:border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_12px_32px_rgba(15,23,42,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_16px_40px_rgba(0,0,0,0.35)] transition-all duration-200 hover:-translate-y-0.5 select-none"
        style={glassCardStyle}
      >
        <div className="relative w-24 sm:w-28 aspect-[2/3] shrink-0 rounded-2xl overflow-hidden bg-gradient-to-br from-primary/20 via-muted to-accent/20 shadow-md ring-1 ring-black/5 dark:ring-white/10">
          {coverSrc ? (
            <NextImage
              src={coverSrc}
              alt={story.title}
              fill
              referrerPolicy="no-referrer"
              draggable={false}
              sizes="(max-width: 640px) 96px, 112px"
              className="object-cover transition-transform duration-500 group-hover:scale-105 pointer-events-none"
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center">
              <BookOpen className="h-6 w-6 text-primary/60 mb-1" />
              <span className="text-[10px] font-semibold text-foreground/70 line-clamp-2">{story.title}</span>
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
          <div className="space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-baseline gap-2.5 min-w-0">
                {showRank && (
                  <span className="text-lg font-headline font-bold text-primary/70 tabular-nums shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                )}
                <h3 className="font-headline font-bold text-base sm:text-lg text-foreground group-hover:text-primary transition-colors line-clamp-2 leading-snug">
                  {story.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={(e) => handleToggleLibrary(story, e)}
                disabled={isBusy}
                aria-label={inLibrary ? `Remove ${story.title} from library` : `Add ${story.title} to library`}
                className={cn(
                  'min-h-[44px] min-w-[44px] -mt-1.5 -mr-1.5 rounded-2xl flex items-center justify-center transition-all active:scale-90 shrink-0',
                  inLibrary
                    ? 'bg-primary/15 text-primary hover:bg-primary/25'
                    : 'bg-black/[0.04] dark:bg-white/[0.06] text-muted-foreground hover:text-primary hover:bg-primary/10'
                )}
              >
                {isBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : inLibrary ? (
                  <BookmarkCheck className="h-4 w-4" />
                ) : (
                  <BookmarkPlus className="h-4 w-4" />
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              <span className="font-medium text-foreground/80">@{story.author?.username || 'author'}</span>
              {story.genre && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{story.genre}</span>
                </>
              )}
              {story.status && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={story.status === 'Completed' ? 'text-emerald-600 dark:text-emerald-400 font-medium' : ''}>
                    {story.status}
                  </span>
                </>
              )}
            </div>

            {story.summary && (
              <p className="text-xs sm:text-sm text-muted-foreground/90 line-clamp-2 leading-relaxed pt-0.5">
                {story.summary}
              </p>
            )}
          </div>

          <div className="pt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <div className="flex items-center gap-3 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Eye className="h-3.5 w-3.5 text-primary/70" />
                {formatCompactNumber(story.views || 0)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <ListOrdered className="h-3.5 w-3.5 text-accent/80" />
                {partCount} {partCount === 1 ? 'Part' : 'Parts'}
              </span>
            </div>

            {story.tags && story.tags.length > 0 && (
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground/80 truncate max-w-full">
                {story.tags.slice(0, 3).map((tag, tagIdx) => (
                  <span key={tag} className="truncate">
                    {tagIdx > 0 && <span className="mr-1.5" aria-hidden="true">·</span>}
                    #{String(tag).replace(/^#/, '')}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </Link>
    );
  };

  return (
    <div className="relative min-h-screen overflow-x-clip">
      {/* Subtle Ambient Light Mesh for Authentic Glass Refraction */}
      <div aria-hidden="true" className="fixed inset-0 -z-10 pointer-events-none overflow-hidden">
        <div className="absolute -top-24 left-1/4 w-[480px] h-[480px] rounded-full bg-primary/15 dark:bg-primary/20 blur-[120px]" />
        <div className="absolute top-1/3 -right-24 w-[420px] h-[420px] rounded-full bg-accent/15 dark:bg-accent/15 blur-[120px]" />
        <div className="absolute bottom-0 left-0 w-[360px] h-[360px] rounded-full bg-sky-400/10 dark:bg-sky-500/10 blur-[110px]" />
      </div>

      <Header />

      <main className="w-full min-w-0 max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4 pb-28 space-y-6">
        {/* Offline Mode Notice */}
        {!isOnline && (
          <div
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-200 text-xs sm:text-sm"
            style={glassCardStyle}
          >
            <div className="flex items-center gap-2.5">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>Offline mode active — searching stories saved to your device.</span>
            </div>
            <Link
              href="/library"
              className="font-semibold text-primary hover:underline whitespace-nowrap shrink-0"
            >
              Open Library
            </Link>
          </div>
        )}

        {/* Sticky Frosted Glass Command Bar (Compact to respect <=15% mobile sticky cap) */}
        <div className="sticky top-[3.75rem] md:top-[4.25rem] z-30">
          <div
            className="mx-auto max-w-5xl rounded-2xl bg-white/75 dark:bg-zinc-900/70 border border-white/80 dark:border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_12px_36px_rgba(15,23,42,0.08)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_18px_44px_rgba(0,0,0,0.45)] p-2 flex items-center gap-2"
            style={glassSurfaceStyle}
          >
            <div className="relative flex-1 min-w-0 flex items-center">
              <SearchIcon className="absolute left-3.5 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                ref={inputRef}
                value={searchTerm}
                onChange={handleInputChange}
                placeholder="Search titles, authors, #tags, or keywords..."
                aria-label="Search stories and authors"
                className="pl-10 pr-16 h-11 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] text-sm sm:text-base placeholder:text-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:bg-white/80 dark:focus-visible:bg-white/[0.1] transition-colors"
              />
              {!searchTerm && (
                <kbd className="hidden sm:inline-flex items-center justify-center absolute right-3 px-1.5 py-0.5 text-[11px] font-mono text-muted-foreground bg-white/60 dark:bg-white/10 border border-black/10 dark:border-white/15 rounded-md pointer-events-none">
                  /
                </kbd>
              )}
              {searchTerm && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear search"
                  className="absolute right-1 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Refine Filters Popover */}
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Refine search filters"
                  className={cn(
                    'min-h-[44px] px-3.5 sm:px-4 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-all shrink-0 whitespace-nowrap active:scale-95',
                    activeFilterCount > 0
                      ? 'bg-primary text-primary-foreground border-primary/40 shadow-md shadow-primary/20'
                      : 'bg-black/[0.04] dark:bg-white/[0.07] border-black/[0.08] dark:border-white/[0.12] text-foreground hover:bg-black/[0.08] dark:hover:bg-white/[0.12]'
                  )}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  <span className="hidden sm:inline">Refine</span>
                  {activeFilterCount > 0 && (
                    <span className="tabular-nums text-xs opacity-90">({activeFilterCount})</span>
                  )}
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={12}
                className="w-[90vw] max-w-sm p-5 rounded-3xl bg-white/85 dark:bg-zinc-900/85 border border-white/70 dark:border-white/[0.15] shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_24px_60px_rgba(0,0,0,0.28)]"
                style={glassSurfaceStyle}
              >
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-headline font-bold text-base">Refine Results</h3>
                    {activeFilterCount > 0 && (
                      <button
                        type="button"
                        onClick={resetRefineFilters}
                        className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-muted-foreground">Sort Order</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'relevance', label: 'Relevance' },
                          { id: 'views', label: 'Most Viewed' },
                          { id: 'newest', label: 'Recently Updated' },
                          { id: 'rating', label: 'Top Rated' },
                        ] as { id: SortOrder; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSortBy(opt.id)}
                          className={cn(
                            'min-h-[40px] px-3 rounded-xl text-xs font-semibold text-left transition-all border',
                            sortBy === opt.id
                              ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                              : 'bg-black/[0.03] dark:bg-white/[0.05] border-black/[0.06] dark:border-white/[0.08] text-foreground hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-muted-foreground">Completion Status</Label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['all', 'Ongoing', 'Completed'] as StatusFilter[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setStatusFilter(st)}
                          className={cn(
                            'min-h-[40px] px-2.5 rounded-xl text-xs font-semibold transition-all border',
                            statusFilter === st
                              ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                              : 'bg-black/[0.03] dark:bg-white/[0.05] border-black/[0.06] dark:border-white/[0.08] text-foreground hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
                          )}
                        >
                          {st === 'all' ? 'All' : st}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-muted-foreground">Story Length</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'all', label: 'Any Length' },
                          { id: 'short', label: 'Short (1-5)' },
                          { id: 'medium', label: 'Medium (6-15)' },
                          { id: 'long', label: 'Long (16+)' },
                        ] as { id: LengthFilter; label: string }[]
                      ).map((len) => (
                        <button
                          key={len.id}
                          type="button"
                          onClick={() => setLengthFilter(len.id)}
                          className={cn(
                            'min-h-[40px] px-3 rounded-xl text-xs font-semibold text-left transition-all border',
                            lengthFilter === len.id
                              ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                              : 'bg-black/[0.03] dark:bg-white/[0.05] border-black/[0.06] dark:border-white/[0.08] text-foreground hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
                          )}
                        >
                          {len.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-border/30">
                    <Label htmlFor="mature-toggle" className="text-xs font-semibold text-foreground cursor-pointer">
                      Include Mature Stories
                    </Label>
                    <Switch
                      id="mature-toggle"
                      checked={matureFilter}
                      onCheckedChange={setMatureFilter}
                    />
                  </div>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Interactive Genre Filter Ribbon & All-Genres Glass Popover */}
        <section aria-label="Story categories" className="max-w-5xl mx-auto flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 overflow-x-auto scrollbar-hide py-1">
            <button
              type="button"
              onClick={() => handleGenreClick('all')}
              className={cn(
                'min-h-[40px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-all active:scale-95',
                activeGenre === 'all'
                  ? 'bg-primary text-primary-foreground border-primary/50 shadow-md shadow-primary/20'
                  : 'bg-white/60 dark:bg-white/[0.06] border-white/70 dark:border-white/[0.12] text-muted-foreground hover:text-foreground hover:bg-white/80 dark:hover:bg-white/[0.1]'
              )}
              style={glassCardStyle}
            >
              All Genres
            </button>
            {GENRES.map((genre) => (
              <button
                key={genre}
                type="button"
                onClick={() => handleGenreClick(genre)}
                className={cn(
                  'min-h-[40px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-all active:scale-95',
                  activeGenre === genre
                    ? 'bg-primary text-primary-foreground border-primary/50 shadow-md shadow-primary/20'
                    : 'bg-white/60 dark:bg-white/[0.06] border-white/70 dark:border-white/[0.12] text-muted-foreground hover:text-foreground hover:bg-white/80 dark:hover:bg-white/[0.1]'
                )}
                style={glassCardStyle}
              >
                {genre}
              </button>
            ))}
          </div>

          <Popover open={isCategoryPopoverOpen} onOpenChange={setIsCategoryPopoverOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Browse all genres"
                className="min-h-[40px] min-w-[44px] px-3 rounded-xl bg-white/65 dark:bg-white/[0.08] border border-white/70 dark:border-white/[0.14] text-foreground hover:bg-white/85 dark:hover:bg-white/[0.14] flex items-center justify-center transition-all shrink-0"
                style={glassCardStyle}
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              sideOffset={10}
              className="w-[90vw] max-w-md p-5 rounded-3xl bg-white/85 dark:bg-zinc-900/85 border border-white/70 dark:border-white/[0.15] shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_24px_60px_rgba(0,0,0,0.28)]"
              style={glassSurfaceStyle}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-headline font-bold text-sm">Browse Genres</h4>
                  {activeGenre !== 'all' && (
                    <button
                      type="button"
                      onClick={() => handleGenreClick('all')}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      Reset
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {GENRES.map((genre) => (
                    <button
                      key={genre}
                      type="button"
                      onClick={() => handleGenreClick(genre)}
                      className={cn(
                        'min-h-[42px] px-3.5 rounded-xl text-xs font-semibold text-left transition-all border',
                        activeGenre === genre
                          ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                          : 'bg-black/[0.03] dark:bg-white/[0.05] border-black/[0.06] dark:border-white/[0.08] text-foreground hover:bg-black/[0.07] dark:hover:bg-white/[0.1]'
                      )}
                    >
                      {genre}
                    </button>
                  ))}
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </section>

        {/* Quick Discovery: Recent Searches & Popular Tags */}
        {isBrowsing && (recentSearches.length > 0 || popularTags.length > 0) && (
          <section className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4">
            {recentSearches.length > 0 && (
              <div
                className="p-4 sm:p-5 rounded-3xl bg-white/60 dark:bg-white/[0.05] border border-white/75 dark:border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_10px_28px_rgba(15,23,42,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_14px_34px_rgba(0,0,0,0.3)] space-y-3"
                style={glassCardStyle}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                    <Clock className="h-3.5 w-3.5 text-primary" />
                    <span>Recent Searches</span>
                  </div>
                  <button
                    type="button"
                    onClick={clearAllRecentSearches}
                    className="text-xs font-medium text-muted-foreground hover:text-primary transition-colors"
                  >
                    Clear
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentSearches.map((term) => (
                    <div
                      key={term}
                      className="inline-flex items-center rounded-xl bg-black/[0.04] dark:bg-white/[0.07] border border-black/[0.06] dark:border-white/[0.1] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => handleRecentClick(term)}
                        className="min-h-[36px] px-3 text-xs font-medium text-foreground hover:text-primary transition-colors"
                      >
                        {term}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => removeRecentSearch(term, e)}
                        aria-label={`Remove ${term} from recent searches`}
                        className="min-h-[36px] px-2 text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {popularTags.length > 0 && (
              <div
                className={cn(
                  'p-4 sm:p-5 rounded-3xl bg-white/60 dark:bg-white/[0.05] border border-white/75 dark:border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_10px_28px_rgba(15,23,42,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_14px_34px_rgba(0,0,0,0.3)] space-y-3',
                  recentSearches.length === 0 && 'md:col-span-2'
                )}
                style={glassCardStyle}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                  <Hash className="h-3.5 w-3.5 text-accent" />
                  <span>Trending Tags</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {popularTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleTagClick(tag)}
                      className="min-h-[36px] px-3 rounded-xl bg-black/[0.04] dark:bg-white/[0.07] hover:bg-primary/15 border border-black/[0.06] dark:border-white/[0.1] text-xs font-medium text-foreground hover:text-primary transition-all active:scale-95"
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Loading State */}
        {isCatalogLoading ? (
          <div className="flex flex-col items-center justify-center py-24 gap-4">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground font-medium">Loading stories...</p>
          </div>
        ) : isBrowsing ? (
          /* Discovery Mode */
          <div className="space-y-10 max-w-6xl mx-auto">
            {trendingCarouselStories.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
                      <TrendingUp className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-lg sm:text-xl font-headline font-bold">Hottest Trending</h2>
                      <p className="text-xs text-muted-foreground">Long-press any cover to open spotlight preview</p>
                    </div>
                  </div>
                  <Link href="/stories" className="text-xs font-semibold text-primary hover:underline">
                    Explore All
                  </Link>
                </div>

                <div className="flex overflow-x-auto gap-4 pb-2 scrollbar-hide">
                  {trendingCarouselStories.map((story, idx) => (
                    <StoryCard
                      key={story.id}
                      story={story}
                      onLongPress={() =>
                        setSpotlightState({
                          stories: trendingCarouselStories,
                          index: idx,
                        })
                      }
                    />
                  ))}
                </div>
              </section>
            )}

            <section className="space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-accent/15 text-accent flex items-center justify-center">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <h2 className="text-lg sm:text-xl font-headline font-bold">
                    Discover Stories
                    <span className="ml-2 text-sm font-normal text-muted-foreground tabular-nums">
                      ({discoveryStories.length})
                    </span>
                  </h2>
                </div>
              </div>

              {discoveryStories.length === 0 ? (
                <div
                  className="text-center py-16 px-6 rounded-3xl bg-white/55 dark:bg-white/[0.04] border border-white/70 dark:border-white/[0.1]"
                  style={glassCardStyle}
                >
                  <BookOpen className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
                  <h3 className="text-lg font-headline font-bold">No stories available</h3>
                  <p className="text-sm text-muted-foreground mt-1">
                    {!isOnline
                      ? 'Save stories to your Library while online to search them offline.'
                      : 'Check back soon for new public releases.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
                  {discoveryStories.map((story, idx) =>
                    renderEditorialStoryCard(story, idx, discoveryStories, true)
                  )}
                </div>
              )}
            </section>
          </div>
        ) : (
          /* Filtered Search Results */
          <div className="max-w-6xl mx-auto space-y-6">
            {!hasResults && !isAuthorsLoading ? (
              <div
                className="text-center py-20 px-6 rounded-3xl bg-white/60 dark:bg-white/[0.05] border border-white/75 dark:border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_12px_36px_rgba(15,23,42,0.06)]"
                style={glassCardStyle}
              >
                <SearchIcon className="h-12 w-12 text-muted-foreground/35 mx-auto mb-4" />
                <h3 className="text-xl font-headline font-bold">No matches found</h3>
                <p className="text-sm text-muted-foreground mt-1.5 mb-6 max-w-md mx-auto">
                  Try another keyword, remove a tag prefix, or reset your active genre and filter choices.
                </p>
                <Button
                  type="button"
                  onClick={() => {
                    handleClearSearch();
                    resetRefineFilters();
                  }}
                  className="rounded-xl px-6 h-11 font-semibold"
                >
                  Reset Search & Filters
                </Button>
              </div>
            ) : (
              <Tabs defaultValue="stories" className="w-full space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <TabsList
                    className="bg-white/65 dark:bg-white/[0.07] border border-white/75 dark:border-white/[0.12] p-1 rounded-2xl h-12 w-full sm:w-auto"
                    style={glassCardStyle}
                  >
                    <TabsTrigger
                      value="stories"
                      className="rounded-xl text-xs sm:text-sm font-semibold px-5 h-10 data-[state=active]:bg-background data-[state=active]:shadow-sm tabular-nums"
                    >
                      Stories ({storyResults.length})
                    </TabsTrigger>
                    <TabsTrigger
                      value="authors"
                      className="rounded-xl text-xs sm:text-sm font-semibold px-5 h-10 data-[state=active]:bg-background data-[state=active]:shadow-sm tabular-nums"
                    >
                      Authors ({userResults.length})
                    </TabsTrigger>
                  </TabsList>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {debouncedTerm.trim() && <span>Query: &ldquo;{debouncedTerm.trim()}&rdquo;</span>}
                    {activeGenre !== 'all' && (
                      <>
                        {debouncedTerm.trim() && <span aria-hidden="true">·</span>}
                        <span>Genre: {activeGenre}</span>
                      </>
                    )}
                    {activeFilterCount > 0 && (
                      <button
                        type="button"
                        onClick={resetRefineFilters}
                        className="ml-2 text-primary font-semibold hover:underline"
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                </div>

                <TabsContent value="stories" className="mt-0">
                  {storyResults.length > 0 ? (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
                      {storyResults.map((story, idx) =>
                        renderEditorialStoryCard(story, idx, storyResults, false)
                      )}
                    </div>
                  ) : (
                    <div
                      className="text-center py-16 px-6 rounded-3xl bg-white/55 dark:bg-white/[0.04] border border-white/70 dark:border-white/[0.1]"
                      style={glassCardStyle}
                    >
                      <BookOpen className="h-10 w-10 text-muted-foreground/35 mx-auto mb-3" />
                      <p className="text-sm text-muted-foreground">
                        No stories matched — check the Authors tab or adjust your filters.
                      </p>
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="authors" className="mt-0">
                  {isAuthorsLoading ? (
                    <div className="flex justify-center py-16">
                      <Loader2 className="h-8 w-8 animate-spin text-primary" />
                    </div>
                  ) : userResults.length > 0 ? (
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {userResults.map((author) => (
                        <Link
                          href={`/profile/${author.id}`}
                          key={author.id}
                          className="group p-5 rounded-3xl bg-white/60 dark:bg-white/[0.05] hover:bg-white/80 dark:hover:bg-white/[0.09] border border-white/75 dark:border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_12px_32px_rgba(15,23,42,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_16px_40px_rgba(0,0,0,0.35)] flex items-center gap-4 transition-all duration-200 hover:-translate-y-0.5"
                          style={glassCardStyle}
                        >
                          <Avatar className="w-16 h-16 border-2 border-white/80 dark:border-white/20 shadow-md shrink-0">
                            <AvatarImage src={author.avatarUrl} alt={author.username} />
                            <AvatarFallback className="text-base font-bold uppercase bg-primary/10 text-primary">
                              {(author.username || 'U').substring(0, 2)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1 min-w-0 space-y-1">
                            <h3 className="font-headline font-bold text-base truncate group-hover:text-primary transition-colors">
                              @{author.username}
                            </h3>
                            {author.displayName && (
                              <p className="text-xs text-muted-foreground truncate">{author.displayName}</p>
                            )}
                            {(author.bio || author.authorBio) && (
                              <p className="text-xs text-muted-foreground/80 line-clamp-1">
                                {author.bio || author.authorBio}
                              </p>
                            )}
                            <div className="flex items-center gap-1.5 pt-1 text-xs font-medium text-primary tabular-nums">
                              <Users className="h-3.5 w-3.5" />
                              <span>{formatCompactNumber(author.followersCount || 0)} Followers</span>
                            </div>
                          </div>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <div
                      className="text-center py-16 px-6 rounded-3xl bg-white/55 dark:bg-white/[0.04] border border-white/70 dark:border-white/[0.1]"
                      style={glassCardStyle}
                    >
                      <Users className="h-10 w-10 text-muted-foreground/35 mx-auto mb-3" />
                      <p className="text-sm text-muted-foreground">
                        {debouncedTerm.trim().startsWith('#')
                          ? 'Tag searches filter stories — enter a name or @username to find authors.'
                          : 'No matching authors found.'}
                      </p>
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            )}
          </div>
        )}
      </main>

      <StorySpotlightOverlay
        isOpen={Boolean(spotlightState)}
        stories={spotlightState?.stories || []}
        initialIndex={spotlightState?.index || 0}
        onClose={() => setSpotlightState(null)}
      />

      <BottomNavigationBar />
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-24">
          <Loader2 className="animate-spin text-primary h-10 w-10" />
        </div>
      }
    >
      <SearchResults />
    </Suspense>
  );
}
