'use client';

import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import type { User, StatusUpdate, Song, SongMeta } from '@/types';
import { auth, db } from '@/lib/firebase';
import {
  collection,
  query,
  where,
  onSnapshot,
  orderBy,
  limit,
  Timestamp,
  addDoc,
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
import { Plus, Music, Smile, MessageSquareText, Trash2, Send, Loader2, X } from 'lucide-react';
import Link from 'next/link';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import StatusViewer from './StatusViewer';
import SongSearch from './SongSearch';
import SpotifyPlayer from '@/components/shared/SpotifyPlayer';
import { useToast } from '@/hooks/use-toast';

export interface NoteStickerPreset {
  id: string;
  emoji: string;
  label: string;
  bgClass: string;
}

export const NOTE_STICKER_PRESETS: NoteStickerPreset[] = [
  { id: 'main-char', emoji: '✨', label: 'Main Character', bgClass: 'from-amber-400/25 to-pink-500/25 border-amber-400/40' },
  { id: 'obsessed', emoji: '😍', label: 'Obsessed', bgClass: 'from-rose-500/25 to-orange-400/25 border-rose-400/40' },
  { id: 'late-night', emoji: '🌙', label: 'Late Night', bgClass: 'from-indigo-500/25 to-sky-500/25 border-indigo-400/40' },
  { id: 'on-repeat', emoji: '🎧', label: 'On Repeat', bgClass: 'from-emerald-400/25 to-cyan-500/25 border-emerald-400/40' },
  { id: 'plot-twist', emoji: '🤯', label: 'Plot Twist', bgClass: 'from-fuchsia-500/25 to-violet-500/25 border-fuchsia-400/40' },
  { id: 'soft-vibes', emoji: '🥺', label: 'Feeling Soft', bgClass: 'from-pink-400/25 to-rose-300/25 border-pink-400/40' },
  { id: 'cozy', emoji: '☕', label: 'Cozy Mode', bgClass: 'from-amber-600/25 to-orange-300/25 border-amber-500/40' },
  { id: 'fire', emoji: '🔥', label: 'So Good', bgClass: 'from-orange-500/25 to-red-500/25 border-orange-400/40' },
  { id: 'crying', emoji: '😭', label: 'Crying RN', bgClass: 'from-sky-500/25 to-blue-500/25 border-sky-400/40' },
  { id: 'no-thoughts', emoji: '🫠', label: 'No Thoughts', bgClass: 'from-lime-400/25 to-teal-400/25 border-lime-400/40' },
  { id: 'reading', emoji: '📖', label: 'Deep Reading', bgClass: 'from-teal-500/25 to-emerald-500/25 border-teal-400/40' },
  { id: 'butterfly', emoji: '🦋', label: 'In My Feels', bgClass: 'from-cyan-400/25 to-indigo-400/25 border-cyan-400/40' },
];

const MAX_NOTE_LENGTH = 80;

function isProfileNoteEntry(s: StatusUpdate): boolean {
  return Boolean(s.isProfileNote);
}

function buildSongMetaFromSong(song: Song): SongMeta {
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    cover: song.cover || null,
    previewUrl: song.previewUrl || null,
    durationSec: song.durationSec,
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
  const hasSticker = Boolean(note?.noteSticker);
  const noteText = note?.note?.trim() || '';

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      className={cn(
        'group/note relative flex flex-col items-center focus:outline-none z-20 transition-transform duration-200 hover:scale-105 active:scale-95',
        compact ? 'max-w-[110px]' : 'max-w-[148px]'
      )}
      aria-label={note ? 'View note' : 'Add a note'}
    >
      <div
        className={cn(
          'relative rounded-2xl border backdrop-blur-xl px-2.5 py-1.5 text-center shadow-[0_10px_24px_-8px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[0_10px_24px_-8px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.16)]',
          'transition-all duration-200',
          note
            ? hasSticker
              ? cn(
                  'bg-gradient-to-br text-foreground bg-white/85 dark:bg-zinc-900/85',
                  note.noteSticker?.bgClass || 'border-white/60 dark:border-white/20'
                )
              : 'bg-white/90 dark:bg-zinc-900/90 text-slate-900 dark:text-white border-white/80 dark:border-white/20'
            : 'bg-white/75 dark:bg-zinc-900/75 text-muted-foreground border-dashed border-primary/45 hover:border-primary hover:text-foreground',
          compact ? 'max-w-[106px] px-2 py-1' : 'max-w-[144px]'
        )}
      >
        {!note ? (
          <span className="flex items-center justify-center gap-1 text-[10px] font-medium whitespace-nowrap">
            <Plus className="h-3 w-3 text-primary shrink-0" />
            <span>Note...</span>
          </span>
        ) : (
          <div className="flex flex-col items-center gap-0.5 min-w-0">
            {hasSticker && note.noteSticker && (
              <div className="flex items-center justify-center gap-1 max-w-full">
                <span className="text-sm leading-none shrink-0">{note.noteSticker.emoji}</span>
                <span className="text-[10px] font-bold tracking-tight truncate">
                  {note.noteSticker.label}
                </span>
              </div>
            )}
            {hasMusic && (
              <div className="flex items-center justify-center gap-1 max-w-full">
                <span className="flex items-end gap-[2px] h-2.5 shrink-0" aria-hidden="true">
                  <span className="w-[2px] h-full rounded-full bg-primary animate-music-eq-1" />
                  <span className="w-[2px] h-full rounded-full bg-primary animate-music-eq-2" />
                  <span className="w-[2px] h-full rounded-full bg-primary animate-music-eq-3" />
                </span>
                <span className="text-[10px] font-semibold truncate text-foreground">
                  {note.songMeta?.title || 'Music'}
                </span>
              </div>
            )}
            {noteText && (
              <p
                className={cn(
                  'leading-tight break-words line-clamp-2 font-medium',
                  hasSticker || hasMusic
                    ? 'text-[9px] text-muted-foreground'
                    : 'text-[10px] sm:text-[11px] text-foreground'
                )}
              >
                {noteText}
              </p>
            )}
          </div>
        )}
      </div>
      {/* Trailing cloud dots pointing down to avatar */}
      <div className="flex flex-col items-center -mt-0.5 pointer-events-none" aria-hidden="true">
        <span className="h-1.5 w-1.5 rounded-full bg-white/90 dark:bg-zinc-900/90 border border-black/10 dark:border-white/20 shadow-sm -translate-x-1.5" />
        <span className="h-1 w-1 rounded-full bg-white/85 dark:bg-zinc-900/85 border border-black/10 dark:border-white/15 -mt-0.5 -translate-x-2.5" />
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
  const [text, setText] = useState('');
  const [selectedSong, setSelectedSong] = useState<SongMeta | null>(null);
  const [selectedSticker, setSelectedSticker] = useState<NoteStickerPreset | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setText(existingNote?.note || '');
    setSelectedSong(existingNote?.songMeta || null);
    setSelectedSticker(
      existingNote?.noteSticker
        ? {
            id: existingNote.noteSticker.id,
            emoji: existingNote.noteSticker.emoji,
            label: existingNote.noteSticker.label,
            bgClass:
              existingNote.noteSticker.bgClass ||
              'from-primary/25 to-accent/25 border-primary/40',
          }
        : null
    );
    if (existingNote?.songMeta) setMode('music');
    else if (existingNote?.noteSticker) setMode('sticker');
    else setMode('text');
  }, [open, existingNote]);

  const handleSongPick = (song: Song | null) => {
    if (!song) {
      setSelectedSong(null);
      return;
    }
    setSelectedSong(buildSongMetaFromSong(song));
  };

  const canSubmit = Boolean(text.trim() || selectedSong || selectedSticker);

  const handleSave = async () => {
    if (!user || user.isAnonymous || !db) {
      toast({ title: 'Please sign in to post a note.', variant: 'destructive' });
      return;
    }
    if (!canSubmit) {
      toast({ title: 'Add a thought, song, or sticker first.', variant: 'destructive' });
      return;
    }

    setIsSaving(true);
    try {
      const expiresAt = Timestamp.fromDate(new Date(Date.now() + 24 * 60 * 60 * 1000));
      const noteKind: 'text' | 'music' | 'sticker' = selectedSong
        ? 'music'
        : selectedSticker
          ? 'sticker'
          : 'text';

      const payload: Record<string, any> = {
        authorId: user.id,
        authorInfo: {
          id: user.id,
          username: user.username,
          displayName: user.displayName || user.username,
          avatarUrl: user.avatarUrl || '',
        },
        note: text.trim().slice(0, MAX_NOTE_LENGTH),
        isProfileNote: true,
        noteKind,
        noteSticker: selectedSticker
          ? {
              id: selectedSticker.id,
              emoji: selectedSticker.emoji,
              label: selectedSticker.label,
              bgClass: selectedSticker.bgClass,
            }
          : null,
        songMeta: selectedSong || null,
        songUrl: selectedSong?.previewUrl || null,
        status: 'published',
        visibility: 'public',
        isHidden: false,
        expiresAt,
        updatedAt: serverTimestamp(),
      };

      if (existingNote?.id) {
        await updateDoc(doc(db, 'statusUpdates', existingNote.id), payload);
        onSaved?.({ ...existingNote, ...payload } as StatusUpdate);
        showIsland({
          title: 'Note updated',
          description: 'Visible above your profile photo for 24 hours.',
          type: 'success',
          image: user.avatarUrl,
        });
      } else {
        const ref = await addDoc(collection(db, 'statusUpdates'), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        onSaved?.({ id: ref.id, ...payload, createdAt: Timestamp.now() } as StatusUpdate);
        showIsland({
          title: 'Note posted',
          description: 'Popped right above your profile photo!',
          type: 'success',
          image: user.avatarUrl,
        });
      }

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-3xl p-0 overflow-hidden bg-card/95 backdrop-blur-2xl border-border/60">
        <DialogHeader className="px-5 pt-5 pb-3 border-b border-border/40 text-left">
          <DialogTitle className="font-headline text-lg">
            {existingNote ? 'Edit your note' : 'Share a new note'}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Shows above your profile photo for 24 hours.
          </DialogDescription>
        </DialogHeader>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Live Preview */}
          <div className="flex flex-col items-center justify-center py-3 rounded-2xl bg-muted/30 border border-border/40">
            <NoteCloudBubble
              isOwn
              note={
                canSubmit
                  ? ({
                      id: 'preview',
                      authorId: user?.id || '',
                      authorInfo: { id: user?.id || '', username: user?.username || 'you' },
                      note: text.trim(),
                      noteSticker: selectedSticker,
                      songMeta: selectedSong,
                      status: 'published',
                      visibility: 'public',
                      createdAt: null,
                      expiresAt: null,
                    } as StatusUpdate)
                  : null
              }
            />
            <Avatar className="h-14 w-14 border-2 border-background shadow-md mt-0.5">
              <AvatarImage src={user?.avatarUrl} />
              <AvatarFallback className="font-bold">
                {(user?.displayName || user?.username || 'U').substring(0, 1).toUpperCase()}
              </AvatarFallback>
            </Avatar>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-muted/50 border border-border/40">
            {[
              { id: 'text' as const, label: 'Thought', icon: MessageSquareText },
              { id: 'music' as const, label: '30s Music', icon: Music },
              { id: 'sticker' as const, label: 'Sticker', icon: Smile },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={cn(
                    'min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all',
                    mode === tab.id
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Caption / Thought Input (always available) */}
          <div className="space-y-1.5">
            <Input
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX_NOTE_LENGTH))}
              placeholder={
                mode === 'music'
                  ? 'Add a short note about this song...'
                  : mode === 'sticker'
                    ? 'Add a caption (optional)...'
                    : 'Share a quick thought...'
              }
              maxLength={MAX_NOTE_LENGTH}
              className="h-11 rounded-xl bg-muted/30 border-border/50 text-sm"
            />
            <div className="flex justify-between text-[11px] text-muted-foreground px-1">
              <span>Short and sweet</span>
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

          {/* Sticker Picker */}
          {mode === 'sticker' && (
            <div className="grid grid-cols-3 gap-2">
              {NOTE_STICKER_PRESETS.map((sticker) => {
                const isActive = selectedSticker?.id === sticker.id;
                return (
                  <button
                    key={sticker.id}
                    type="button"
                    onClick={() => setSelectedSticker(isActive ? null : sticker)}
                    className={cn(
                      'min-h-[68px] rounded-2xl border bg-gradient-to-br p-2 flex flex-col items-center justify-center gap-1 transition-all active:scale-95',
                      sticker.bgClass,
                      isActive
                        ? 'ring-2 ring-primary ring-offset-2 ring-offset-background scale-[1.03]'
                        : 'opacity-85 hover:opacity-100'
                    )}
                  >
                    <span className="text-2xl leading-none">{sticker.emoji}</span>
                    <span className="text-[10px] font-bold tracking-tight text-foreground leading-tight text-center">
                      {sticker.label}
                    </span>
                  </button>
                );
              })}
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
          {note.noteSticker && (
            <div
              className={cn(
                'rounded-2xl border bg-gradient-to-br p-4 flex items-center justify-center gap-3',
                note.noteSticker.bgClass || 'from-primary/20 to-accent/20 border-primary/30'
              )}
            >
              <span className="text-4xl leading-none">{note.noteSticker.emoji}</span>
              <span className="text-base font-bold tracking-tight text-foreground">
                {note.noteSticker.label}
              </span>
            </div>
          )}

          {note.note && (
            <p className="text-base font-medium leading-relaxed text-center text-foreground px-2 break-words">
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
 * Displays a live Instagram/Messenger-style note bubble above a user's avatar frame on their Profile page.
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
    if (!activeDb || !profileUserId) return;
    // Query only on single-field authorId so no composite Firestore index is required.
    const q = query(
      collection(activeDb, 'statusUpdates'),
      where('authorId', '==', profileUserId),
      where('status', '==', 'published'),
      where('isHidden', '==', false),
      limit(20)
    );

    const toMillis = (ts: any): number => {
      if (!ts) return 0;
      if (typeof ts.toMillis === 'function') return ts.toMillis();
      if (typeof ts.seconds === 'number') return ts.seconds * 1000;
      const parsed = new Date(ts).getTime();
      return Number.isNaN(parsed) ? 0 : parsed;
    };

    const unsub = onSnapshot(
      q,
      (snap) => {
        const nowMs = Date.now();
        const docs = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as StatusUpdate))
          .filter(
            (d) =>
              Boolean(d.isProfileNote) &&
              d.status === 'published' &&
              !d.isHidden &&
              toMillis(d.expiresAt) > nowMs
          )
          .sort((a, b) => toMillis(b.expiresAt) - toMillis(a.expiresAt));
        setNote(docs[0] || null);
      },
      (err) => {
        console.warn('Could not load profile note:', err?.code || err?.message);
      }
    );

    return () => unsub();
  }, [profileUserId]);

  if (!note && (!isOwnProfile || !user || user.isAnonymous)) return null;

  return (
    <>
      <div className="mb-1 flex justify-center">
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
    <div className="relative text-center flex-shrink-0 w-[76px] md:w-[88px] flex flex-col items-center justify-end group pt-1">
      <div className="min-h-[38px] flex items-end justify-center mb-0.5 w-full">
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
        className="relative w-14 h-14 md:w-16 md:h-16 mx-auto group-hover:scale-105 transition-transform duration-200 focus:outline-none"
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
      <p className="text-[10px] font-semibold mt-1.5 truncate w-full text-foreground/90">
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
      setOptimisticOwnNote(undefined);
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
      limit(80)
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
              limit(80)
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
        if (!notes.has(item.authorId)) {
          notes.set(item.authorId, item);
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
  }, [allItems, user?.id, user?.blockedUserIds, optimisticOwnNote]);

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
    <div className="py-2 sm:py-3 overflow-hidden border-b border-border/40 bg-card/20 w-full min-w-0 max-w-full">
      <ScrollArea className="w-full min-w-0 whitespace-nowrap scrollbar-none">
        <div className="flex w-max items-end space-x-2.5 md:space-x-4 pb-2 px-1">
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
                  label="Your note"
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