'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import type { User, StatusUpdate, Song, SongMeta, CustomNoteSticker } from '@/types';
import { auth, db } from '@/lib/firebase';
import {
  collection,
  query,
  where,
  onSnapshot,
  orderBy,
  limit,
  Timestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
} from 'firebase/firestore';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Plus,
  Music,
  MessageSquareText,
  Trash2,
  Send,
  Loader2,
  X,
  ImagePlus,
  Sparkles,
  Link2,
  Search,
} from 'lucide-react';
import Link from 'next/link';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import StatusViewer from './StatusViewer';
import SongSearch from './SongSearch';
import SpotifyPlayer from '@/components/shared/SpotifyPlayer';
import { useToast } from '@/hooks/use-toast';
import { uploadToCloudinary } from '@/lib/cloudinary';

export interface NoteStickerPreset {
  id: string;
  emoji?: string;
  imageUrl?: string;
  label: string;
  bgClass?: string;
}

export interface NoteGifPreset {
  id: string;
  imageUrl: string;
  label: string;
}

export const NOTE_GIF_PRESETS: NoteGifPreset[] = [
  { id: 'gif-cat-heart', imageUrl: 'https://media.giphy.com/media/MDJ9IbxxvDUQM/giphy.gif', label: 'Love Cat' },
  { id: 'gif-cat-chill', imageUrl: 'https://media.giphy.com/media/mlvseq9yvZhba/giphy.gif', label: 'Chill Cat' },
  { id: 'gif-cat-typing', imageUrl: 'https://media.giphy.com/media/JIX9t2j0ZTN9S/giphy.gif', label: 'Typing' },
  { id: 'gif-cat-wiggle', imageUrl: 'https://media.giphy.com/media/13CoXDiaCcCoyk/giphy.gif', label: 'Wiggle' },
  { id: 'gif-sweet-hug', imageUrl: 'https://media.giphy.com/media/3oriO0OEd9QIDdllqo/giphy.gif', label: 'Hug' },
  { id: 'gif-celebrate', imageUrl: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif', label: 'Celebrate' },
  { id: 'gif-approve', imageUrl: 'https://media.giphy.com/media/3o7abB06u9bNzA8lu8/giphy.gif', label: 'Approve' },
  { id: 'gif-mind-blown', imageUrl: 'https://media.giphy.com/media/26ufdipQqU2lhNA4g/giphy.gif', label: 'Mind Blown' },
  { id: 'gif-hyped', imageUrl: 'https://media.giphy.com/media/Is1O1TWV0LEJi/giphy.gif', label: 'Hyped' },
  { id: 'gif-sip-tea', imageUrl: 'https://media.giphy.com/media/l0HlvtIPzPdt2usKs/giphy.gif', label: 'Sip Tea' },
  { id: 'gif-aww', imageUrl: 'https://media.giphy.com/media/l4pTfx2qLszoacZRS/giphy.gif', label: 'Aww' },
  { id: 'gif-thinking', imageUrl: 'https://media.giphy.com/media/3oEjI6SIIHBdRxXI40/giphy.gif', label: 'Thinking' },
];

const MAX_NOTE_LENGTH = 80;

function getCustomStickersStorageKey(userId: string) {
  return `dv_custom_note_stickers_${userId}`;
}

function loadLocalStickers(userId?: string): CustomNoteSticker[] {
  if (!userId || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getCustomStickersStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((s) => s && typeof s.imageUrl === 'string') : [];
  } catch {
    return [];
  }
}

function saveLocalStickers(userId: string, stickers: CustomNoteSticker[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getCustomStickersStorageKey(userId), JSON.stringify(stickers));
  } catch {
    // ignore storage quota errors
  }
}

function isProfileNoteEntry(s: StatusUpdate): boolean {
  return Boolean(s.isProfileNote);
}

function getProfileNoteDocId(userId: string): string {
  return `profile_note_${userId}`;
}

function toNoteMillis(ts: any): number {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  const parsed = new Date(ts).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function pickActiveProfileNote(
  items: StatusUpdate[],
  userId?: string
): StatusUpdate | null {
  const nowMs = Date.now();
  const canonicalId = userId ? getProfileNoteDocId(userId) : '';
  const active = items
    .filter(
      (d) =>
        Boolean(d.isProfileNote) &&
        d.status === 'published' &&
        !d.isHidden &&
        toNoteMillis(d.expiresAt) > nowMs
    )
    .sort((a, b) => {
      const timeDiff =
        Math.max(toNoteMillis(b.updatedAt), toNoteMillis(b.expiresAt)) -
        Math.max(toNoteMillis(a.updatedAt), toNoteMillis(a.expiresAt));
      if (timeDiff !== 0) return timeDiff;
      if (canonicalId) {
        if (a.id === canonicalId && b.id !== canonicalId) return -1;
        if (b.id === canonicalId && a.id !== canonicalId) return 1;
      }
      return 0;
    });
  return active[0] || null;
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (
    value instanceof Timestamp ||
    value instanceof Date ||
    typeof (value as any).toMillis === 'function' ||
    typeof (value as any)._methodName === 'string'
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return value;
  }
  const result: Record<string, any> = {};
  for (const [k, v] of Object.entries(value as Record<string, any>)) {
    if (v !== undefined) {
      result[k] = stripUndefinedDeep(v);
    }
  }
  return result as T;
}

function normalizeNoteMediaUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    if (host.includes('giphy.com') && !host.startsWith('media')) {
      const pathParts = u.pathname.split('/').filter(Boolean);
      const lastSeg = pathParts[pathParts.length - 1] || '';
      const dashParts = lastSeg.split('-');
      const giphyId = dashParts[dashParts.length - 1];
      if (giphyId && /^[a-zA-Z0-9]+$/.test(giphyId)) {
        return `https://media.giphy.com/media/${giphyId}/giphy.gif`;
      }
    }
    return u.toString();
  } catch {
    return trimmed;
  }
}

function buildSongMetaFromSong(song: Song): SongMeta {
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    cover: song.cover || null,
    previewUrl: song.previewUrl || null,
    durationSec: typeof song.durationSec === 'number' && Number.isFinite(song.durationSec) ? song.durationSec : null,
    youtubeVideoId: song.youtubeVideoId || null,
    clipStartSec: 0,
    lyrics: Array.isArray(song.lyrics) ? song.lyrics.slice(0, 120) : [],
  };
}

function NoteCloudBubble({
  note,
  isOwn = false,
  compact = false,
  onClick,
}: {
  note: StatusUpdate | null;
  isOwn?: boolean;
  compact?: boolean;
  onClick?: () => void;
}) {
  if (!note && !isOwn) return null;

  const hasMusic = Boolean(note?.songMeta || note?.songUrl);
  const mediaStickerUrl = note?.noteGifUrl || note?.noteSticker?.imageUrl || '';
  const hasMediaBubble = Boolean(mediaStickerUrl);
  const hasLegacyEmojiSticker = Boolean(!hasMediaBubble && note?.noteSticker?.emoji);
  const noteText = note?.note?.trim() || '';

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      className={cn(
        'group/note relative flex flex-col items-center focus:outline-none z-20 transition-transform duration-200 hover:scale-105 active:scale-95 whitespace-normal',
        compact ? 'max-w-[96px] sm:max-w-[104px]' : 'max-w-[144px] sm:max-w-[164px]'
      )}
      aria-label={note ? 'View note' : 'Post a note'}
    >
      {!note ? (
        <div
          className={cn(
            'relative rounded-[18px] border backdrop-blur-xl text-center transition-all duration-200 whitespace-normal',
            'bg-white/90 dark:bg-zinc-800/95 text-muted-foreground dark:text-zinc-300 border-black/10 dark:border-white/15',
            'shadow-[0_6px_18px_-6px_rgba(0,0,0,0.28)] hover:text-foreground',
            compact ? 'px-2.5 py-1.5' : 'px-3 py-1.5'
          )}
        >
          <span className="flex items-center justify-center gap-1 text-[10px] font-medium whitespace-nowrap">
            <Plus className="h-2.5 w-2.5 text-primary shrink-0" />
            <span>Post a note...</span>
          </span>
        </div>
      ) : hasMediaBubble ? (
        <div className="relative flex flex-col items-center">
          <div
            className={cn(
              'relative overflow-hidden rounded-2xl border-2 border-white/85 dark:border-zinc-800 bg-zinc-900/90 shadow-[0_10px_24px_-6px_rgba(0,0,0,0.45)]',
              compact ? 'w-[54px] h-[54px] sm:w-[60px] sm:h-[60px]' : 'w-[68px] h-[68px] sm:w-[76px] sm:h-[76px]'
            )}
          >
            <img
              src={mediaStickerUrl}
              alt={note?.noteSticker?.label || 'Note GIF or sticker'}
              className="w-full h-full object-cover select-none pointer-events-none"
              draggable={false}
            />
          </div>
          {noteText && (
            <div className="-mt-2.5 relative z-10 max-w-full rounded-full bg-zinc-900/90 text-white border border-white/15 px-2 py-0.5 shadow-md whitespace-normal break-words [overflow-wrap:anywhere]">
              <p className="text-[9px] font-medium leading-tight line-clamp-2 text-center">
                {noteText}
              </p>
            </div>
          )}
        </div>
      ) : (
        <div
          className={cn(
            'relative rounded-[18px] border backdrop-blur-xl text-center transition-all duration-200 whitespace-normal',
            'bg-white/95 dark:bg-zinc-800/95 text-slate-900 dark:text-white border-black/10 dark:border-white/15',
            'shadow-[0_8px_20px_-6px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.4)] dark:shadow-[0_10px_24px_-6px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)]',
            compact ? 'min-w-[54px] max-w-[96px] px-2.5 py-1.5' : 'min-w-[68px] max-w-[152px] px-3 py-2'
          )}
        >
          <div className="flex flex-col items-center gap-0.5 min-w-0 w-full whitespace-normal">
            {hasLegacyEmojiSticker && note.noteSticker && (
              <div className="flex items-center justify-center gap-1 max-w-full">
                <span className="text-sm leading-none shrink-0">{note.noteSticker.emoji}</span>
                {note.noteSticker.label && (
                  <span className="text-[10px] font-bold tracking-tight truncate">
                    {note.noteSticker.label}
                  </span>
                )}
              </div>
            )}

            {hasMusic && (
              <div className="flex flex-col items-center w-full min-w-0">
                <div className="flex items-center justify-center gap-1 w-full min-w-0">
                  <span className="flex items-end gap-[1.5px] h-2.5 shrink-0" aria-hidden="true">
                    <span className="w-[2px] h-full rounded-full bg-primary animate-music-eq-1" />
                    <span className="w-[2px] h-full rounded-full bg-primary animate-music-eq-2" />
                    <span className="w-[2px] h-full rounded-full bg-primary animate-music-eq-3" />
                  </span>
                  <span className="text-[10px] font-semibold truncate text-foreground">
                    {note.songMeta?.title || 'Music'}
                  </span>
                </div>
                {note.songMeta?.artist && (
                  <span className="text-[9px] text-muted-foreground dark:text-zinc-300/80 truncate max-w-full leading-tight">
                    {note.songMeta.artist}
                  </span>
                )}
              </div>
            )}

            {noteText && (
              <p
                className={cn(
                  'w-full whitespace-normal break-words [overflow-wrap:anywhere] text-center font-medium leading-[1.2]',
                  hasMusic || hasLegacyEmojiSticker
                    ? 'text-[9px] text-muted-foreground dark:text-zinc-300 line-clamp-2 mt-0.5'
                    : 'text-[10px] sm:text-[11px] text-slate-900 dark:text-white line-clamp-3'
                )}
              >
                {noteText}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Messenger-style tiny thought dots kissing the upper tip of the avatar frame */}
      <div className="flex flex-col items-start self-start ml-3 -mt-0.5 pointer-events-none" aria-hidden="true">
        <span className="h-2 w-2 rounded-full bg-white/95 dark:bg-zinc-800/95 border border-black/10 dark:border-white/15 shadow-sm" />
        <span className="h-1 w-1 rounded-full bg-white/90 dark:bg-zinc-800/90 border border-black/10 dark:border-white/15 -mt-0.5 -ml-1" />
      </div>
    </button>
  );
}

export function NoteComposerDialog({
  open,
  onOpenChange,
  existingNote,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingNote?: StatusUpdate | null;
  onSaved?: (note: StatusUpdate | null) => void;
}) {
  const { user } = useAuth();
  const { showIsland } = useDynamicIsland();
  const { toast } = useToast();

  const [mode, setMode] = useState<'text' | 'music' | 'sticker'>('text');
  const [stickerSubTab, setStickerSubTab] = useState<'my-stickers' | 'gifs'>('my-stickers');
  const [text, setText] = useState('');
  const [selectedSong, setSelectedSong] = useState<SongMeta | null>(null);
  const [selectedMediaSticker, setSelectedMediaSticker] = useState<{
    id: string;
    imageUrl: string;
    label?: string;
    isGif?: boolean;
  } | null>(null);

  const [customStickers, setCustomStickers] = useState<CustomNoteSticker[]>([]);
  const [stickerSearch, setStickerSearch] = useState('');
  const [showUrlImport, setShowUrlImport] = useState(false);
  const [importUrlValue, setImportUrlValue] = useState('');
  const [isImportingSticker, setIsImportingSticker] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);

  // Merge user Firestore stickers + localStorage stickers smoothly
  useEffect(() => {
    if (!user?.id) {
      setCustomStickers([]);
      return;
    }
    const fromProfile = Array.isArray(user.customNoteStickers) ? user.customNoteStickers : [];
    const fromLocal = loadLocalStickers(user.id);
    const mergedMap = new Map<string, CustomNoteSticker>();
    [...fromProfile, ...fromLocal].forEach((s) => {
      if (s && s.imageUrl && !mergedMap.has(s.imageUrl)) {
        mergedMap.set(s.imageUrl, s);
      }
    });
    setCustomStickers(Array.from(mergedMap.values()));
  }, [user?.id, user?.customNoteStickers, open]);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) {
      return;
    }
    wasOpenRef.current = true;

    setText(existingNote?.note || '');
    setSelectedSong(existingNote?.songMeta || null);

    const existingUrl = existingNote?.noteGifUrl || existingNote?.noteSticker?.imageUrl || '';
    if (existingUrl) {
      setSelectedMediaSticker({
        id: existingNote?.noteSticker?.id || 'existing-media',
        imageUrl: existingUrl,
        label: existingNote?.noteSticker?.label || 'Sticker',
        isGif: existingNote?.noteKind === 'gif',
      });
    } else {
      setSelectedMediaSticker(null);
    }

    if (existingNote?.songMeta) setMode('music');
    else if (existingUrl) {
      setMode('sticker');
      setStickerSubTab(existingNote?.noteKind === 'gif' ? 'gifs' : 'my-stickers');
    } else {
      setMode('text');
    }
    setStickerSearch('');
    setShowUrlImport(false);
    setImportUrlValue('');
  }, [open, existingNote]);

  const persistCustomStickers = async (nextStickers: CustomNoteSticker[]) => {
    if (!user?.id) return;
    setCustomStickers(nextStickers);
    saveLocalStickers(user.id, nextStickers);
    if (db && !user.isAnonymous) {
      try {
        await updateDoc(doc(db, 'users', user.id), {
          customNoteStickers: nextStickers.slice(0, 60),
        });
      } catch (err) {
        console.warn('Could not sync custom note stickers to profile:', err);
      }
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id) return;

    if (!file.type.startsWith('image/')) {
      toast({
        title: 'Unsupported file',
        description: 'Please pick a GIF, PNG, WebP, or JPG sticker image.',
        variant: 'destructive',
      });
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast({
        title: 'File too large',
        description: 'Stickers and GIFs must be under 10 MB.',
        variant: 'destructive',
      });
      return;
    }

    setIsImportingSticker(true);
    try {
      const uploadedUrl = await uploadToCloudinary(file, 'image');
      const cleanName = file.name.replace(/\.[^/.]+$/, '').slice(0, 24) || 'My Sticker';
      const newSticker: CustomNoteSticker = {
        id: `stk-${Date.now()}`,
        imageUrl: uploadedUrl,
        label: cleanName,
        createdAt: new Date().toISOString(),
      };
      const next = [newSticker, ...customStickers.filter((s) => s.imageUrl !== uploadedUrl)];
      await persistCustomStickers(next);
      setSelectedMediaSticker({
        id: newSticker.id,
        imageUrl: newSticker.imageUrl,
        label: newSticker.label,
        isGif: file.type === 'image/gif',
      });
      toast({
        title: 'Sticker added to library',
        description: 'Your sticker is saved and ready to share.',
      });
    } catch (err: any) {
      toast({
        title: 'Import failed',
        description: err?.message || 'Could not upload sticker.',
        variant: 'destructive',
      });
    } finally {
      setIsImportingSticker(false);
    }
  };

  const handleImportUrl = async () => {
    const clean = importUrlValue.trim();
    if (!clean || !user?.id) return;
    const normalizedUrl = normalizeNoteMediaUrl(clean);
    let parsed: URL;
    try {
      parsed = new URL(normalizedUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Invalid URL');
      }
    } catch {
      toast({
        title: 'Invalid image link',
        description: 'Please paste a valid https:// GIF or sticker image URL.',
        variant: 'destructive',
      });
      return;
    }

    const finalUrl = parsed.toString();
    const newSticker: CustomNoteSticker = {
      id: `stk-${Date.now()}`,
      imageUrl: finalUrl,
      label: 'Saved Sticker',
      createdAt: new Date().toISOString(),
    };
    const next = [newSticker, ...customStickers.filter((s) => s.imageUrl !== newSticker.imageUrl)];
    await persistCustomStickers(next);
    setSelectedMediaSticker({
      id: newSticker.id,
      imageUrl: newSticker.imageUrl,
      label: newSticker.label,
      isGif: /\.gif(\?|$)/i.test(newSticker.imageUrl),
    });
    setImportUrlValue('');
    setShowUrlImport(false);
    toast({ title: 'Saved to My Stickers' });
  };

  const handleRemoveCustomSticker = async (stickerId: string, imageUrl: string) => {
    const next = customStickers.filter((s) => s.id !== stickerId && s.imageUrl !== imageUrl);
    if (selectedMediaSticker?.imageUrl === imageUrl) {
      setSelectedMediaSticker(null);
    }
    await persistCustomStickers(next);
  };

  const handleSongPick = (song: Song | null) => {
    if (!song) {
      setSelectedSong(null);
      return;
    }
    setSelectedSong(buildSongMetaFromSong(song));
  };

  const activeSong = mode === 'music' ? selectedSong : null;
  const activeMediaSticker = mode === 'sticker' ? selectedMediaSticker : null;
  const canSubmit = Boolean(text.trim() || activeSong || activeMediaSticker);

  const handleSave = async () => {
    if (!user || user.isAnonymous || !db) {
      toast({ title: 'Please sign in to post a note.', variant: 'destructive' });
      return;
    }
    if (!canSubmit) {
      toast({ title: 'Add a thought, song, GIF, or sticker first.', variant: 'destructive' });
      return;
    }

    setIsSaving(true);
    try {
      const expiresAt = Timestamp.fromDate(new Date(Date.now() + 24 * 60 * 60 * 1000));
      const noteKind: 'text' | 'music' | 'sticker' | 'gif' = activeSong
        ? 'music'
        : activeMediaSticker
          ? activeMediaSticker.isGif
            ? 'gif'
            : 'sticker'
          : 'text';

      const payload: Record<string, any> = stripUndefinedDeep({
        authorId: user.id,
        authorInfo: {
          id: user.id,
          username: user.username || 'user',
          displayName: user.displayName || user.username || 'User',
          avatarUrl: user.avatarUrl || '',
        },
        note: text.trim().slice(0, MAX_NOTE_LENGTH),
        isProfileNote: true,
        noteKind,
        noteGifUrl: activeMediaSticker?.imageUrl || null,
        noteSticker: activeMediaSticker
          ? {
              id: activeMediaSticker.id,
              imageUrl: activeMediaSticker.imageUrl,
              label: activeMediaSticker.label || 'Sticker',
            }
          : null,
        songMeta: activeSong || null,
        songUrl: activeSong?.previewUrl || null,
        status: 'published',
        visibility: 'public',
        isHidden: false,
        expiresAt,
        updatedAt: serverTimestamp(),
      });

      const canonicalId = getProfileNoteDocId(user.id);
      const isUpdatingExisting = Boolean(existingNote?.id);

      await setDoc(doc(db, 'statusUpdates', canonicalId), {
        ...payload,
        createdAt: existingNote?.createdAt || serverTimestamp(),
      });

      if (existingNote?.id && existingNote.id !== canonicalId) {
        await deleteDoc(doc(db, 'statusUpdates', existingNote.id)).catch(() => {});
      }

      onSaved?.({
        id: canonicalId,
        ...payload,
        createdAt: existingNote?.createdAt || Timestamp.now(),
        updatedAt: Timestamp.now(),
      } as StatusUpdate);

      showIsland({
        title: isUpdatingExisting ? 'Note updated' : 'Note posted',
        description: isUpdatingExisting
          ? 'Synced across Home and your Profile for 24 hours.'
          : 'Shared on your profile frame!',
        type: 'success',
        image: user.avatarUrl,
      });

      onOpenChange(false);
    } catch (err: any) {
      toast({
        title: 'Could not save note',
        description: err?.message || 'Please try again in a moment.',
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!existingNote?.id || !db) return;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(db, 'statusUpdates', existingNote.id));
      if (user?.id) {
        const canonicalId = getProfileNoteDocId(user.id);
        if (canonicalId !== existingNote.id) {
          await deleteDoc(doc(db, 'statusUpdates', canonicalId)).catch(() => {});
        }
      }
      onSaved?.(null);
      showIsland({ title: 'Note removed', type: 'info' });
      onOpenChange(false);
    } catch (err: any) {
      toast({
        title: 'Could not remove note',
        description: err?.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const filteredGifs = useMemo(() => {
    const q = stickerSearch.trim().toLowerCase();
    if (!q) return NOTE_GIF_PRESETS;
    return NOTE_GIF_PRESETS.filter((g) => g.label.toLowerCase().includes(q));
  }, [stickerSearch]);

  const filteredCustomStickers = useMemo(() => {
    const q = stickerSearch.trim().toLowerCase();
    if (!q) return customStickers;
    return customStickers.filter((s) => (s.label || 'sticker').toLowerCase().includes(q));
  }, [customStickers, stickerSearch]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-3xl p-0 overflow-hidden bg-card/95 backdrop-blur-2xl border-border/60">
        <DialogHeader className="px-5 pt-5 pb-3 border-b border-border/40 text-left">
          <DialogTitle className="font-headline text-lg">
            {existingNote ? 'Edit your note' : 'Share a new note'}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Shows on your profile photo for 24 hours.
          </DialogDescription>
        </DialogHeader>

        <div className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
          {/* Live Messenger-Style Preview */}
          <div className="flex flex-col items-center justify-end pt-5 pb-3 px-4 rounded-2xl bg-muted/30 border border-border/40 min-h-[146px]">
            <div className="-mb-3.5 relative z-20">
              <NoteCloudBubble
                isOwn
                note={
                  canSubmit
                    ? ({
                        id: 'preview',
                        authorId: user?.id || '',
                        authorInfo: { id: user?.id || '', username: user?.username || 'you' },
                        note: text.trim(),
                        noteKind: activeSong
                          ? 'music'
                          : activeMediaSticker
                            ? activeMediaSticker.isGif
                              ? 'gif'
                              : 'sticker'
                            : 'text',
                        noteGifUrl: activeMediaSticker?.imageUrl || null,
                        noteSticker: activeMediaSticker
                          ? {
                              id: activeMediaSticker.id,
                              imageUrl: activeMediaSticker.imageUrl,
                              label: activeMediaSticker.label,
                            }
                          : null,
                        songMeta: activeSong,
                        status: 'published',
                        visibility: 'public',
                        createdAt: null,
                        expiresAt: null,
                      } as StatusUpdate)
                    : null
                }
              />
            </div>
            <Avatar className="h-16 w-16 border-2 border-background shadow-md">
              <AvatarImage src={user?.avatarUrl} />
              <AvatarFallback className="font-bold">
                {(user?.displayName || user?.username || 'U').substring(0, 1).toUpperCase()}
              </AvatarFallback>
            </Avatar>
          </div>

          {/* Mode Tabs: Text, Music, GIF / Stickers */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-muted/50 border border-border/40">
            {[
              { id: 'text' as const, label: 'Text', icon: MessageSquareText },
              { id: 'music' as const, label: 'Music', icon: Music },
              { id: 'sticker' as const, label: 'GIF / Stickers', icon: Sparkles },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={cn(
                    'min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all px-2',
                    mode === tab.id
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Caption / Thought Input */}
          <div className="space-y-1.5">
            <Input
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX_NOTE_LENGTH))}
              placeholder={
                mode === 'music'
                  ? 'Add a short note about this song...'
                  : mode === 'sticker'
                    ? 'Add a caption on your GIF or sticker (optional)...'
                    : 'Share a quick thought...'
              }
              maxLength={MAX_NOTE_LENGTH}
              className="h-11 rounded-xl bg-muted/30 border-border/50 text-sm"
            />
            <div className="flex justify-between text-[11px] text-muted-foreground px-1">
              <span>Wraps cleanly inside your note bubble</span>
              <span className="tabular-nums">
                {text.length}/{MAX_NOTE_LENGTH}
              </span>
            </div>
          </div>

          {/* Music Picker */}
          {mode === 'music' && (
            <div className="space-y-3">
              {selectedSong ? (
                <div className="space-y-2 rounded-2xl border border-border/50 bg-muted/20 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{selectedSong.title}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {selectedSong.artist} · 30s preview clip
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setSelectedSong(null)}
                      className="h-8 w-8 rounded-full shrink-0"
                      aria-label="Remove song"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                  <SpotifyPlayer songMeta={selectedSong} readOnly />
                </div>
              ) : (
                <div className="rounded-2xl border border-border/50 bg-muted/10 p-2 max-h-60 overflow-y-auto">
                  <SongSearch onSongSelect={handleSongPick} />
                </div>
              )}
            </div>
          )}

          {/* GIFs & Importable Stickers Library */}
          {mode === 'sticker' && (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/gif,image/png,image/webp,image/jpeg"
                className="hidden"
                onChange={handleImportFile}
              />

              {/* Sub-tabs: My Stickers vs GIFs */}
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-xl bg-muted/50 p-0.5 border border-border/40">
                  <button
                    type="button"
                    onClick={() => setStickerSubTab('my-stickers')}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all',
                      stickerSubTab === 'my-stickers'
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    My Stickers ({customStickers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStickerSubTab('gifs')}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all',
                      stickerSubTab === 'gifs'
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    GIFs
                  </button>
                </div>

                {selectedMediaSticker && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedMediaSticker(null)}
                    className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                  >
                    Clear
                  </Button>
                )}
              </div>

              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={stickerSearch}
                  onChange={(e) => setStickerSearch(e.target.value)}
                  placeholder={
                    stickerSubTab === 'my-stickers' ? 'Filter your stickers...' : 'Filter reaction GIFs...'
                  }
                  className="h-9 pl-8 rounded-xl bg-muted/30 border-border/40 text-xs"
                />
              </div>

              {stickerSubTab === 'my-stickers' ? (
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isImportingSticker}
                      onClick={() => fileInputRef.current?.click()}
                      className="flex-1 h-9 rounded-xl text-xs font-semibold gap-1.5 border-dashed border-primary/40 hover:border-primary"
                    >
                      {isImportingSticker ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="h-3.5 w-3.5 text-primary" />
                      )}
                      <span>{isImportingSticker ? 'Importing...' : 'Import Sticker / GIF'}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowUrlImport((v) => !v)}
                      className="h-9 rounded-xl text-xs font-semibold gap-1.5"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>URL</span>
                    </Button>
                  </div>

                  {showUrlImport && (
                    <div className="flex items-center gap-1.5">
                      <Input
                        value={importUrlValue}
                        onChange={(e) => setImportUrlValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleImportUrl();
                          }
                        }}
                        placeholder="Paste GIF or sticker image URL (Giphy supported)..."
                        className="h-9 rounded-xl text-xs bg-muted/30"
                      />
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleImportUrl}
                        className="h-9 rounded-xl px-3 text-xs font-semibold shrink-0"
                      >
                        Add
                      </Button>
                    </div>
                  )}

                  {filteredCustomStickers.length > 0 ? (
                    <div className="grid grid-cols-4 gap-2 max-h-52 overflow-y-auto p-0.5">
                      {filteredCustomStickers.map((stk) => {
                        const isActive = selectedMediaSticker?.imageUrl === stk.imageUrl;
                        return (
                          <div key={stk.id} className="relative group/stk">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedMediaSticker(
                                  isActive
                                    ? null
                                    : {
                                        id: stk.id,
                                        imageUrl: stk.imageUrl,
                                        label: stk.label || 'Sticker',
                                        isGif: /\.gif(\?|$)/i.test(stk.imageUrl),
                                      }
                                )
                              }
                              className={cn(
                                'w-full aspect-square rounded-2xl overflow-hidden border bg-muted/30 transition-all active:scale-95',
                                isActive
                                  ? 'ring-2 ring-primary ring-offset-2 ring-offset-background border-primary'
                                  : 'border-border/50 hover:border-primary/50'
                              )}
                            >
                              <img
                                src={stk.imageUrl}
                                alt={stk.label || 'Custom sticker'}
                                className="w-full h-full object-cover"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveCustomSticker(stk.id, stk.imageUrl);
                              }}
                              aria-label="Remove sticker from library"
                              className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-zinc-900/90 text-white border border-white/20 flex items-center justify-center opacity-85 sm:opacity-0 sm:group-hover/stk:opacity-100 transition-opacity shadow"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-center py-7 px-4 rounded-2xl border border-dashed border-border/50 bg-muted/15">
                      <Sparkles className="h-6 w-6 text-primary/60 mx-auto mb-1.5" />
                      <p className="text-xs font-medium text-foreground">
                        {customStickers.length === 0
                          ? 'Your sticker library is empty'
                          : 'No matching stickers'}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Import any GIF, PNG, or photo to reuse it anytime in your notes.
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2 max-h-56 overflow-y-auto p-0.5">
                  {filteredGifs.map((gif) => {
                    const isActive = selectedMediaSticker?.imageUrl === gif.imageUrl;
                    return (
                      <button
                        key={gif.id}
                        type="button"
                        onClick={() =>
                          setSelectedMediaSticker(
                            isActive
                              ? null
                              : {
                                  id: gif.id,
                                  imageUrl: gif.imageUrl,
                                  label: gif.label,
                                  isGif: true,
                                }
                          )
                        }
                        className={cn(
                          'relative aspect-square rounded-2xl overflow-hidden border bg-muted/30 transition-all active:scale-95',
                          isActive
                            ? 'ring-2 ring-primary ring-offset-2 ring-offset-background border-primary'
                            : 'border-border/50 hover:border-primary/50'
                        )}
                      >
                        <img
                          src={gif.imageUrl}
                          alt={gif.label}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-1.5 py-1 text-[10px] font-semibold text-white truncate text-center">
                          {gif.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-between gap-2 pt-2">
            {existingNote ? (
              <Button
                type="button"
                variant="ghost"
                onClick={handleDelete}
                disabled={isSaving || isDeleting}
                className="min-h-[44px] rounded-xl text-destructive hover:bg-destructive/10 gap-1.5"
              >
                {isDeleting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
                <span>Delete</span>
              </Button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => onOpenChange(false)}
                disabled={isSaving || isDeleting}
                className="min-h-[44px] rounded-xl"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleSave}
                disabled={!canSubmit || isSaving || isDeleting}
                className="min-h-[44px] rounded-xl px-5 font-semibold gap-1.5"
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span>{existingNote ? 'Update' : 'Share Note'}</span>
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function NoteViewerDialog({
  note,
  open,
  onOpenChange,
  isOwn,
  onEdit,
}: {
  note: StatusUpdate | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isOwn: boolean;
  onEdit?: () => void;
}) {
  if (!note) return null;

  const mediaUrl = note.noteGifUrl || note.noteSticker?.imageUrl || '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-sm rounded-3xl p-5 bg-card/95 backdrop-blur-2xl border-border/60">
        <DialogHeader className="text-left space-y-2">
          <div className="flex items-center gap-3">
            <Avatar className="h-11 w-11 border border-border/60">
              <AvatarImage src={note.authorInfo?.avatarUrl} />
              <AvatarFallback>
                {(note.authorInfo?.username || 'U').substring(0, 1).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <DialogTitle className="text-base font-headline truncate">
                {note.authorInfo?.displayName || `@${note.authorInfo?.username}`}
              </DialogTitle>
              <DialogDescription className="text-xs truncate">
                @{note.authorInfo?.username} · Live note
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {mediaUrl ? (
            <div className="flex justify-center">
              <div className="w-44 h-44 rounded-2xl overflow-hidden border border-border/50 bg-muted/30 shadow-md">
                <img
                  src={mediaUrl}
                  alt={note.noteSticker?.label || 'Note media'}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          ) : (
            note.noteSticker?.emoji && (
              <div
                className={cn(
                  'rounded-2xl border bg-gradient-to-br p-4 flex items-center justify-center gap-3',
                  note.noteSticker.bgClass || 'from-primary/20 to-accent/20 border-primary/30'
                )}
              >
                <span className="text-4xl leading-none">{note.noteSticker.emoji}</span>
                {note.noteSticker.label && (
                  <span className="text-base font-bold tracking-tight text-foreground">
                    {note.noteSticker.label}
                  </span>
                )}
              </div>
            )
          )}

          {note.note && (
            <p className="text-base font-medium leading-relaxed text-center text-foreground px-2 whitespace-normal break-words [overflow-wrap:anywhere]">
              {note.note}
            </p>
          )}

          {(note.songMeta || note.songUrl) && (
            <SpotifyPlayer
              key={note.id || note.songMeta?.id || note.songUrl || 'note-audio'}
              trackUrl={note.songUrl}
              songMeta={note.songMeta}
              readOnly
            />
          )}

          <div className="flex justify-end gap-2 pt-1">
            {isOwn && onEdit && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                  onEdit();
                }}
                className="min-h-[42px] rounded-xl"
              >
                Edit Note
              </Button>
            )}
            <Button
              type="button"
              onClick={() => onOpenChange(false)}
              className="min-h-[42px] rounded-xl"
            >
              Close
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Displays a live Messenger-style note bubble resting right on the upper rim of a user's avatar frame on their Profile page.
 */
export function ProfileNoteBubble({
  profileUserId,
  isOwnProfile,
}: {
  profileUserId: string;
  isOwnProfile: boolean;
}) {
  const { user } = useAuth();
  const [note, setNote] = useState<StatusUpdate | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);

  useEffect(() => {
    const activeDb = db;
    if (!activeDb || !profileUserId) {
      setNote(null);
      return;
    }

    setNote(null);
    let canonicalDoc: StatusUpdate | null = null;
    let legacyDocs: StatusUpdate[] = [];

    const syncPicked = () => {
      const candidates = canonicalDoc ? [canonicalDoc, ...legacyDocs] : legacyDocs;
      setNote(pickActiveProfileNote(candidates, profileUserId));
    };

    const canonicalRef = doc(activeDb, 'statusUpdates', getProfileNoteDocId(profileUserId));
    const unsubCanonical = onSnapshot(
      canonicalRef,
      (snap) => {
        canonicalDoc = snap.exists()
          ? ({ id: snap.id, ...snap.data() } as StatusUpdate)
          : null;
        syncPicked();
      },
      (err) => {
        console.warn('Could not load canonical profile note:', err?.code || err?.message);
      }
    );

    const q = query(
      collection(activeDb, 'statusUpdates'),
      where('authorId', '==', profileUserId),
      limit(50)
    );

    const unsubLegacy = onSnapshot(
      q,
      (snap) => {
        legacyDocs = snap.docs.map((d) => ({ id: d.id, ...d.data() } as StatusUpdate));
        syncPicked();
      },
      (err) => {
        console.warn('Could not load profile note list:', err?.code || err?.message);
      }
    );

    return () => {
      unsubCanonical();
      unsubLegacy();
    };
  }, [profileUserId]);

  if (!note && (!isOwnProfile || !user || user.isAnonymous)) return null;

  return (
    <>
      <div className="relative z-30 -mb-3.5 sm:-mb-5 flex justify-center pointer-events-auto">
        <NoteCloudBubble
          note={note}
          isOwn={isOwnProfile}
          onClick={() => {
            if (isOwnProfile) setComposerOpen(true);
            else if (note) setViewerOpen(true);
          }}
        />
      </div>

      {isOwnProfile && (
        <NoteComposerDialog
          open={composerOpen}
          onOpenChange={setComposerOpen}
          existingNote={note}
          onSaved={(updated) => setNote(updated)}
        />
      )}

      <NoteViewerDialog
        note={note}
        open={viewerOpen}
        onOpenChange={setViewerOpen}
        isOwn={isOwnProfile}
        onEdit={() => setComposerOpen(true)}
      />
    </>
  );
}

function StatusBubble({
  user,
  note,
  onSelectAvatar,
  onSelectNote,
  hasStatus,
  isOwn = false,
  label,
}: {
  user: User;
  note?: StatusUpdate | null;
  onSelectAvatar: () => void;
  onSelectNote: () => void;
  hasStatus: boolean;
  isOwn?: boolean;
  label?: string;
}) {
  return (
    <div className="relative text-center flex-shrink-0 w-[82px] md:w-[94px] flex flex-col items-center justify-end group pt-2">
      <div className="min-h-[44px] flex items-end justify-center -mb-3 relative z-20 w-full">
        <NoteCloudBubble
          note={note || null}
          isOwn={isOwn}
          compact
          onClick={onSelectNote}
        />
      </div>
      <button
        type="button"
        onClick={onSelectAvatar}
        className="relative w-14 h-14 md:w-16 md:h-16 mx-auto group-hover:scale-105 transition-transform duration-200 focus:outline-none z-10"
      >
        <div
          className={cn(
            'w-14 h-14 md:w-16 md:h-16 p-[2px] rounded-full',
            hasStatus
              ? 'bg-gradient-to-tr from-pink-500 via-red-500 to-amber-400'
              : 'bg-border/70'
          )}
        >
          <Avatar className="w-full h-full border-2 border-background">
            <AvatarImage src={user.avatarUrl} />
            <AvatarFallback className="text-[11px] font-bold">
              {user.username?.substring(0, 1).toUpperCase() || 'U'}
            </AvatarFallback>
          </Avatar>
        </div>
        {isOwn && !hasStatus && (
          <Link
            href="/status/create"
            onClick={(e) => e.stopPropagation()}
            aria-label="Add status photo or video"
            className="absolute -bottom-0.5 -right-0.5 h-6 w-6 rounded-full bg-primary text-primary-foreground border-2 border-background flex items-center justify-center shadow-md hover:scale-110 transition-transform"
          >
            <Plus className="h-3.5 w-3.5" />
          </Link>
        )}
      </button>
      <p className="text-[11px] font-semibold mt-1.5 truncate w-full text-foreground/90">
        {label || user.displayName || user.username}
      </p>
    </div>
  );
}

export default function StatusFeature() {
  const { user, loading: authLoading } = useAuth();
  const [allItems, setAllItems] = useState<StatusUpdate[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [selectedUserForViewing, setSelectedUserForViewing] = useState<User | null>(null);

  const [noteComposerOpen, setNoteComposerOpen] = useState(false);
  const [viewingNote, setViewingNote] = useState<StatusUpdate | null>(null);
  const [ownNoteFromSub, setOwnNoteFromSub] = useState<StatusUpdate | null | undefined>(undefined);
  const [optimisticOwnNote, setOptimisticOwnNote] = useState<StatusUpdate | null | undefined>(
    undefined
  );

  useEffect(() => {
    const activeDb = db;
    if (authLoading || !user || user.isAnonymous || !activeDb || !auth?.currentUser) {
      if (!authLoading) setIsLoading(false);
      return;
    }

    const toMillis = (ts: any): number => {
      if (!ts) return 0;
      if (typeof ts.toMillis === 'function') return ts.toMillis();
      if (typeof ts.seconds === 'number') return ts.seconds * 1000;
      const parsed = new Date(ts).getTime();
      return Number.isNaN(parsed) ? 0 : parsed;
    };

    const handleDocs = (docs: Array<{ id: string; data: () => any }>) => {
      const nowMs = Date.now();
      const liveItems = docs
        .map((docSnap) => ({ id: docSnap.id, ...docSnap.data() } as StatusUpdate))
        .filter(
          (item) =>
            item.status === 'published' &&
            !item.isHidden &&
            (item.visibility === 'public' || !item.visibility || Boolean(item.isProfileNote)) &&
            toMillis(item.expiresAt) > nowMs
        )
        .sort((a, b) => toMillis(b.expiresAt) - toMillis(a.expiresAt));
      setAllItems(liveItems);
      setIsLoading(false);
    };

    let unsubFallback: (() => void) | null = null;
    const now = Timestamp.now();
    // Matches the exact composite index in firestore.indexes.json: (status, isHidden, expiresAt)
    const publishedQuery = query(
      collection(activeDb, 'statusUpdates'),
      where('status', '==', 'published'),
      where('isHidden', '==', false),
      where('expiresAt', '>', now),
      orderBy('expiresAt', 'desc'),
      limit(100)
    );

    const unsubPublished = onSnapshot(
      publishedQuery,
      (snapshot) => {
        handleDocs(snapshot.docs);
      },
      (err) => {
        console.warn('Primary statusUpdates query failed, falling back:', err?.code || err?.message);
        if (!unsubFallback) {
          unsubFallback = onSnapshot(
            query(
              collection(activeDb, 'statusUpdates'),
              where('status', '==', 'published'),
              where('isHidden', '==', false),
              limit(100)
            ),
            (fallbackSnap) => handleDocs(fallbackSnap.docs),
            () => setIsLoading(false)
          );
        } else {
          setIsLoading(false);
        }
      }
    );

    return () => {
      unsubPublished();
      if (unsubFallback) unsubFallback();
    };
  }, [user?.id, user?.isAnonymous, authLoading]);

  // Direct subscription for the signed-in user's canonical note doc + legacy fallback so Home and Profile stay synced 1:1.
  useEffect(() => {
    const activeDb = db;
    if (authLoading || !user?.id || user.isAnonymous || !activeDb || !auth?.currentUser) {
      setOwnNoteFromSub(undefined);
      return;
    }

    let canonicalDoc: StatusUpdate | null = null;
    let legacyDocs: StatusUpdate[] = [];

    const syncOwn = (hasPendingWrites: boolean) => {
      const candidates = canonicalDoc ? [canonicalDoc, ...legacyDocs] : legacyDocs;
      setOwnNoteFromSub(pickActiveProfileNote(candidates, user.id));
      if (!hasPendingWrites) {
        setOptimisticOwnNote(undefined);
      }
    };

    const canonicalRef = doc(activeDb, 'statusUpdates', getProfileNoteDocId(user.id));
    const unsubCanonical = onSnapshot(
      canonicalRef,
      (snap) => {
        canonicalDoc = snap.exists()
          ? ({ id: snap.id, ...snap.data() } as StatusUpdate)
          : null;
        syncOwn(snap.metadata.hasPendingWrites);
      },
      (err) => {
        console.warn('Could not sync canonical profile note:', err?.code || err?.message);
      }
    );

    const ownQ = query(
      collection(activeDb, 'statusUpdates'),
      where('authorId', '==', user.id),
      limit(50)
    );

    const unsubOwn = onSnapshot(
      ownQ,
      (snap) => {
        legacyDocs = snap.docs.map((d) => ({ id: d.id, ...d.data() } as StatusUpdate));
        syncOwn(snap.metadata.hasPendingWrites);
      },
      (err) => {
        console.warn('Could not sync own profile note list:', err?.code || err?.message);
      }
    );

    return () => {
      unsubCanonical();
      unsubOwn();
    };
  }, [user?.id, user?.isAnonymous, authLoading]);

  const { groupedStatuses, notesByUser, bubbleOrder, ownNote } = useMemo(() => {
    const groups = new Map<string, { user: User; statuses: StatusUpdate[] }>();
    const notes = new Map<string, StatusUpdate>();
    const users = new Map<string, User>();
    const blocked = new Set(user?.blockedUserIds || []);

    allItems.forEach((item) => {
      if (blocked.has(item.authorId)) return;
      const author = item.authorInfo as User;
      if (author && !users.has(item.authorId)) {
        users.set(item.authorId, author);
      }
      if (isProfileNoteEntry(item)) {
        const existing = notes.get(item.authorId);
        if (!existing) {
          notes.set(item.authorId, item);
        } else {
          const picked = pickActiveProfileNote([existing, item], item.authorId);
          if (picked) notes.set(item.authorId, picked);
        }
      } else {
        if (!groups.has(item.authorId)) {
          groups.set(item.authorId, { user: author, statuses: [] });
        }
        groups.get(item.authorId)!.statuses.push(item);
      }
    });

    const otherIds = Array.from(new Set([...groups.keys(), ...notes.keys()])).filter(
      (id) => id !== user?.id
    );

    const computedOwnNote =
      optimisticOwnNote !== undefined
        ? optimisticOwnNote
        : ownNoteFromSub !== undefined
          ? ownNoteFromSub
          : user?.id
            ? notes.get(user.id) || null
            : null;

    return {
      groupedStatuses: groups,
      notesByUser: notes,
      bubbleOrder: otherIds,
      ownNote: computedOwnNote,
      usersById: users,
    };
  }, [allItems, user?.id, user?.blockedUserIds, optimisticOwnNote, ownNoteFromSub]);

  const statusOrder = useMemo(
    () =>
      Array.from(groupedStatuses.keys()).sort((a, b) =>
        a === user?.id ? -1 : b === user?.id ? 1 : 0
      ),
    [groupedStatuses, user?.id]
  );

  const handleNextUser = () => {
    const currentIndex = statusOrder.indexOf(selectedUserForViewing?.id || '');
    if (currentIndex !== -1 && currentIndex < statusOrder.length - 1) {
      const nextId = statusOrder[currentIndex + 1];
      setSelectedUserForViewing(groupedStatuses.get(nextId)!.user);
    } else {
      setIsViewerOpen(false);
    }
  };

  const handlePrevUser = () => {
    const currentIndex = statusOrder.indexOf(selectedUserForViewing?.id || '');
    if (currentIndex > 0) {
      const prevId = statusOrder[currentIndex - 1];
      setSelectedUserForViewing(groupedStatuses.get(prevId)!.user);
    } else {
      setIsViewerOpen(false);
    }
  };

  const ownHasStatus = Boolean(user?.id && groupedStatuses.get(user.id)?.statuses.length);

  return (
    <div className="py-2 sm:py-3 border-b border-border/40 bg-card/20 w-full min-w-0 max-w-full">
      <ScrollArea className="w-full min-w-0 scrollbar-none">
        <div className="flex w-max items-end space-x-2 md:space-x-3.5 pb-2 pt-2 px-1">
          {isLoading ? (
            [...Array(5)].map((_, i) => (
              <div
                key={i}
                className="w-14 h-14 md:w-16 md:h-16 mt-9 rounded-full bg-muted animate-pulse flex-shrink-0"
              />
            ))
          ) : (
            <>
              {user && !user.isAnonymous && (
                <StatusBubble
                  user={user as User}
                  note={ownNote}
                  isOwn
                  hasStatus={ownHasStatus}
                  onSelectNote={() => setNoteComposerOpen(true)}
                  onSelectAvatar={() => {
                    if (ownHasStatus) {
                      setSelectedUserForViewing(user as User);
                      setIsViewerOpen(true);
                    } else {
                      setNoteComposerOpen(true);
                    }
                  }}
                />
              )}

              {bubbleOrder.map((authorId) => {
                const statusGroup = groupedStatuses.get(authorId);
                const userNote = notesByUser.get(authorId) || null;
                const author = statusGroup?.user || (userNote?.authorInfo as User | undefined);
                if (!author) return null;
                const hasStatus = Boolean(statusGroup && statusGroup.statuses.length > 0);
                return (
                  <StatusBubble
                    key={authorId}
                    user={author}
                    note={userNote}
                    hasStatus={hasStatus}
                    onSelectNote={() => {
                      if (userNote) setViewingNote(userNote);
                    }}
                    onSelectAvatar={() => {
                      if (hasStatus) {
                        setSelectedUserForViewing(author);
                        setIsViewerOpen(true);
                      } else if (userNote) {
                        setViewingNote(userNote);
                      }
                    }}
                  />
                );
              })}
            </>
          )}
        </div>
        <ScrollBar orientation="horizontal" className="hidden" />
      </ScrollArea>

      <StatusViewer
        isOpen={isViewerOpen}
        onOpenChange={setIsViewerOpen}
        selectedUser={selectedUserForViewing}
        userStatuses={
          selectedUserForViewing
            ? groupedStatuses.get(selectedUserForViewing.id)?.statuses || []
            : []
        }
        onNext={handleNextUser}
        onPrev={handlePrevUser}
      />

      <NoteComposerDialog
        open={noteComposerOpen}
        onOpenChange={setNoteComposerOpen}
        existingNote={ownNote}
        onSaved={(saved) => setOptimisticOwnNote(saved)}
      />

      <NoteViewerDialog
        note={viewingNote}
        open={Boolean(viewingNote)}
        onOpenChange={(open) => {
          if (!open) setViewingNote(null);
        }}
        isOwn={Boolean(viewingNote && viewingNote.authorId === user?.id)}
        onEdit={() => setNoteComposerOpen(true)}
      />
    </div>
  );
}