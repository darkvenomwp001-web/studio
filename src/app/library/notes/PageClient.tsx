'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { addDoc, collection, doc, getDoc, serverTimestamp, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import BookCoverImage from '@/components/shared/BookCoverImage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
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
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import {
  getAllOfflineStories,
  getAllReadingProgress,
  type OfflineStory,
  type ReadingProgress,
} from '@/lib/offline-db';
import {
  READING_STATE_OPTIONS,
  REVIEW_PROMPT_SNIPPETS,
  SHELF_MOOD_OPTIONS,
  SHELF_STANDOUT_OPTIONS,
  SHELF_STATUS_GRADIENTS,
  buildShelfNoteShareDraft,
  formatShelfRatingNumber,
  persistShelfNotesList,
  readLocalLibraryMeta,
} from '@/lib/shelf-notes';
import type { ReadingListItem, ShelfNote, ShelfNoteEntry } from '@/types';
import {
  ArrowLeft,
  BookOpen,
  Check,
  EyeOff,
  Globe,
  Loader2,
  Lock,
  Minus,
  NotebookPen,
  Plus,
  Search,
  Send,
  Share2,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Type,
  WifiOff,
  X,
} from 'lucide-react';

type StudioStory = ReadingListItem | OfflineStory;
type NoteCategory = ShelfNoteEntry['category'];

const ENTRY_CATEGORIES: Array<{ id: NoteCategory; label: string }> = [
  { id: 'thought', label: 'Thought' },
  { id: 'quote', label: 'Quote' },
  { id: 'theory', label: 'Theory' },
  { id: 'character', label: 'Character' },
];

const SUB_RATING_FIELDS: Array<{
  key: keyof NonNullable<ShelfNote['subRatings']>;
  label: string;
}> = [
  { key: 'plot', label: 'Plot' },
  { key: 'characters', label: 'Characters' },
  { key: 'writing', label: 'Writing' },
  { key: 'pacing', label: 'Pacing' },
];

function createEmptyDraft(story: StudioStory, existing?: ShelfNote | null): {
  rating: number;
  readingState: NonNullable<ShelfNote['readingState']>;
  startedAt: string;
  finishedAt: string;
  recommend: ShelfNote['recommend'];
  containsSpoilers: boolean;
  headline: string;
  note: string;
  moods: string[];
  favoriteLine: string;
  favoriteMoment: string;
  lovedMost: string[];
  critiqueNotes: string;
  subRatings: NonNullable<ShelfNote['subRatings']>;
  extraNotes: ShelfNoteEntry[];
} {
  const moods = existing?.moods?.length
    ? existing.moods
    : existing?.mood
    ? [existing.mood]
    : [];

  return {
    rating: existing?.rating ?? 5,
    readingState: existing?.readingState ?? 'reading',
    startedAt: existing?.startedAt ?? '',
    finishedAt: existing?.finishedAt ?? '',
    recommend: existing?.recommend,
    containsSpoilers: Boolean(existing?.containsSpoilers),
    headline: existing?.headline ?? '',
    note: existing?.note ?? '',
    moods,
    favoriteLine: existing?.favoriteLine ?? '',
    favoriteMoment: existing?.favoriteMoment ?? '',
    lovedMost: existing?.lovedMost ?? [],
    critiqueNotes: existing?.critiqueNotes ?? '',
    subRatings: existing?.subRatings ?? {},
    extraNotes: existing?.extraNotes ?? [],
  };
}

export default function ShelfNoteStudioPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryStoryId = searchParams.get('storyId')?.trim() || '';

  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const isOnline = useOnlineStatus();
  const isOffline = !isOnline;
  const { showIsland } = useDynamicIsland();
  const { config: cfg, aspectRatioCss } = useHomepageDisplay();

  const [offlineStories, setOfflineStories] = useState<OfflineStory[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgress>>({});
  const [fetchedStory, setFetchedStory] = useState<StudioStory | null>(null);
  const [isHydratingStory, setIsHydratingStory] = useState(false);

  const [shelfNotes, setShelfNotes] = useState<ShelfNote[]>([]);
  const [selectedStory, setSelectedStory] = useState<StudioStory | null>(null);

  // Picker filters when selecting a book
  const [bookSearch, setBookSearch] = useState('');
  const [bookFilter, setBookFilter] = useState<'all' | 'unreviewed' | 'noted'>('all');

  // Review & Writing Studio states
  const [writingFont, setWritingFont] = useState<'sans' | 'serif'>('serif');
  const [rating, setRating] = useState<number>(5);
  const [readingState, setReadingState] =
    useState<NonNullable<ShelfNote['readingState']>>('reading');
  const [startedAt, setStartedAt] = useState('');
  const [finishedAt, setFinishedAt] = useState('');
  const [recommend, setRecommend] = useState<ShelfNote['recommend']>(undefined);
  const [containsSpoilers, setContainsSpoilers] = useState(false);
  const [headline, setHeadline] = useState('');
  const [noteText, setNoteText] = useState('');
  const [moods, setMoods] = useState<string[]>([]);
  const [favoriteLine, setFavoriteLine] = useState('');
  const [favoriteMoment, setFavoriteMoment] = useState('');
  const [lovedMost, setLovedMost] = useState<string[]>([]);
  const [critiqueNotes, setCritiqueNotes] = useState('');
  const [subRatings, setSubRatings] = useState<NonNullable<ShelfNote['subRatings']>>({});
  const [extraNotes, setExtraNotes] = useState<ShelfNoteEntry[]>([]);

  // Composer for "Other Notes" log entries
  const [entryCategory, setEntryCategory] = useState<NoteCategory>('thought');
  const [entryChapter, setEntryChapter] = useState('');
  const [entryContent, setEntryContent] = useState('');

  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);

  const [shareState, setShareState] = useState<{
    mode: 'status' | 'feed';
    note: ShelfNote;
    draft: string;
    gradient: string;
    visibility: 'public' | 'close-friends';
  } | null>(null);
  const [isPostingShare, setIsPostingShare] = useState(false);

  // Hydrate offline library + reading progress
  useEffect(() => {
    let active = true;
    Promise.all([getAllOfflineStories(), getAllReadingProgress()])
      .then(([saved, progress]) => {
        if (!active) return;
        setOfflineStories(saved);
        setProgressMap(progress);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Hydrate shelf notes from user profile or localStorage mirror
  useEffect(() => {
    const local = readLocalLibraryMeta(user?.id);
    const hydrated = Array.isArray(user?.shelfNotes)
      ? user!.shelfNotes!
      : Array.isArray(local.shelfNotes)
      ? local.shelfNotes
      : [];
    setShelfNotes(hydrated);
  }, [user?.id, user?.shelfNotes]);

  const combinedLibraryStories = useMemo(() => {
    const map = new Map<string, StudioStory>();
    const readingList = user?.readingList || [];
    if (!isOffline) {
      for (const item of readingList) {
        if (item?.id) map.set(String(item.id).trim(), { ...item, id: String(item.id).trim() });
      }
    }
    for (const off of offlineStories) {
      if (off?.id) map.set(String(off.id).trim(), { ...off, id: String(off.id).trim() });
    }
    if (fetchedStory?.id && !map.has(fetchedStory.id)) {
      map.set(fetchedStory.id, fetchedStory);
    }
    return Array.from(map.values());
  }, [user?.readingList, isOffline, offlineStories, fetchedStory]);

  const shelfNoteByStoryId = useMemo(() => {
    const map = new Map<string, ShelfNote>();
    shelfNotes.forEach((n) => map.set(n.storyId, n));
    return map;
  }, [shelfNotes]);

  // Fetch story by ID directly if user opened a link for a story not yet in local list
  useEffect(() => {
    if (!queryStoryId) return;
    const inLib = combinedLibraryStories.find((s) => s.id === queryStoryId);
    if (inLib) return;

    const existingNote = shelfNoteByStoryId.get(queryStoryId);
    if (isOffline || !db) {
      if (existingNote) {
        setFetchedStory({
          id: existingNote.storyId,
          title: existingNote.storyTitle,
          coverImageUrl: existingNote.coverImageUrl,
          author: existingNote.authorUsername
            ? { id: '', username: existingNote.authorUsername }
            : { id: '', username: 'author' },
          chapters: [],
          lastUpdated: existingNote.updatedAt,
        });
      }
      return;
    }

    let cancelled = false;
    setIsHydratingStory(true);
    getDoc(doc(db, 'stories', queryStoryId))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data() as any;
          setFetchedStory({
            id: snap.id,
            title: data.title || existingNote?.storyTitle || 'Untitled Story',
            coverImageUrl: data.coverImageUrl || existingNote?.coverImageUrl || '',
            author: data.author || { id: '', username: existingNote?.authorUsername || 'author' },
            chapters: Array.isArray(data.chapters) ? data.chapters : [],
            lastUpdated: data.lastUpdated,
            status: data.status,
          });
        } else if (existingNote) {
          setFetchedStory({
            id: existingNote.storyId,
            title: existingNote.storyTitle,
            coverImageUrl: existingNote.coverImageUrl,
            author: existingNote.authorUsername
              ? { id: '', username: existingNote.authorUsername }
              : { id: '', username: 'author' },
            chapters: [],
            lastUpdated: existingNote.updatedAt,
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsHydratingStory(false);
      });

    return () => {
      cancelled = true;
    };
  }, [queryStoryId, combinedLibraryStories, shelfNoteByStoryId, isOffline]);

  const applyStoryToStudio = useCallback(
    (story: StudioStory, updateUrl = true) => {
      const existing = shelfNoteByStoryId.get(story.id) || null;
      const draft = createEmptyDraft(story, existing);
      setSelectedStory(story);
      setRating(draft.rating);
      setReadingState(draft.readingState);
      setStartedAt(draft.startedAt);
      setFinishedAt(draft.finishedAt);
      setRecommend(draft.recommend);
      setContainsSpoilers(draft.containsSpoilers);
      setHeadline(draft.headline);
      setNoteText(draft.note);
      setMoods(draft.moods);
      setFavoriteLine(draft.favoriteLine);
      setFavoriteMoment(draft.favoriteMoment);
      setLovedMost(draft.lovedMost);
      setCritiqueNotes(draft.critiqueNotes);
      setSubRatings(draft.subRatings);
      setExtraNotes(draft.extraNotes);
      setEntryCategory('thought');
      setEntryChapter('');
      setEntryContent('');
      setIsDirty(false);
      setLastSavedAt(existing?.updatedAt || null);

      if (updateUrl && typeof window !== 'undefined') {
        window.history.replaceState(
          null,
          '',
          `/library/notes?storyId=${encodeURIComponent(story.id)}`
        );
      }
    },
    [shelfNoteByStoryId]
  );

  // Sync URL ?storyId= selection once when story list hydrates
  useEffect(() => {
    if (!queryStoryId || selectedStory?.id === queryStoryId) return;
    const match = combinedLibraryStories.find((s) => s.id === queryStoryId);
    if (match) {
      applyStoryToStudio(match, false);
    }
  }, [queryStoryId, selectedStory?.id, combinedLibraryStories, applyStoryToStudio]);

  const handleClearBookSelection = () => {
    setSelectedStory(null);
    setIsDirty(false);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '/library/notes');
    }
  };

  const wordCount = useMemo(() => {
    const trimmed = noteText.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [noteText]);

  const buildCurrentShelfNotePayload = useCallback((): ShelfNote | null => {
    if (!selectedStory) return null;
    const cleanSubRatings: NonNullable<ShelfNote['subRatings']> = {};
    for (const f of SUB_RATING_FIELDS) {
      const val = subRatings[f.key];
      if (typeof val === 'number' && val >= 1 && val <= 5) {
        cleanSubRatings[f.key] = val;
      }
    }

    return {
      storyId: selectedStory.id,
      storyTitle: selectedStory.title,
      coverImageUrl: selectedStory.coverImageUrl || '',
      authorUsername: selectedStory.author?.username || '',
      rating,
      readingState,
      startedAt: startedAt || undefined,
      finishedAt: finishedAt || undefined,
      recommend,
      containsSpoilers: containsSpoilers || undefined,
      headline: headline.trim() || undefined,
      note: noteText.trim(),
      mood: moods[0] || undefined,
      moods: moods.length > 0 ? moods : undefined,
      favoriteLine: favoriteLine.trim() || undefined,
      favoriteMoment: favoriteMoment.trim() || undefined,
      lovedMost: lovedMost.length > 0 ? lovedMost : undefined,
      critiqueNotes: critiqueNotes.trim() || undefined,
      subRatings: Object.keys(cleanSubRatings).length > 0 ? cleanSubRatings : undefined,
      extraNotes: extraNotes.length > 0 ? extraNotes : undefined,
      updatedAt: new Date().toISOString(),
    };
  }, [
    selectedStory,
    rating,
    readingState,
    startedAt,
    finishedAt,
    recommend,
    containsSpoilers,
    headline,
    noteText,
    moods,
    favoriteLine,
    favoriteMoment,
    lovedMost,
    critiqueNotes,
    subRatings,
    extraNotes,
  ]);

  const handleSave = useCallback(async () => {
    const payload = buildCurrentShelfNotePayload();
    if (!payload) {
      toast({ title: 'Choose a book first', variant: 'destructive' });
      return;
    }
    const hasContent =
      Boolean(payload.note) ||
      Boolean(payload.headline) ||
      Boolean(payload.favoriteLine) ||
      Boolean(payload.favoriteMoment) ||
      Boolean(payload.critiqueNotes) ||
      Boolean(payload.extraNotes && payload.extraNotes.length > 0);

    if (!hasContent) {
      toast({
        title: 'Write a quick thought first',
        description: 'Add a headline, review, favorite line, or an extra note before saving.',
        variant: 'destructive',
      });
      return;
    }

    setIsSaving(true);
    try {
      const nextNotes = [payload, ...shelfNotes.filter((n) => n.storyId !== payload.storyId)];
      await persistShelfNotesList(nextNotes, { userId: user?.id, isOffline });
      setShelfNotes(nextNotes);
      setIsDirty(false);
      setLastSavedAt(payload.updatedAt);
      showIsland({ title: 'Shelf Note Saved', type: 'success', image: user?.avatarUrl });
      toast({
        title: 'Shelf note saved',
        description: `Updated your review & notes for "${payload.storyTitle}".`,
      });
    } finally {
      setIsSaving(false);
    }
  }, [buildCurrentShelfNotePayload, shelfNotes, user?.id, user?.avatarUrl, isOffline, showIsland, toast]);

  // Keyboard shortcut Cmd/Ctrl + S to save while writing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && selectedStory) {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedStory, handleSave]);

  const handleDeleteNote = async () => {
    if (!selectedStory) return;
    const nextNotes = shelfNotes.filter((n) => n.storyId !== selectedStory.id);
    await persistShelfNotesList(nextNotes, { userId: user?.id, isOffline });
    setShelfNotes(nextNotes);
    setIsDeleteConfirmOpen(false);
    toast({ title: 'Shelf note deleted' });
    router.push('/library?tab=shelf-notes');
  };

  const handleToggleMood = (option: string) => {
    setMoods((prev) => {
      if (prev.includes(option)) return prev.filter((item) => item !== option);
      if (prev.length >= 4) {
        toast({ title: 'Up to 4 vibes per note' });
        return prev;
      }
      return [...prev, option];
    });
    setIsDirty(true);
  };

  const handleToggleStandout = (option: string) => {
    setLovedMost((prev) =>
      prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option]
    );
    setIsDirty(true);
  };

  const handleAppendPrompt = (snippetText: string) => {
    setNoteText((prev) => {
      const prefix = prev.trim() ? `${prev.trimEnd()}\n\n` : '';
      return `${prefix}${snippetText}`.slice(0, 10000);
    });
    setIsDirty(true);
  };

  const handleAddExtraEntry = () => {
    const clean = entryContent.trim();
    if (!clean) return;
    const nextEntry: ShelfNoteEntry = {
      id: `entry_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      chapterLabel: entryChapter.trim() || undefined,
      category: entryCategory,
      content: clean,
      createdAt: new Date().toISOString(),
    };
    setExtraNotes((prev) => [nextEntry, ...prev]);
    setEntryContent('');
    setEntryChapter('');
    setIsDirty(true);
  };

  const handleRemoveExtraEntry = (id: string) => {
    setExtraNotes((prev) => prev.filter((item) => item.id !== id));
    setIsDirty(true);
  };

  const handleOpenShare = (mode: 'status' | 'feed') => {
    if (!user) {
      toast({
        title: 'Sign in required',
        description: 'Sign in to post your shelf note.',
        variant: 'destructive',
      });
      return;
    }
    if (isOffline) {
      toast({
        title: 'You are offline',
        description: 'Reconnect to post to Status Updates or Feed.',
        variant: 'destructive',
      });
      return;
    }
    const draftNote = buildCurrentShelfNotePayload();
    if (!draftNote) return;
    setShareState({
      mode,
      note: draftNote,
      draft: buildShelfNoteShareDraft(draftNote),
      gradient: SHELF_STATUS_GRADIENTS[0].className,
      visibility: 'public',
    });
  };

  const handlePublishShare = async () => {
    if (!shareState || !user || !db) return;
    const content = shareState.draft.trim();
    if (!content) return;

    setIsPostingShare(true);
    try {
      if (shareState.mode === 'status') {
        const expiryTime = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
        await addDoc(collection(db, 'statusUpdates'), {
          authorId: user.id,
          authorInfo: {
            id: user.id,
            username: user.username,
            displayName: user.displayName || user.username,
            avatarUrl: user.avatarUrl || '',
          },
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          status: 'published',
          expiresAt: expiryTime,
          isHidden: false,
          visibility: shareState.visibility,
          note: content.slice(0, 800),
          backgroundStyle: shareState.gradient,
          mentions: [],
          stickers: [],
          collageLayout: 'single',
        });
        showIsland({ title: 'Posted to Status', type: 'success', image: user.avatarUrl });
        toast({ title: 'Shared to Status Updates', description: 'Live for 24 hours.' });
      } else {
        await addDoc(collection(db, 'feedPosts'), {
          author: {
            id: user.id,
            username: user.username,
            displayName: user.displayName || user.username,
            avatarUrl: user.avatarUrl || '',
          },
          content: content.slice(0, 2000),
          type: 'original',
          storyId: shareState.note.storyId,
          storyTitle: shareState.note.storyTitle,
          reactionsCount: 0,
          commentsCount: 0,
          repostCount: 0,
          isPinned: false,
          isHidden: false,
          timestamp: serverTimestamp(),
        });
        showIsland({ title: 'Posted to Feed', type: 'success', image: user.avatarUrl });
        toast({ title: 'Shared to Feed', description: 'Published to the community Feed.' });
      }
      setShareState(null);
    } catch {
      toast({
        title: 'Could not post',
        description: 'Please check your connection and try again.',
        variant: 'destructive',
      });
    } finally {
      setIsPostingShare(false);
    }
  };

  const filteredBooks = useMemo(() => {
    const q = bookSearch.trim().toLowerCase();
    return combinedLibraryStories.filter((story) => {
      const hasExisting = shelfNoteByStoryId.has(story.id);
      if (bookFilter === 'noted' && !hasExisting) return false;
      if (bookFilter === 'unreviewed' && hasExisting) return false;
      if (!q) return true;
      return (
        story.title.toLowerCase().includes(q) ||
        (story.author?.username || '').toLowerCase().includes(q)
      );
    });
  }, [combinedLibraryStories, shelfNoteByStoryId, bookSearch, bookFilter]);

  const existingNoteForSelected = selectedStory ? shelfNoteByStoryId.get(selectedStory.id) : undefined;
  const selectedStoryProgress = selectedStory ? progressMap[selectedStory.id] : undefined;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Compact Sticky Studio Header (Top Zone) */}
      <header className="sticky top-0 z-30 h-14 bg-background/90 backdrop-blur-xl border-b border-border/50 shrink-0">
        <div className="max-w-6xl mx-auto h-full px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Link href="/library?tab=shelf-notes">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-10 px-2.5 sm:px-3 rounded-xl gap-1.5 text-muted-foreground hover:text-foreground whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span className="text-sm font-medium">Shelf Notes</span>
              </Button>
            </Link>
            <span className="hidden sm:inline text-muted-foreground/40" aria-hidden="true">
              /
            </span>
            <h1 className="hidden sm:block text-sm font-semibold text-foreground truncate max-w-[260px]">
              {selectedStory ? selectedStory.title : 'Write a Shelf Note'}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isOffline && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400">
                <WifiOff className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Offline</span>
              </span>
            )}

            {selectedStory && (
              <>
                <span className="hidden md:inline text-xs text-muted-foreground whitespace-nowrap">
                  {isDirty
                    ? 'Unsaved changes'
                    : lastSavedAt
                    ? 'Saved'
                    : 'New draft'}
                </span>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-10 px-3 rounded-xl gap-1.5 whitespace-nowrap"
                    >
                      <Share2 className="h-4 w-4" />
                      <span className="hidden sm:inline">Share</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48 rounded-xl">
                    <DropdownMenuItem
                      onClick={() => handleOpenShare('status')}
                      className="gap-2.5 cursor-pointer py-2.5"
                    >
                      <Sparkles className="h-4 w-4 text-muted-foreground" />
                      <span>Post to Status</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => handleOpenShare('feed')}
                      className="gap-2.5 cursor-pointer py-2.5"
                    >
                      <Send className="h-4 w-4 text-muted-foreground" />
                      <span>Post to Feed</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <Button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving}
                  className="hidden sm:inline-flex h-10 px-4 rounded-xl gap-1.5 font-semibold whitespace-nowrap"
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  <span>{existingNoteForSelected ? 'Save Changes' : 'Save Note'}</span>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-28 sm:pb-12">
        {(authLoading || isHydratingStory) && !selectedStory && combinedLibraryStories.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center space-y-3">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Loading your library...</p>
          </div>
        ) : !selectedStory ? (
          /* Full-Page Book Selector Studio */
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="space-y-1.5">
              <h2 className="text-2xl sm:text-3xl font-headline font-bold tracking-tight text-foreground">
                Start a Shelf Note
              </h2>
              <p className="text-sm text-muted-foreground">
                Choose a book from your library to open a full-page review and personal journal space.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  value={bookSearch}
                  onChange={(e) => setBookSearch(e.target.value)}
                  placeholder="Search by title or author..."
                  className="pl-10 pr-9 h-11 rounded-xl bg-card border-border/60"
                />
                {bookSearch && (
                  <button
                    type="button"
                    onClick={() => setBookSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-muted/60 border border-border/50 self-start">
                {(
                  [
                    { id: 'all', label: 'All Books' },
                    { id: 'unreviewed', label: 'Not Reviewed' },
                    { id: 'noted', label: 'With Notes' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setBookFilter(f.id)}
                    className={cn(
                      'h-9 px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors',
                      bookFilter === f.id
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredBooks.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredBooks.map((story) => {
                  const note = shelfNoteByStoryId.get(story.id);
                  const prog = progressMap[story.id];
                  const chaptersCount = story.chapters?.length || 0;
                  const pct =
                    prog && prog.totalChapters > 0
                      ? Math.min(100, Math.round((prog.chapterOrder / prog.totalChapters) * 100))
                      : null;

                  return (
                    <button
                      key={story.id}
                      type="button"
                      onClick={() => applyStoryToStudio(story)}
                      className="group flex items-start gap-3.5 p-3.5 rounded-2xl bg-card/70 hover:bg-card border border-border/50 hover:border-primary/40 text-left transition-all min-h-[108px]"
                    >
                      <div
                        style={{
                          aspectRatio: aspectRatioCss,
                          borderRadius: `${Math.min(cfg.cardRadius, 12)}px`,
                        }}
                        className="w-16 overflow-hidden bg-muted shrink-0 border border-border/40"
                      >
                        <BookCoverImage
                          src={story.coverImageUrl}
                          alt={story.title}
                          iconClassName="h-5 w-5"
                          imgClassName="group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-headline font-bold text-sm sm:text-base leading-snug text-foreground line-clamp-2 group-hover:text-primary transition-colors">
                          {story.title}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {story.author?.username ? `@${story.author.username}` : 'Library story'}
                          {chaptersCount > 0 ? ` · ${chaptersCount} parts` : ''}
                          {pct !== null ? ` · ${pct}% read` : ''}
                        </p>
                        {note ? (
                          <div className="pt-1 flex items-center gap-1.5 text-xs text-foreground/85 font-medium">
                            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 shrink-0" />
                            <span className="tabular-nums">{formatShelfRatingNumber(note.rating)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="text-primary">Edit note</span>
                          </div>
                        ) : (
                          <p className="pt-1 text-xs font-medium text-primary">Write review</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="py-16 px-6 text-center rounded-2xl border border-dashed border-border/60 bg-card/40">
                <BookOpen className="h-8 w-8 text-muted-foreground/50 mx-auto mb-3" />
                <p className="text-base font-semibold text-foreground mb-1">
                  {combinedLibraryStories.length === 0
                    ? 'Your library is empty'
                    : 'No matching books found'}
                </p>
                <p className="text-sm text-muted-foreground mb-5 max-w-sm mx-auto">
                  {combinedLibraryStories.length === 0
                    ? 'Save any story to your library first to start writing reviews and personal notes.'
                    : 'Try clearing your search filter to see all library books.'}
                </p>
                {combinedLibraryStories.length === 0 ? (
                  <Link href="/">
                    <Button className="rounded-xl h-10 px-5">Explore Stories</Button>
                  </Link>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setBookSearch('');
                      setBookFilter('all');
                    }}
                    className="rounded-xl h-10 px-5"
                  >
                    Show All Books
                  </Button>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Full-Page Writing & Review Workspace */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* LEFT / MAIN WRITING COLUMN */}
            <div className="lg:col-span-7 space-y-6 min-w-0">
              {/* Book Header Strip */}
              <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-card/70 border border-border/50">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    style={{
                      aspectRatio: aspectRatioCss,
                      borderRadius: `${Math.min(cfg.cardRadius, 12)}px`,
                    }}
                    className="w-14 sm:w-16 overflow-hidden bg-muted shrink-0 border border-border/40"
                  >
                    <BookCoverImage
                      src={selectedStory.coverImageUrl}
                      alt={selectedStory.title}
                      iconClassName="h-5 w-5"
                    />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <h2 className="font-headline font-bold text-base sm:text-lg text-foreground leading-snug line-clamp-2">
                      {selectedStory.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-muted-foreground truncate">
                      {selectedStory.author?.username ? `@${selectedStory.author.username}` : 'Library story'}
                      {selectedStoryProgress
                        ? ` · Reading part ${selectedStoryProgress.chapterOrder}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleClearBookSelection}
                    className="h-10 px-3 rounded-xl text-xs font-medium whitespace-nowrap"
                  >
                    Change Book
                  </Button>
                </div>
              </div>

              {/* Long-Form Review Writing Space */}
              <section className="space-y-4">
                <Input
                  value={headline}
                  onChange={(e) => {
                    setHeadline(e.target.value);
                    setIsDirty(true);
                  }}
                  maxLength={140}
                  placeholder="Give your review a headline (optional)..."
                  className="h-auto px-0 py-2 text-xl sm:text-2xl font-headline font-bold bg-transparent border-0 border-b border-border/60 rounded-none focus-visible:ring-0 focus-visible:border-primary placeholder:text-muted-foreground/45"
                />

                {/* Writing Prompts & Type Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-1">
                    {REVIEW_PROMPT_SNIPPETS.map((snippet) => (
                      <button
                        key={snippet.label}
                        type="button"
                        onClick={() => handleAppendPrompt(snippet.text)}
                        className="h-8 px-2.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground bg-muted/50 hover:bg-muted border border-border/40 whitespace-nowrap shrink-0 transition-colors"
                      >
                        + {snippet.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setWritingFont((prev) => (prev === 'serif' ? 'sans' : 'serif'))}
                    className="h-8 px-2.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground bg-muted/40 border border-border/40 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    title="Switch writing font"
                  >
                    <Type className="h-3.5 w-3.5" />
                    <span>{writingFont === 'serif' ? 'Serif' : 'Sans'}</span>
                  </button>
                </div>

                <div className="space-y-2">
                  <Textarea
                    value={noteText}
                    onChange={(e) => {
                      setNoteText(e.target.value);
                      setIsDirty(true);
                    }}
                    maxLength={10000}
                    placeholder="Write your full review, reactions, plot breakdown, or personal reflections here..."
                    className={cn(
                      'min-h-[280px] sm:min-h-[380px] rounded-2xl bg-card/70 border border-border/60 p-4 sm:p-6 text-base leading-relaxed focus-visible:ring-primary/25 resize-y',
                      writingFont === 'serif' ? 'font-serif' : 'font-body'
                    )}
                  />
                  <div className="flex items-center justify-between text-xs text-muted-foreground px-1 tabular-nums">
                    <span>{wordCount} {wordCount === 1 ? 'word' : 'words'}</span>
                    <span>{noteText.length} / 10,000</span>
                  </div>
                </div>
              </section>

              {/* Memorable Quote & Standout Scene */}
              <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border/50">
                <div className="space-y-1.5">
                  <Label htmlFor="favorite-line-input" className="text-sm font-medium text-foreground">
                    Favorite Line / Quote
                  </Label>
                  <Textarea
                    id="favorite-line-input"
                    value={favoriteLine}
                    onChange={(e) => {
                      setFavoriteLine(e.target.value);
                      setIsDirty(true);
                    }}
                    placeholder="A quote you want to remember..."
                    maxLength={400}
                    rows={3}
                    className="rounded-xl bg-card/60 border-border/60 resize-none text-sm italic font-serif"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="favorite-moment-input" className="text-sm font-medium text-foreground">
                    Standout Scene / Moment
                  </Label>
                  <Textarea
                    id="favorite-moment-input"
                    value={favoriteMoment}
                    onChange={(e) => {
                      setFavoriteMoment(e.target.value);
                      setIsDirty(true);
                    }}
                    placeholder="e.g. Chapter 18 when the truth came out..."
                    maxLength={300}
                    rows={3}
                    className="rounded-xl bg-card/60 border-border/60 resize-none text-sm"
                  />
                </div>
              </section>

              {/* Other Notes / Reading Journal Log */}
              <section className="space-y-4 pt-4 border-t border-border/50">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-base font-headline font-bold text-foreground">
                      Other Notes &amp; Chapter Log
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Jot down theories, character impressions, or quick chapter reactions alongside your review.
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                    {extraNotes.length} {extraNotes.length === 1 ? 'entry' : 'entries'}
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-card/60 border border-border/50 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-muted/60 border border-border/40">
                      {ENTRY_CATEGORIES.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setEntryCategory(cat.id)}
                          className={cn(
                            'h-8 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors',
                            entryCategory === cat.id
                              ? 'bg-background text-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>

                    <Input
                      value={entryChapter}
                      onChange={(e) => setEntryChapter(e.target.value)}
                      placeholder="Chapter / part (optional)"
                      maxLength={40}
                      className="h-9 w-full sm:w-44 rounded-xl text-xs bg-background/70"
                    />
                  </div>

                  <Textarea
                    value={entryContent}
                    onChange={(e) => setEntryContent(e.target.value)}
                    placeholder={`Add a ${entryCategory} note...`}
                    maxLength={1000}
                    rows={2}
                    className="rounded-xl bg-background/70 resize-none text-sm"
                  />

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={handleAddExtraEntry}
                      disabled={!entryContent.trim()}
                      className="h-9 px-4 rounded-xl gap-1.5 text-xs font-semibold"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add Entry</span>
                    </Button>
                  </div>
                </div>

                {extraNotes.length > 0 && (
                  <div className="divide-y divide-border/50 rounded-2xl border border-border/50 bg-card/50">
                    {extraNotes.map((entry) => {
                      const catLabel =
                        ENTRY_CATEGORIES.find((c) => c.id === entry.category)?.label || 'Note';
                      return (
                        <div key={entry.id} className="p-3.5 flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              <span className="font-semibold text-foreground">{catLabel}</span>
                              {entry.chapterLabel && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{entry.chapterLabel}</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {new Date(entry.createdAt).toLocaleDateString()}
                              </span>
                            </div>
                            <p className="text-sm text-foreground/90 whitespace-pre-line leading-relaxed">
                              {entry.content}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveExtraEntry(entry.id)}
                            aria-label="Remove note entry"
                            className="h-9 w-9 rounded-xl flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* RIGHT / REVIEW FEATURES STUDIO SIDEBAR */}
            <aside className="lg:col-span-5 space-y-5 lg:sticky lg:top-20">
              {/* Overall Rating + Reading Status */}
              <div className="p-5 rounded-2xl bg-card/70 border border-border/50 space-y-5">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">Overall Rating</span>
                    <span className="text-sm font-bold tabular-nums text-foreground">
                      {formatShelfRatingNumber(rating)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => {
                        const isFull = rating >= star;
                        const isHalf = !isFull && rating >= star - 0.5;
                        return (
                          <button
                            key={star}
                            type="button"
                            onClick={() => {
                              // Clicking current full star toggles half-star, or sets full star
                              const next = rating === star ? star - 0.5 : star;
                              setRating(Math.max(0.5, next));
                              setIsDirty(true);
                            }}
                            aria-label={`Rate ${star} stars`}
                            className="relative h-11 w-11 rounded-xl flex items-center justify-center hover:bg-muted/70 transition-colors"
                          >
                            <Star
                              className={cn(
                                'h-7 w-7 transition-transform active:scale-90',
                                isFull
                                  ? 'fill-amber-400 text-amber-400'
                                  : isHalf
                                  ? 'fill-amber-400/50 text-amber-400'
                                  : 'text-muted-foreground/30'
                              )}
                            />
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRating((r) => Math.max(0.5, Number((r - 0.5).toFixed(1))));
                          setIsDirty(true);
                        }}
                        aria-label="Decrease rating by half star"
                        className="h-9 w-9 rounded-lg border border-border/60 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/50"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRating((r) => Math.min(5, Number((r + 0.5).toFixed(1))));
                          setIsDirty(true);
                        }}
                        aria-label="Increase rating by half star"
                        className="h-9 w-9 rounded-lg border border-border/60 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Tap a star twice or use +/- for half-star precision.
                  </p>
                </div>

                {/* Reading Status */}
                <div className="space-y-2 pt-3 border-t border-border/40">
                  <span className="text-sm font-semibold text-foreground">Reading Status</span>
                  <div className="flex flex-wrap gap-1.5">
                    {READING_STATE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setReadingState(opt.id);
                          setIsDirty(true);
                        }}
                        className={cn(
                          'h-9 px-3 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap',
                          readingState === opt.id
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted/50'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dates */}
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div className="space-y-1">
                    <Label htmlFor="started-at-input" className="text-xs text-muted-foreground">
                      Started (optional)
                    </Label>
                    <Input
                      id="started-at-input"
                      type="date"
                      value={startedAt}
                      onChange={(e) => {
                        setStartedAt(e.target.value);
                        setIsDirty(true);
                      }}
                      className="h-10 rounded-xl text-xs bg-background/70"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="finished-at-input" className="text-xs text-muted-foreground">
                      Finished (optional)
                    </Label>
                    <Input
                      id="finished-at-input"
                      type="date"
                      value={finishedAt}
                      onChange={(e) => {
                        setFinishedAt(e.target.value);
                        setIsDirty(true);
                      }}
                      className="h-10 rounded-xl text-xs bg-background/70"
                    />
                  </div>
                </div>

                {/* Recommend & Spoiler Toggle */}
                <div className="space-y-3 pt-3 border-t border-border/40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">Would Recommend?</span>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'yes', label: 'Yes', icon: ThumbsUp },
                          { id: 'maybe', label: 'Mixed', icon: NotebookPen },
                          { id: 'no', label: 'Skip', icon: ThumbsDown },
                        ] as const
                      ).map((opt) => {
                        const active = recommend === opt.id;
                        const Icon = opt.icon;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setRecommend(active ? undefined : opt.id);
                              setIsDirty(true);
                            }}
                            className={cn(
                              'h-9 px-2.5 rounded-xl text-xs font-medium inline-flex items-center gap-1 border transition-colors whitespace-nowrap',
                              active
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'bg-background text-muted-foreground border-border/60 hover:text-foreground'
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="min-w-0">
                      <Label htmlFor="spoiler-switch" className="text-sm font-medium text-foreground flex items-center gap-1.5">
                        <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                        <span>Contains spoilers</span>
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Masks review summary in Shelf Notes until tapped.
                      </p>
                    </div>
                    <Switch
                      id="spoiler-switch"
                      checked={containsSpoilers}
                      onCheckedChange={(checked) => {
                        setContainsSpoilers(checked);
                        setIsDirty(true);
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Aspect Breakdown Ratings */}
              <div className="p-5 rounded-2xl bg-card/70 border border-border/50 space-y-3">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold text-foreground">Story Aspect Ratings</h3>
                  <span className="text-xs text-muted-foreground">Optional</span>
                </div>

                <div className="space-y-2.5">
                  {SUB_RATING_FIELDS.map((field) => {
                    const current = subRatings[field.key] || 0;
                    return (
                      <div key={field.key} className="flex items-center justify-between gap-2">
                        <span className="text-sm text-foreground/85">{field.label}</span>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => {
                                setSubRatings((prev) => ({
                                  ...prev,
                                  [field.key]: current === n ? undefined : n,
                                }));
                                setIsDirty(true);
                              }}
                              aria-label={`${field.label} ${n} of 5`}
                              className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-muted/60 transition-colors"
                            >
                              <Star
                                className={cn(
                                  'h-4 w-4',
                                  n <= current
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-muted-foreground/30'
                                )}
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Reading Vibes, Standouts & Critique */}
              <div className="p-5 rounded-2xl bg-card/70 border border-border/50 space-y-4">
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-semibold text-foreground">Reading Vibes</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{moods.length}/4</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SHELF_MOOD_OPTIONS.map((option) => {
                      const active = moods.includes(option);
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => handleToggleMood(option)}
                          className={cn(
                            'px-2.5 h-8 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap',
                            active
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-background text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted/50'
                          )}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 pt-3 border-t border-border/40">
                  <span className="text-sm font-semibold text-foreground">What Stood Out</span>
                  <div className="flex flex-wrap gap-1.5">
                    {SHELF_STANDOUT_OPTIONS.map((tag) => {
                      const active = lovedMost.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => handleToggleStandout(tag)}
                          className={cn(
                            'px-2.5 h-8 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap',
                            active
                              ? 'bg-foreground text-background border-foreground'
                              : 'bg-background text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted/50'
                          )}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5 pt-3 border-t border-border/40">
                  <Label htmlFor="critique-input" className="text-sm font-semibold text-foreground">
                    What Felt Slow or Could Improve (optional)
                  </Label>
                  <Textarea
                    id="critique-input"
                    value={critiqueNotes}
                    onChange={(e) => {
                      setCritiqueNotes(e.target.value);
                      setIsDirty(true);
                    }}
                    placeholder="Private constructive thoughts..."
                    maxLength={1000}
                    rows={3}
                    className="rounded-xl bg-background/70 resize-none text-sm"
                  />
                </div>
              </div>

              {existingNoteForSelected && (
                <div className="flex justify-end px-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsDeleteConfirmOpen(true)}
                    className="h-9 px-3 rounded-xl text-xs font-medium text-destructive hover:text-destructive hover:bg-destructive/10 gap-1.5"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Shelf Note</span>
                  </Button>
                </div>
              )}
            </aside>
          </div>
        )}
      </main>

      {/* Mobile Sticky Bottom Save CTA (Compact Thumb Zone <= 15% total sticky chrome) */}
      {selectedStory && (
        <div className="sm:hidden fixed bottom-0 left-0 right-0 z-30 bg-background/95 backdrop-blur-xl border-t border-border/60 px-4 py-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-3">
          <div className="min-w-0 text-xs text-muted-foreground tabular-nums">
            <span className="font-semibold text-foreground">{formatShelfRatingNumber(rating)}</span>
            <span aria-hidden="true"> · </span>
            <span>{wordCount} words</span>
          </div>
          <Button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="h-11 px-5 rounded-xl font-semibold gap-1.5 whitespace-nowrap"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            <span>{existingNoteForSelected ? 'Save Changes' : 'Save Note'}</span>
          </Button>
        </div>
      )}

      {/* Share to Status or Feed Modal */}
      <Dialog open={Boolean(shareState)} onOpenChange={(o) => !o && setShareState(null)}>
        <DialogContent className="rounded-2xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-headline">
              {shareState?.mode === 'status' ? 'Post to Status Updates' : 'Post to Feed'}
            </DialogTitle>
            <DialogDescription>
              {shareState?.mode === 'status'
                ? 'Share this shelf note as a 24-hour status update.'
                : 'Publish this shelf note directly to the community Feed.'}
            </DialogDescription>
          </DialogHeader>

          {shareState && (
            <div className="space-y-4 py-1">
              {shareState.mode === 'status' && (
                <div className="space-y-2">
                  <div
                    className={cn(
                      'rounded-2xl p-5 min-h-[120px] flex items-center justify-center text-center text-white text-sm font-medium whitespace-pre-line shadow-inner',
                      shareState.gradient
                    )}
                  >
                    {shareState.draft || 'Write your note...'}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {SHELF_STATUS_GRADIENTS.map((g) => (
                        <button
                          key={g.label}
                          type="button"
                          onClick={() => setShareState({ ...shareState, gradient: g.className })}
                          aria-label={g.label}
                          className={cn(
                            'h-7 w-7 rounded-full transition-transform',
                            g.className,
                            shareState.gradient === g.className &&
                              'ring-2 ring-primary ring-offset-2 ring-offset-background scale-105'
                          )}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setShareState({
                          ...shareState,
                          visibility:
                            shareState.visibility === 'public' ? 'close-friends' : 'public',
                        })
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground px-2.5 py-1.5 rounded-lg border border-border/60"
                    >
                      {shareState.visibility === 'public' ? (
                        <>
                          <Globe className="h-3.5 w-3.5" />
                          <span>Public</span>
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          <span>Close Friends</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              <Textarea
                value={shareState.draft}
                onChange={(e) => setShareState({ ...shareState, draft: e.target.value })}
                rows={5}
                maxLength={shareState.mode === 'status' ? 800 : 2000}
                className="rounded-xl resize-none text-sm"
              />
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setShareState(null)} className="rounded-xl">
              Cancel
            </Button>
            <Button
              onClick={handlePublishShare}
              disabled={!shareState?.draft.trim() || isPostingShare}
              className="rounded-xl gap-1.5"
            >
              {isPostingShare ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : shareState?.mode === 'status' ? (
                <Sparkles className="h-4 w-4" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>{shareState?.mode === 'status' ? 'Post Status' : 'Post to Feed'}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={isDeleteConfirmOpen} onOpenChange={setIsDeleteConfirmOpen}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete shelf note?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes your rating, review, and log entries for &ldquo;
              {selectedStory?.title}&rdquo;.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteNote}
              className="rounded-xl bg-destructive hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
