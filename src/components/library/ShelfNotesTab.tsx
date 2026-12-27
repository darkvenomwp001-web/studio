'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import type { ReadingListItem, ShelfNote, User } from '@/types';
import type { OfflineStory } from '@/lib/offline-db';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import BookCoverImage from '@/components/shared/BookCoverImage';
import ShelfNoteShareDialog, { type ShelfShareMode } from '@/components/library/ShelfNoteShareDialog';
import {
  READING_STATE_OPTIONS,
  formatShelfRatingNumber,
} from '@/lib/shelf-notes';
import {
  Star,
  Plus,
  NotebookPen,
  Pencil,
  Trash2,
  Send,
  Sparkles,
  Link2,
  EyeOff,
  Eye,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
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

interface ShelfNotesTabProps {
  user: User | null;
  shelfNotes: ShelfNote[];
  stories: (ReadingListItem | OfflineStory)[];
  isOffline: boolean;
  onDeleteShelfNote: (storyId: string) => Promise<void>;
  onPublicReviewLinked?: (storyId: string, reviewPostId: string, reviewSlug?: string) => void;
}

export default function ShelfNotesTab({
  user,
  shelfNotes,
  stories,
  isOffline,
  onDeleteShelfNote,
  onPublicReviewLinked,
}: ShelfNotesTabProps) {
  const { toast } = useToast();
  const { config: cfg, aspectRatioCss } = useHomepageDisplay();

  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<ShelfNote | null>(null);

  const [shareDialogState, setShareDialogState] = useState<{
    mode: ShelfShareMode;
    note: ShelfNote;
  } | null>(null);

  const storyMap = useMemo(() => {
    const m = new Map<string, ReadingListItem | OfflineStory>();
    stories.forEach((s) => m.set(s.id, s));
    return m;
  }, [stories]);

  const sortedNotes = useMemo(
    () =>
      [...shelfNotes].sort(
        (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
      ),
    [shelfNotes]
  );

  const toggleRevealSpoiler = (storyId: string) => {
    setRevealedSpoilers((prev) => {
      const next = new Set(prev);
      if (next.has(storyId)) next.delete(storyId);
      else next.add(storyId);
      return next;
    });
  };

  const handleOpenShare = (note: ShelfNote, mode: ShelfShareMode) => {
    if (!user) {
      toast({
        title: 'Sign in required',
        description: 'Sign in to share your shelf note.',
        variant: 'destructive',
      });
      return;
    }
    if (isOffline) {
      toast({
        title: 'You are offline',
        description: 'Reconnect to post to Status Updates, Feed, or create a review link.',
        variant: 'destructive',
      });
      return;
    }
    setShareDialogState({ mode, note });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between py-2 gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground tabular-nums">
            {sortedNotes.length} {sortedNotes.length === 1 ? 'note' : 'notes'} · reviews, chapter thoughts &amp; ratings
          </p>
        </div>
        {stories.length > 0 ? (
          <Link href="/library/notes">
            <Button
              size="sm"
              className="rounded-full h-10 px-4 gap-1.5 font-medium shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>New Note</span>
            </Button>
          </Link>
        ) : (
          <Button
            size="sm"
            disabled
            className="rounded-full h-10 px-4 gap-1.5 font-medium shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>New Note</span>
          </Button>
        )}
      </div>

      {sortedNotes.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sortedNotes.map((item) => {
            const liveStory = storyMap.get(item.storyId);
            const cover = liveStory?.coverImageUrl || item.coverImageUrl;
            const statusLabel = item.readingState
              ? READING_STATE_OPTIONS.find((r) => r.id === item.readingState)?.label
              : undefined;
            const moodSummary =
              item.moods && item.moods.length > 0
                ? item.moods.slice(0, 2).join(' · ')
                : item.mood;
            const extraCount = item.extraNotes?.length || 0;
            const isSpoilerHidden = Boolean(item.containsSpoilers) && !revealedSpoilers.has(item.storyId);
            const editHref = `/library/notes?storyId=${encodeURIComponent(item.storyId)}`;

            return (
              <article
                key={item.storyId}
                className="flex flex-col justify-between gap-4 p-4 sm:p-5 rounded-2xl bg-card/70 border border-border/50"
              >
                <div className="flex gap-3.5 items-start">
                  <Link
                    href={editHref}
                    style={{
                      aspectRatio: aspectRatioCss,
                      borderRadius: `${cfg.cardRadius}px`,
                    }}
                    className={cn(
                      'w-16 rounded-lg overflow-hidden bg-muted shrink-0',
                      cfg.cardBorder && 'border border-border/40'
                    )}
                  >
                    <BookCoverImage src={cover} alt={item.storyTitle} iconClassName="h-5 w-5" />
                  </Link>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Link href={editHref} className="block group">
                      <h3 className="font-headline font-bold text-base leading-snug text-foreground line-clamp-2 group-hover:text-primary transition-colors">
                        {item.storyTitle}
                      </h3>
                    </Link>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <span
                        className="inline-flex items-center gap-0.5"
                        aria-label={`${item.rating} out of 5 stars`}
                      >
                        {[1, 2, 3, 4, 5].map((n) => {
                          const isFull = item.rating >= n;
                          const isHalf = !isFull && item.rating >= n - 0.5;
                          return (
                            <Star
                              key={n}
                              className={cn(
                                'h-3.5 w-3.5',
                                isFull
                                  ? 'fill-amber-400 text-amber-400'
                                  : isHalf
                                  ? 'fill-amber-400/50 text-amber-400'
                                  : 'text-muted-foreground/30'
                              )}
                            />
                          );
                        })}
                        <span className="ml-1 font-semibold text-foreground/85 tabular-nums">
                          {formatShelfRatingNumber(item.rating)}
                        </span>
                      </span>

                      {statusLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{statusLabel}</span>
                        </>
                      )}

                      {moodSummary && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-foreground/80">{moodSummary}</span>
                        </>
                      )}

                      {item.authorUsername && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>@{item.authorUsername}</span>
                        </>
                      )}

                      {extraCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {extraCount} {extraCount === 1 ? 'log note' : 'log notes'}
                          </span>
                        </>
                      )}
                    </div>

                    {isSpoilerHidden ? (
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => toggleRevealSpoiler(item.storyId)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground py-1.5 px-3 rounded-xl border border-border/60 bg-muted/40 transition-colors"
                        >
                          <EyeOff className="h-3.5 w-3.5" />
                          <span>Contains spoilers · Tap to reveal</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1.5 pt-1">
                        {item.containsSpoilers && (
                          <button
                            type="button"
                            onClick={() => toggleRevealSpoiler(item.storyId)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                          >
                            <Eye className="h-3 w-3" />
                            <span>Hide spoilers</span>
                          </button>
                        )}

                        {item.headline && (
                          <p className="text-sm font-semibold text-foreground leading-snug">
                            {item.headline}
                          </p>
                        )}

                        {item.favoriteLine && (
                          <blockquote className="text-xs sm:text-sm italic text-muted-foreground leading-relaxed line-clamp-2">
                            &ldquo;{item.favoriteLine}&rdquo;
                          </blockquote>
                        )}

                        {item.note && (
                          <p className="text-sm text-foreground/90 leading-relaxed whitespace-pre-line line-clamp-4">
                            {item.note}
                          </p>
                        )}

                        {item.lovedMost && item.lovedMost.length > 0 && (
                          <p className="text-xs text-muted-foreground pt-0.5 truncate">
                            Standouts: {item.lovedMost.slice(0, 3).join(', ')}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-border/40">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleOpenShare(item, 'status')}
                      className="flex flex-col items-center justify-center min-w-[52px] min-h-[44px] px-2 py-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                    >
                      <Sparkles className="h-4 w-4" />
                      <span className="text-[10px] font-medium mt-0.5">Status</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenShare(item, 'feed')}
                      className="flex flex-col items-center justify-center min-w-[52px] min-h-[44px] px-2 py-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                    >
                      <Send className="h-4 w-4" />
                      <span className="text-[10px] font-medium mt-0.5">Feed</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenShare(item, 'link')}
                      className="flex flex-col items-center justify-center min-w-[52px] min-h-[44px] px-2 py-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                    >
                      <Link2 className="h-4 w-4" />
                      <span className="text-[10px] font-medium mt-0.5">Link</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <Link
                      href={editHref}
                      className="flex flex-col items-center justify-center min-w-[54px] px-2.5 py-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                    >
                      <Pencil className="h-4 w-4" />
                      <span className="text-[10px] font-medium mt-0.5">Open</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      aria-label="Delete shelf note"
                      className="h-10 w-10 rounded-xl flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="text-center py-14 px-6 bg-card/40 rounded-2xl border border-dashed border-border/60 max-w-xl mx-auto">
          <div className="h-12 w-12 rounded-2xl bg-muted/60 flex items-center justify-center mx-auto mb-3">
            <NotebookPen className="h-6 w-6 text-muted-foreground" />
          </div>
          <h3 className="text-base font-headline font-bold text-foreground mb-1">
            Your Shelf Notes
          </h3>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5 leading-relaxed">
            Pick a book from your library to open a full writing workspace for reviews, chapter logs, aspect ratings, favorite quotes, and sharing.
          </p>
          {stories.length > 0 ? (
            <Link href="/library/notes">
              <Button className="rounded-xl h-10 px-6 gap-1.5">
                <Plus className="h-4 w-4" />
                <span>Write Your First Note</span>
              </Button>
            </Link>
          ) : (
            <Button disabled className="rounded-xl h-10 px-6 gap-1.5">
              <Plus className="h-4 w-4" />
              <span>Write Your First Note</span>
            </Button>
          )}
        </div>
      )}

      <ShelfNoteShareDialog
        open={Boolean(shareDialogState)}
        onOpenChange={(open) => {
          if (!open) setShareDialogState(null);
        }}
        initialMode={shareDialogState?.mode || 'feed'}
        note={shareDialogState?.note || null}
        user={user}
        isOffline={isOffline}
        onPublicReviewLinked={onPublicReviewLinked}
      />

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete shelf note?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes your rating and personal notes for &ldquo;{deleteTarget?.storyTitle}
              &rdquo;.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!deleteTarget) return;
                await onDeleteShelfNote(deleteTarget.storyId);
                setDeleteTarget(null);
                toast({ title: 'Shelf note deleted' });
              }}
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
