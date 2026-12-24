'use client';

import { useState, useRef, useEffect, useMemo, useCallback, ChangeEvent } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import BookCoverImage from '@/components/shared/BookCoverImage';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from '@/components/ui/dialog';
import {
  Book,
  Image as ImageIcon,
  Loader2,
  Music,
  Send,
  X,
  Play,
  RotateCcw,
  SlidersHorizontal,
  PenLine,
  Pin,
  Eye,
  Search,
  Quote,
  Trash2,
} from 'lucide-react';
import { db } from '@/lib/firebase';
import {
  collection,
  query,
  where,
  getDocs,
  limit,
  addDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { Story, Song } from '@/types';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import SongSearch from '@/components/status/SongSearch';
import SpotifyPlayer from '@/components/shared/SpotifyPlayer';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { notifyMentionedUsers } from '@/lib/notifyFollowers';
import {
  buildLyricsFromPlainText,
  findChorusStartSec,
  getLyricsBundleForTrack,
  type SyncedLyricLine,
  type SyncedLyricsBundle,
} from '@/lib/music-search';
import { cn } from '@/lib/utils';

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_CHARS = 500;

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function getActiveLyricIndex(lines: SyncedLyricLine[], songTime: number): number {
  if (!lines.length) return -1;
  if (songTime + 0.25 < lines[0].time) return -1;
  let active = 0;
  for (let i = 0; i < lines.length; i++) {
    if (songTime + 0.25 >= lines[i].time) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export default function CreatePostForm() {
  const { user } = useAuth();
  const { showIsland } = useDynamicIsland();
  const { toast } = useToast();

  const [content, setContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [attachedStory, setAttachedStory] = useState<Story | null>(null);
  const [attachedImage, setAttachedImage] = useState<File | null>(null);
  const [attachedImagePreview, setAttachedImagePreview] = useState<string | null>(null);
  const [attachedSong, setAttachedSong] = useState<Song | null>(null);
  const [songLyrics, setSongLyrics] = useState<SyncedLyricLine[]>([]);
  const [officialLyrics, setOfficialLyrics] = useState<SyncedLyricLine[]>([]);
  const [lyricsOffsetSec, setLyricsOffsetSec] = useState<number>(0);
  const [lyricsCalibrated, setLyricsCalibrated] = useState(false);
  const [isCustomLyrics, setIsCustomLyrics] = useState(false);
  const [composerAudioTime, setComposerAudioTime] = useState(0);
  const [isLoadingSongLyrics, setIsLoadingSongLyrics] = useState(false);
  const [youtubeVideoId, setYoutubeVideoId] = useState<string | null>(null);
  const [resolvedDurationSec, setResolvedDurationSec] = useState<number | undefined>(undefined);
  const [clipStartSec, setClipStartSec] = useState<number>(0);
  const [externalSeekRequest, setExternalSeekRequest] = useState<{
    time: number;
    seq: number;
  } | null>(null);

  const [isMusicStudioOpen, setIsMusicStudioOpen] = useState(false);
  const [studioTab, setStudioTab] = useState<'sync' | 'edit' | 'preview'>('sync');
  const [isPasteMode, setIsPasteMode] = useState(false);
  const [customLyricsInput, setCustomLyricsInput] = useState('');
  const [lyricSearchQuery, setLyricSearchQuery] = useState('');

  const [isStoryModalOpen, setIsStoryModalOpen] = useState(false);
  const [isMusicModalOpen, setIsMusicModalOpen] = useState(false);
  const [storySearchTerm, setStorySearchTerm] = useState('');
  const [storySearchResults, setStorySearchResults] = useState<Story[]>([]);
  const [isSearchingStories, setIsSearchingStories] = useState(false);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const lyricsPromiseRef = useRef<Promise<SyncedLyricsBundle> | null>(null);
  const seekSeqRef = useRef(0);
  const activeLyricRowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!attachedImage) {
      setAttachedImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(attachedImage);
    setAttachedImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [attachedImage]);

  const handleComposerOffsetChange = useCallback((next: number) => {
    setLyricsOffsetSec(next);
    setLyricsCalibrated(true);
  }, []);

  const handleFullAudioResolved = useCallback(
    (info: { youtubeVideoId?: string | null; durationSec?: number }) => {
      if (info.youtubeVideoId) {
        setYoutubeVideoId((prev) => prev || info.youtubeVideoId || null);
      }
      if (typeof info.durationSec === 'number' && info.durationSec > 0) {
        setResolvedDurationSec((prev) =>
          prev && prev > 30 ? prev : info.durationSec
        );
      }
    },
    []
  );

  const effectiveSongDuration = resolvedDurationSec ?? attachedSong?.durationSec;

  const previewSongMeta = useMemo(() => {
    if (!attachedSong) return null;
    return {
      id: attachedSong.id,
      title: attachedSong.title,
      artist: attachedSong.artist,
      cover: attachedSong.cover,
      previewUrl: attachedSong.previewUrl || null,
      youtubeVideoId,
      durationSec: effectiveSongDuration,
      ...(clipStartSec > 0 ? { clipStartSec } : {}),
      ...(songLyrics.length > 0
        ? {
            lyrics: songLyrics,
            lyricsVersion: 3,
            lyricsOffsetSec: youtubeVideoId ? 0 : lyricsOffsetSec,
            lyricsCalibrated,
          }
        : {}),
      isCustomLyrics,
    };
  }, [
    attachedSong,
    youtubeVideoId,
    effectiveSongDuration,
    clipStartSec,
    songLyrics,
    lyricsOffsetSec,
    lyricsCalibrated,
    isCustomLyrics,
  ]);

  const previewSongUrl = useMemo(() => {
    if (!attachedSong) return '';
    return (
      attachedSong.previewUrl ||
      (attachedSong.source === 'spotify'
        ? `https://open.spotify.com/track/${attachedSong.id}`
        : '')
    );
  }, [attachedSong]);

  const activeSyncPlaybackTime = Math.max(
    0,
    composerAudioTime + (youtubeVideoId ? 0 : lyricsOffsetSec)
  );
  const activeLyricIndex = useMemo(
    () => getActiveLyricIndex(songLyrics, activeSyncPlaybackTime),
    [songLyrics, activeSyncPlaybackTime]
  );

  useEffect(() => {
    if (!isMusicStudioOpen || studioTab !== 'sync') return;
    activeLyricRowRef.current?.scrollIntoView({
      block: 'nearest',
      behavior: 'smooth',
    });
  }, [activeLyricIndex, isMusicStudioOpen, studioTab]);

  if (!user) return null;

  const loadUserStories = async (filterTerm = '') => {
    if (!user || !db) return;
    setIsSearchingStories(true);
    try {
      const q = query(
        collection(db, 'stories'),
        where('author.id', '==', user.id),
        where('visibility', '==', 'Public'),
        limit(20)
      );
      const snap = await getDocs(q);
      const all = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Story));
      const clean = filterTerm.trim().toLowerCase();
      setStorySearchResults(
        clean ? all.filter((s) => s.title.toLowerCase().includes(clean)) : all
      );
    } catch {
      setStorySearchResults([]);
    } finally {
      setIsSearchingStories(false);
    }
  };

  const handleImageSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > MAX_IMAGE_SIZE_BYTES) {
        toast({ title: 'Image exceeds 5MB limit', variant: 'destructive' });
        return;
      }
      setAttachedImage(file);
    }
    e.target.value = '';
  };

  const resetSongState = () => {
    setAttachedSong(null);
    setSongLyrics([]);
    setOfficialLyrics([]);
    setLyricsOffsetSec(0);
    setLyricsCalibrated(false);
    setIsCustomLyrics(false);
    setComposerAudioTime(0);
    setYoutubeVideoId(null);
    setResolvedDurationSec(undefined);
    setClipStartSec(0);
    setExternalSeekRequest(null);
    setCustomLyricsInput('');
    setLyricSearchQuery('');
    setIsPasteMode(false);
    setStudioTab('sync');
    setIsMusicStudioOpen(false);
    lyricsPromiseRef.current = null;
  };

  const jumpToTimeframe = (timeSec: number) => {
    seekSeqRef.current += 1;
    setExternalSeekRequest({ time: Math.max(0, timeSec), seq: seekSeqRef.current });
  };

  const handleLyricRowTap = (lineTime: number) => {
    if (youtubeVideoId) {
      jumpToTimeframe(lineTime);
      return;
    }

    const previewEnd = lyricsOffsetSec + 30;
    if (lineTime >= lyricsOffsetSec - 0.5 && lineTime <= previewEnd) {
      jumpToTimeframe(Math.max(0, lineTime - lyricsOffsetSec));
    } else {
      const nextOffset = Number(Math.max(0, lineTime - composerAudioTime).toFixed(2));
      setLyricsOffsetSec(nextOffset);
      setLyricsCalibrated(true);
    }
  };

  const handlePinStartLine = (lineTime: number) => {
    const cleanTime = Number(Math.max(0, lineTime).toFixed(2));
    setClipStartSec(cleanTime);
    setLyricsCalibrated(true);
    if (youtubeVideoId) {
      jumpToTimeframe(cleanTime);
    } else {
      setLyricsOffsetSec(cleanTime);
      jumpToTimeframe(0);
    }
  };

  const handleUpdateLyricLineText = (index: number, nextText: string) => {
    setIsCustomLyrics(true);
    setSongLyrics((prev) =>
      prev.map((line, i) => (i === index ? { ...line, text: nextText } : line))
    );
  };

  const handleDeleteLyricLine = (index: number) => {
    setIsCustomLyrics(true);
    setSongLyrics((prev) => prev.filter((_, i) => i !== index));
  };

  const handleQuoteLyricLine = (lineText: string) => {
    const clean = lineText.trim();
    if (!clean) return;
    const quoted = `“${clean}”`;
    setContent((prev) => {
      const base = prev.trim();
      if (!base) return quoted;
      if (base.includes(clean)) return prev;
      const next = `${base}\n${quoted}`;
      return next.length <= MAX_CHARS ? next : prev;
    });
    toast({ title: 'Lyric added to caption' });
  };

  const handleRestoreOfficialLyrics = () => {
    if (officialLyrics.length === 0) return;
    setSongLyrics(officialLyrics);
    setIsCustomLyrics(false);
    setIsPasteMode(false);
    setCustomLyricsInput(officialLyrics.map((l) => l.text).join('\n'));
  };

  const handleSongPicked = async (song: Song | null) => {
    setIsMusicModalOpen(false);
    if (!song) return;

    setAttachedSong(song);
    setSongLyrics([]);
    setOfficialLyrics([]);
    setLyricsOffsetSec(0);
    setLyricsCalibrated(false);
    setIsCustomLyrics(false);
    setComposerAudioTime(0);
    setYoutubeVideoId(song.youtubeVideoId ?? null);
    setResolvedDurationSec(song.durationSec);
    setClipStartSec(0);
    setExternalSeekRequest(null);
    setCustomLyricsInput('');
    setLyricSearchQuery('');
    setIsPasteMode(false);
    setStudioTab('sync');
    setIsLoadingSongLyrics(true);
    setIsMusicStudioOpen(true);

    try {
      const bundle = await getLyricsBundleForTrack(
        song.title || '',
        song.artist || '',
        song.durationSec
      );
      setOfficialLyrics(bundle.lyrics);
      setSongLyrics(bundle.lyrics);
      if (bundle.lyrics.length > 0) {
        setCustomLyricsInput(bundle.lyrics.map((l) => l.text).join('\n'));
      }
      if (bundle.youtubeVideoId) {
        setYoutubeVideoId(bundle.youtubeVideoId);
        setLyricsOffsetSec(0);
      } else {
        setLyricsOffsetSec(bundle.suggestedOffsetSec);
      }
      if (typeof bundle.durationSec === 'number' && bundle.durationSec > 0) {
        setResolvedDurationSec(bundle.durationSec);
      }
      lyricsPromiseRef.current = Promise.resolve(bundle);
    } catch {
      setOfficialLyrics([]);
      setSongLyrics([]);
      setLyricsOffsetSec(0);
    } finally {
      setIsLoadingSongLyrics(false);
    }
  };

  const handleSubmit = async () => {
    if (
      !db ||
      (!content.trim() && !attachedStory && !attachedImage && !attachedSong) ||
      content.length > MAX_CHARS
    ) {
      return;
    }
    setIsSubmitting(true);
    let imageUrl = '';

    if (attachedImage) {
      try {
        imageUrl = await uploadToCloudinary(attachedImage, 'image');
      } catch (err: any) {
        toast({
          title: 'Image upload failed',
          description: err?.message || 'Could not upload image.',
          variant: 'destructive',
        });
        setIsSubmitting(false);
        return;
      }
    }

    const cleanContent = content.trim();
    const postData: any = {
      author: {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        avatarUrl: user.avatarUrl || '',
      },
      content: cleanContent,
      type: 'original',
      reactionsCount: 0,
      commentsCount: 0,
      repostCount: 0,
      isPinned: false,
      isHidden: false,
      timestamp: serverTimestamp(),
    };

    if (attachedStory) {
      postData.storyId = attachedStory.id;
      postData.storyTitle = attachedStory.title;
      if (attachedStory.coverImageUrl) postData.storyCoverUrl = attachedStory.coverImageUrl;
    }
    if (imageUrl) postData.imageUrl = imageUrl;
    if (attachedSong) {
      let finalLyrics = songLyrics
        .map((line) => ({ time: line.time, text: line.text.trim() }))
        .filter((line) => Boolean(line.text));
      let finalOffset = lyricsOffsetSec;
      let finalYoutubeId = youtubeVideoId;
      let finalDuration = effectiveSongDuration;

      if ((finalLyrics.length === 0 || !finalYoutubeId) && lyricsPromiseRef.current) {
        try {
          const awaited = await Promise.race([
            lyricsPromiseRef.current,
            new Promise<SyncedLyricsBundle>((resolve) =>
              setTimeout(() => resolve({ lyrics: [], suggestedOffsetSec: 0, isSynced: false }), 3500)
            ),
          ]);
          if (finalLyrics.length === 0 && awaited.lyrics.length > 0) {
            finalLyrics = awaited.lyrics;
            finalOffset = awaited.youtubeVideoId ? 0 : awaited.suggestedOffsetSec;
          }
          if (!finalYoutubeId && awaited.youtubeVideoId) {
            finalYoutubeId = awaited.youtubeVideoId;
          }
          if (!finalDuration && awaited.durationSec) {
            finalDuration = awaited.durationSec;
          }
        } catch {
          // Proceed cleanly; feed player enriches missing metadata automatically
        }
      }

      postData.songUrl =
        attachedSong.previewUrl ||
        (attachedSong.source === 'spotify' ? `https://open.spotify.com/track/${attachedSong.id}` : '');
      postData.songMeta = {
        id: String(attachedSong.id || ''),
        title: String(attachedSong.title || 'Untitled Track'),
        artist: String(attachedSong.artist || 'Unknown Artist'),
        cover: attachedSong.cover || null,
        previewUrl: attachedSong.previewUrl || null,
        ...(finalYoutubeId ? { youtubeVideoId: finalYoutubeId } : {}),
        ...(typeof finalDuration === 'number' && finalDuration > 0
          ? { durationSec: finalDuration }
          : {}),
        ...(clipStartSec > 0 ? { clipStartSec } : {}),
        ...(finalLyrics.length > 0
          ? {
              lyrics: finalLyrics,
              lyricsVersion: 3,
              lyricsOffsetSec: finalYoutubeId ? 0 : Number(Math.max(0, finalOffset).toFixed(2)),
              ...(lyricsCalibrated ? { lyricsCalibrated: true } : {}),
            }
          : {}),
        ...(isCustomLyrics ? { isCustomLyrics: true } : {}),
      };
    }

    try {
      const createdRef = await addDoc(collection(db, 'feedPosts'), postData);
      if (cleanContent.includes('@')) {
        notifyMentionedUsers({
          text: cleanContent,
          actor: {
            id: user.id,
            username: user.username,
            displayName: user.displayName,
            avatarUrl: user.avatarUrl,
          },
          link: `/threads?postId=${createdRef.id}`,
          contextLabel: 'in a community thread',
        }).catch(() => {});
      }

      setContent('');
      setAttachedStory(null);
      setAttachedImage(null);
      resetSongState();
      showIsland({
        title: 'Thread published',
        description: 'Your update is now live.',
        type: 'success',
        image: user.avatarUrl,
      });
    } catch {
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({
          path: 'feedPosts',
          operation: 'create',
          requestResourceData: postData,
        } satisfies SecurityRuleContext)
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasAttachment = Boolean(attachedStory || attachedImagePreview || attachedSong);
  const charsRemaining = MAX_CHARS - content.length;
  const chorusStart = findChorusStartSec(songLyrics);
  const firstLyricStart = songLyrics.length > 0 ? songLyrics[0].time : null;
  const filteredLyricsEntries = useMemo(() => {
    const q = lyricSearchQuery.trim().toLowerCase();
    return songLyrics
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => !q || line.text.toLowerCase().includes(q));
  }, [songLyrics, lyricSearchQuery]);

  return (
    <>
      <div
        className="w-full min-w-0 rounded-2xl sm:rounded-3xl border border-border/50 bg-card/75 shadow-xl overflow-hidden"
        style={{
          backdropFilter: 'blur(20px) saturate(150%)',
          WebkitBackdropFilter: 'blur(20px) saturate(150%)',
        }}
      >
        <div className="p-3.5 sm:p-5 space-y-4">
          <div className="flex gap-3 sm:gap-3.5 min-w-0">
            <Avatar className="h-10 w-10 border border-border/60 shrink-0">
              <AvatarImage src={user.avatarUrl} alt={user.displayName} />
              <AvatarFallback>{user.username.substring(0, 1).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <Textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                maxLength={MAX_CHARS + 20}
                placeholder="Share a thought, reading update, or @mention a creator..."
                className="rounded-none bg-transparent border-0 border-transparent focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 shadow-none resize-none p-0 min-h-[72px] text-sm sm:text-base placeholder:text-muted-foreground/70 w-full"
              />
            </div>
          </div>

          {hasAttachment && (
            <div className="pl-0 sm:pl-[54px] space-y-2.5">
              {attachedImagePreview && (
                <div className="relative w-full rounded-2xl overflow-hidden border border-border/50 bg-black/5 dark:bg-black/25 shadow-sm">
                  <img
                    src={attachedImagePreview}
                    alt="Attachment preview"
                    className="w-full h-auto max-h-[55vh] object-contain mx-auto block"
                  />
                  <Button
                    type="button"
                    variant="destructive"
                    size="icon"
                    aria-label="Remove attached image"
                    className="absolute top-2.5 right-2.5 h-8 w-8 rounded-full shadow-md"
                    onClick={() => setAttachedImage(null)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              )}

              {attachedStory && (
                <div className="p-2.5 border border-border/50 bg-muted/30 rounded-2xl flex items-center gap-3">
                  <div className="w-10 h-14 rounded-lg overflow-hidden shrink-0 bg-muted">
                    <BookCoverImage
                      src={attachedStory.coverImageUrl}
                      alt={attachedStory.title}
                      iconClassName="h-4 w-4"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm truncate">{attachedStory.title}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      by @{attachedStory.author.username}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-full shrink-0"
                    onClick={() => setAttachedStory(null)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              )}

              {attachedSong && !isMusicStudioOpen && (
                <div className="space-y-2">
                  <SpotifyPlayer
                    trackUrl={previewSongUrl}
                    songMeta={previewSongMeta}
                    readOnly
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {isLoadingSongLyrics
                        ? 'Matching full song & lyrics...'
                        : songLyrics.length > 0
                          ? `${youtubeVideoId ? 'Full Song' : 'Preview'} · Starts at ${formatClock(clipStartSec)} · ${songLyrics.length} lines`
                          : 'Tap preview to add or edit lyrics'}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="min-h-[36px] rounded-xl text-xs gap-1.5 whitespace-nowrap shrink-0"
                        onClick={() => setIsMusicStudioOpen(true)}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />
                        <span>Preview &amp; Edit Lyrics</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label="Remove attached song"
                        className="min-h-[36px] rounded-xl text-xs gap-1 text-muted-foreground hover:text-destructive whitespace-nowrap shrink-0"
                        onClick={resetSongState}
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-3 sm:px-4 py-2.5 border-t border-border/40 bg-muted/20 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-0.5 sm:gap-1">
            <input
              type="file"
              ref={imageInputRef}
              onChange={handleImageSelect}
              accept="image/*"
              className="hidden"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Attach image"
              className="h-10 w-10 sm:h-11 sm:w-11 rounded-full text-muted-foreground hover:text-primary"
              onClick={() => imageInputRef.current?.click()}
            >
              <ImageIcon className="h-5 w-5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Attach story"
              className="h-10 w-10 sm:h-11 sm:w-11 rounded-full text-muted-foreground hover:text-primary"
              onClick={() => {
                setIsStoryModalOpen(true);
                loadUserStories('');
              }}
            >
              <Book className="h-5 w-5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Attach song"
              className="h-10 w-10 sm:h-11 sm:w-11 rounded-full text-muted-foreground hover:text-primary"
              onClick={() => setIsMusicModalOpen(true)}
            >
              <Music className="h-5 w-5" />
            </Button>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 ml-auto">
            {content.length > 0 && (
              <span
                className={cn(
                  'text-xs font-medium tabular-nums',
                  charsRemaining < 0
                    ? 'text-destructive'
                    : charsRemaining < 50
                      ? 'text-amber-500'
                      : 'text-muted-foreground'
                )}
              >
                {charsRemaining}
              </span>
            )}
            <Button
              type="button"
              onClick={handleSubmit}
              disabled={
                isSubmitting ||
                charsRemaining < 0 ||
                (!content.trim() && !hasAttachment)
              }
              className="min-h-[40px] sm:min-h-[44px] rounded-xl px-4 sm:px-5 font-semibold text-xs gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 shadow-md"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Post Thread
            </Button>
          </div>
        </div>
      </div>

      {/* Story Picker Dialog */}
      <Dialog open={isStoryModalOpen} onOpenChange={setIsStoryModalOpen}>
        <DialogContent className="rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-headline">Attach a Story</DialogTitle>
            <DialogDescription>
              Select one of your public stories to feature in this thread.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input
              placeholder="Filter your stories..."
              value={storySearchTerm}
              onChange={(e) => setStorySearchTerm(e.target.value)}
              className="h-11 rounded-xl"
            />
            <Button
              type="button"
              onClick={() => loadUserStories(storySearchTerm)}
              disabled={isSearchingStories}
              className="min-h-[44px] rounded-xl px-4"
            >
              {isSearchingStories ? <Loader2 className="animate-spin h-4 w-4" /> : 'Search'}
            </Button>
          </div>
          <ScrollArea className="h-60 mt-2">
            {isSearchingStories ? (
              <div className="flex justify-center py-10">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : storySearchResults.length > 0 ? (
              <div className="space-y-1.5">
                {storySearchResults.map((story) => (
                  <DialogClose asChild key={story.id}>
                    <div
                      className="p-2.5 rounded-2xl border border-border/40 flex items-center justify-between hover:bg-muted/60 cursor-pointer"
                      onClick={() => setAttachedStory(story)}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-[52px] rounded-md overflow-hidden shrink-0 bg-muted">
                          <BookCoverImage
                            src={story.coverImageUrl}
                            alt={story.title}
                            iconClassName="h-3.5 w-3.5"
                          />
                        </div>
                        <span className="font-medium text-sm truncate">{story.title}</span>
                      </div>
                      <Button size="sm" variant="outline" className="rounded-xl shrink-0">
                        Attach
                      </Button>
                    </div>
                  </DialogClose>
                ))}
              </div>
            ) : (
              <p className="text-center text-xs text-muted-foreground py-12">
                No public stories found. Publish a story first to share it here.
              </p>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* Music Picker Dialog */}
      <Dialog open={isMusicModalOpen} onOpenChange={setIsMusicModalOpen}>
        <DialogContent className="rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-headline">Choose a Song</DialogTitle>
            <DialogDescription>
              Search for any track to open the synced preview studio.
            </DialogDescription>
          </DialogHeader>
          <SongSearch onSongSelect={handleSongPicked} />
        </DialogContent>
      </Dialog>

      {/* Pop-Up Music Preview & Lyrics Sync Studio */}
      <Dialog open={isMusicStudioOpen && Boolean(attachedSong)} onOpenChange={setIsMusicStudioOpen}>
        <DialogContent className="max-w-xl w-[calc(100vw-1rem)] sm:w-full max-h-[92dvh] p-0 overflow-hidden rounded-3xl flex flex-col gap-0">
          <DialogHeader className="px-4 sm:px-5 pt-4 pb-3 border-b border-border/40 shrink-0 pr-12">
            <div className="flex items-center justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <DialogTitle className="font-headline text-base sm:text-lg truncate">
                  {attachedSong?.title || 'Music Preview'}
                </DialogTitle>
                <DialogDescription className="text-xs truncate mt-0.5">
                  {attachedSong?.artist} ·{' '}
                  {isLoadingSongLyrics
                    ? 'Loading full track & lyrics...'
                    : youtubeVideoId
                      ? `Full song ready${effectiveSongDuration ? ` (${formatClock(effectiveSongDuration)})` : ''}`
                      : 'Audio preview ready'}
                </DialogDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-[38px] rounded-xl text-xs whitespace-nowrap shrink-0"
                onClick={() => {
                  setIsMusicStudioOpen(false);
                  setIsMusicModalOpen(true);
                }}
              >
                Change Song
              </Button>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-4">
            {attachedSong && (
              <SpotifyPlayer
                trackUrl={previewSongUrl}
                songMeta={previewSongMeta}
                readOnly={studioTab === 'preview'}
                externalSeekRequest={studioTab === 'preview' ? null : externalSeekRequest}
                onLyricsOffsetChange={studioTab === 'preview' ? undefined : handleComposerOffsetChange}
                onPlaybackTimeChange={setComposerAudioTime}
                onFullAudioResolved={handleFullAudioResolved}
              />
            )}

            <div className="space-y-1.5">
              <Textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                maxLength={MAX_CHARS + 20}
                placeholder="Write a caption about this part of the song..."
                className="min-h-[68px] rounded-2xl bg-muted/30 border-border/50 text-sm resize-none"
              />
              {content.length > 0 && (
                <div className="flex justify-end">
                  <span
                    className={cn(
                      'text-[11px] font-medium tabular-nums',
                      charsRemaining < 0 ? 'text-destructive' : 'text-muted-foreground'
                    )}
                  >
                    {charsRemaining}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-grid grid-cols-3 rounded-xl bg-muted/50 p-1 border border-border/40">
                  <button
                    type="button"
                    onClick={() => setStudioTab('sync')}
                    className={cn(
                      'min-h-[38px] px-2.5 sm:px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap',
                      studioTab === 'sync'
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Sync</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!customLyricsInput && songLyrics.length > 0) {
                        setCustomLyricsInput(songLyrics.map((l) => l.text).join('\n'));
                      }
                      setStudioTab('edit');
                    }}
                    className={cn(
                      'min-h-[38px] px-2.5 sm:px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap',
                      studioTab === 'edit'
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <PenLine className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioTab('preview')}
                    className={cn(
                      'min-h-[38px] px-2.5 sm:px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap',
                      studioTab === 'preview'
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Preview</span>
                  </button>
                </div>

                {clipStartSec > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setClipStartSec(0);
                      if (youtubeVideoId) {
                        jumpToTimeframe(0);
                      }
                    }}
                    className="min-h-[36px] px-2.5 rounded-xl text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/50 flex items-center gap-1.5 tabular-nums whitespace-nowrap"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>
                      {formatClock(clipStartSec)}–
                      {formatClock(
                        effectiveSongDuration && effectiveSongDuration > 30
                          ? Math.min(effectiveSongDuration, clipStartSec + 30)
                          : clipStartSec + 30
                      )}{' '}
                      · Reset
                    </span>
                  </button>
                )}
              </div>

              {studioTab === 'preview' ? (
                <div className="rounded-2xl border border-border/50 bg-muted/20 p-4 space-y-2 text-center">
                  <p className="text-sm font-semibold text-foreground">
                    Locked 30-second loop preview
                  </p>
                  <p className="text-xs text-muted-foreground leading-relaxed max-w-md mx-auto">
                    Once posted, listeners can only press play and pause. It plays a 30-second snippet from{' '}
                    <span className="font-mono tabular-nums text-foreground">
                      {formatClock(clipStartSec)}
                    </span>{' '}
                    to{' '}
                    <span className="font-mono tabular-nums text-foreground">
                      {formatClock(
                        effectiveSongDuration && effectiveSongDuration > 30
                          ? Math.min(effectiveSongDuration, clipStartSec + 30)
                          : clipStartSec + 30
                      )}
                    </span>{' '}
                    with synced lyrics, then loops automatically back to{' '}
                    <span className="font-mono tabular-nums text-foreground">
                      {formatClock(clipStartSec)}
                    </span>
                    .
                  </p>
                  {activeLyricIndex >= 0 && songLyrics[activeLyricIndex] && (
                    <div className="pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-[38px] rounded-xl text-xs gap-1.5"
                        onClick={() => handleQuoteLyricLine(songLyrics[activeLyricIndex].text)}
                      >
                        <Quote className="h-3.5 w-3.5" />
                        <span>Add active lyric to caption</span>
                      </Button>
                    </div>
                  )}
                </div>
              ) : studioTab === 'sync' ? (
                <div className="rounded-2xl border border-border/50 bg-muted/25 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Tap any line to audition it, then pin where your post starts.
                    </span>
                    <span className="font-mono tabular-nums text-[11px]">
                      {formatClock(activeSyncPlaybackTime)}
                      {effectiveSongDuration ? ` / ${formatClock(effectiveSongDuration)}` : ''}
                    </span>
                  </div>

                  {/* Quick Jump & Pin Now Toolbar */}
                  <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 px-2.5 rounded-lg text-xs font-mono"
                      onClick={() => {
                        if (youtubeVideoId) {
                          jumpToTimeframe(0);
                        } else {
                          setLyricsOffsetSec(0);
                          setLyricsCalibrated(true);
                        }
                      }}
                    >
                      0:00
                    </Button>
                    {firstLyricStart !== null && firstLyricStart > 2 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 px-2.5 rounded-lg text-xs"
                        onClick={() => handleLyricRowTap(firstLyricStart)}
                      >
                        First Line
                      </Button>
                    )}
                    {chorusStart !== null && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 px-2.5 rounded-lg text-xs"
                        onClick={() => handleLyricRowTap(chorusStart)}
                      >
                        Chorus
                      </Button>
                    )}
                    {youtubeVideoId ? (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 rounded-lg text-xs font-mono"
                          onClick={() => jumpToTimeframe(Math.max(0, composerAudioTime - 5))}
                        >
                          -5s
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 rounded-lg text-xs font-mono"
                          onClick={() => jumpToTimeframe(composerAudioTime + 5)}
                        >
                          +5s
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 rounded-lg text-xs font-mono"
                          onClick={() => {
                            setLyricsOffsetSec((p) => Number(Math.max(0, p - 1).toFixed(2)));
                            setLyricsCalibrated(true);
                          }}
                        >
                          -1s
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 rounded-lg text-xs font-mono"
                          onClick={() => {
                            setLyricsOffsetSec((p) => Number((p + 1).toFixed(2)));
                            setLyricsCalibrated(true);
                          }}
                        >
                          +1s
                        </Button>
                      </>
                    )}
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="h-8 px-2.5 rounded-lg text-xs gap-1 ml-auto whitespace-nowrap"
                      onClick={() => handlePinStartLine(activeSyncPlaybackTime)}
                    >
                      <Pin className="h-3 w-3" />
                      <span>Pin {formatClock(activeSyncPlaybackTime)}</span>
                    </Button>
                  </div>

                  {songLyrics.length >= 8 && (
                    <div className="relative">
                      <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        value={lyricSearchQuery}
                        onChange={(e) => setLyricSearchQuery(e.target.value)}
                        placeholder="Find a lyric line..."
                        className="h-9 pl-8 rounded-xl bg-background/60 text-xs"
                      />
                    </div>
                  )}

                  {isLoadingSongLyrics && songLyrics.length === 0 ? (
                    <div className="space-y-2 py-2 animate-pulse">
                      <div className="h-9 rounded-xl bg-muted/60" />
                      <div className="h-9 rounded-xl bg-muted/50" />
                      <div className="h-9 rounded-xl bg-muted/40" />
                    </div>
                  ) : songLyrics.length > 0 ? (
                    <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
                      {filteredLyricsEntries.length === 0 ? (
                        <p className="text-xs text-muted-foreground text-center py-6">
                          No lines match &ldquo;{lyricSearchQuery}&rdquo;.
                        </p>
                      ) : (
                        filteredLyricsEntries.map(({ line, index: i }) => {
                          const isActive = i === activeLyricIndex;
                          const isPinnedStart =
                            clipStartSec > 0 && Math.abs(clipStartSec - line.time) < 0.15;
                          return (
                            <div
                              key={`${i}-${line.time}`}
                              ref={isActive ? activeLyricRowRef : null}
                              className={cn(
                                'flex items-center gap-1.5 rounded-xl px-2 py-1 transition-colors',
                                isActive
                                  ? 'bg-primary/15 text-foreground'
                                  : 'hover:bg-muted/60 text-muted-foreground hover:text-foreground'
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => handleLyricRowTap(line.time)}
                                className="flex-1 min-w-0 min-h-[38px] text-left flex items-center gap-2.5 px-1"
                              >
                                <span className="font-mono text-[11px] opacity-75 shrink-0 tabular-nums w-10">
                                  {formatClock(line.time)}
                                </span>
                                <span
                                  className={cn(
                                    'text-xs sm:text-sm leading-snug break-words',
                                    isActive ? 'font-bold text-foreground' : 'font-medium'
                                  )}
                                >
                                  {line.text}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuoteLyricLine(line.text);
                                }}
                                title="Quote this line in your caption"
                                aria-label="Quote lyric in caption"
                                className="h-9 w-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background/70 shrink-0 transition-colors"
                              >
                                <Quote className="h-3.5 w-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePinStartLine(line.time);
                                }}
                                title="Start playback here when posted"
                                className={cn(
                                  'min-h-[36px] px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors',
                                  isPinnedStart
                                    ? 'bg-primary text-primary-foreground'
                                    : 'bg-background/60 hover:bg-background text-muted-foreground hover:text-foreground border border-border/40'
                                )}
                              >
                                <Pin className="h-3 w-3" />
                                <span>{isPinnedStart ? 'Start' : 'Pin'}</span>
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  ) : (
                    <div className="py-5 text-center space-y-2">
                      <p className="text-xs text-muted-foreground">
                        Synced lyrics weren&apos;t found for this track yet.
                      </p>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="min-h-[38px] rounded-xl text-xs"
                        onClick={() => {
                          setIsPasteMode(true);
                          setStudioTab('edit');
                        }}
                      >
                        Write or Paste Lyrics
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border border-border/50 bg-muted/25 p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {isPasteMode || songLyrics.length === 0
                        ? 'Paste or type lyrics line by line.'
                        : 'Edit or remove lines while keeping exact song timestamps.'}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {songLyrics.length > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2.5 rounded-lg text-xs"
                          onClick={() => {
                            if (!isPasteMode) {
                              setCustomLyricsInput(songLyrics.map((l) => l.text).join('\n'));
                            }
                            setIsPasteMode((p) => !p);
                          }}
                        >
                          {isPasteMode ? 'Edit Timed Lines' : 'Paste Full Text'}
                        </Button>
                      )}
                      {officialLyrics.length > 0 && isCustomLyrics && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2.5 rounded-lg text-xs gap-1 text-primary"
                          onClick={handleRestoreOfficialLyrics}
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restore Official</span>
                        </Button>
                      )}
                    </div>
                  </div>

                  {!isPasteMode && songLyrics.length > 0 ? (
                    <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                      {songLyrics.map((line, i) => (
                        <div key={`${i}-${line.time}`} className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleLyricRowTap(line.time)}
                            title="Play from this timestamp"
                            className="min-h-[38px] px-2 rounded-lg bg-background/60 hover:bg-background border border-border/40 font-mono text-[11px] tabular-nums text-muted-foreground hover:text-foreground flex items-center gap-1 shrink-0"
                          >
                            <Play className="h-2.5 w-2.5 fill-current" />
                            <span>{formatClock(line.time)}</span>
                          </button>
                          <Input
                            value={line.text}
                            onChange={(e) => handleUpdateLyricLineText(i, e.target.value)}
                            className="h-9 rounded-xl bg-background/70 text-xs sm:text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => handleDeleteLyricLine(i)}
                            title="Remove this line"
                            aria-label="Remove lyric line"
                            className="h-9 w-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-background/70 shrink-0 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <Textarea
                      value={customLyricsInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomLyricsInput(val);
                        setIsCustomLyrics(true);
                        if (!youtubeVideoId) {
                          setLyricsOffsetSec(0);
                        }
                        setSongLyrics(
                          buildLyricsFromPlainText(val, effectiveSongDuration || 210)
                        );
                      }}
                      placeholder={'Paste or type full lyrics (one line per row)...'}
                      className="min-h-[140px] rounded-xl bg-background/70 text-xs sm:text-sm"
                    />
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="px-4 sm:px-5 py-3 border-t border-border/40 bg-background/95 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-[42px] rounded-xl text-xs whitespace-nowrap"
                onClick={() => setIsMusicStudioOpen(false)}
              >
                Back to Draft
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-[42px] rounded-xl text-xs text-muted-foreground hover:text-destructive whitespace-nowrap"
                onClick={resetSongState}
              >
                Remove
              </Button>
            </div>

            <Button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting || charsRemaining < 0 || !attachedSong}
              className="min-h-[44px] px-6 rounded-xl font-semibold text-xs sm:text-sm gap-2 whitespace-nowrap shrink-0 shadow-md ml-auto"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>Post</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
