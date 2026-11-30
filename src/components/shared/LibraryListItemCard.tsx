'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import type { ReadingListItem } from '@/types';
import { Button } from '@/components/ui/button';
import { BookOpen, ChevronRight, DownloadCloud, CheckCircle2, Loader2, WifiOff, Trash2 } from 'lucide-react';
import { formatDate } from '@/lib/placeholder-data';
import { cn } from '@/lib/utils';
import { useStoryPreview } from '@/context/StoryPreviewProvider';
import { useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import {
  saveStoryOffline,
  removeOfflineStory,
  resolveTargetChapterId,
  parseSafeTimestamp,
  type ReadingProgress,
  type OfflineStory,
} from '@/lib/offline-db';

interface LibraryListItemCardProps {
  story: ReadingListItem | OfflineStory;
  isOffline?: boolean;
  isSavedOffline?: boolean;
  progress?: ReadingProgress | null;
  onOfflineStatusChange?: () => void;
}

export default function LibraryListItemCard({
  story,
  isOffline = false,
  isSavedOffline = false,
  progress = null,
  onOfflineStatusChange,
}: LibraryListItemCardProps) {
  const { onOpen } = useStoryPreview();
  const { removeFromLibrary } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const [isTogglingOffline, setIsTogglingOffline] = useState(false);
  const [imageError, setImageError] = useState(false);

  const publishedChapters =
    story.chapters?.filter((ch) => ch.status === 'Published' || ch.accessType === 'premium') || [];
  const totalChapters = publishedChapters.length || story.chapters?.length || 0;
  const targetChapterId = resolveTargetChapterId(story, progress);
  const currentOrder = progress?.chapterOrder || 1;
  const computedProgress = progress
    ? Math.min(
        100,
        Math.max(
          5,
          Math.round(
            ((currentOrder - 1 + (progress.scrollProgress || 0) / 100) / Math.max(1, totalChapters)) * 100
          )
        )
      )
    : 0;

  const handleOpenPreviewOrRead = () => {
    if (isOffline) {
      handleReadClick();
      return;
    }
    onOpen(story.id);
  };

  const handleReadClick = () => {
    if (isOffline && !isSavedOffline) {
      toast({
        title: 'Unavailable Offline',
        description: 'Save this story to your device while online to read it offline.',
        variant: 'destructive',
      });
      return;
    }
    if (targetChapterId) {
      router.push(`/stories/${story.id}/read/${targetChapterId}`);
    } else if (!isOffline) {
      onOpen(story.id);
    } else {
      toast({
        title: 'No Chapters Available',
        description: 'This story does not have any readable chapters saved.',
        variant: 'destructive',
      });
    }
  };

  const handleToggleOfflineSave = async () => {
    if (isOffline || isTogglingOffline) return;
    setIsTogglingOffline(true);
    try {
      if (isSavedOffline) {
        await removeOfflineStory(story.id);
        toast({ title: 'Removed from device', description: `"${story.title}" was removed from offline storage.` });
      } else {
        await saveStoryOffline(story);
        toast({ title: 'Saved for offline', description: `"${story.title}" is ready to read offline.` });
      }
      onOfflineStatusChange?.();
    } catch {
      toast({
        title: 'Save failed',
        description: 'Could not save this story to your device.',
        variant: 'destructive',
      });
    } finally {
      setIsTogglingOffline(false);
    }
  };

  const handleRemoveFromLibrary = async () => {
    if (isOffline) return;
    await removeFromLibrary(story.id);
    if (isSavedOffline) {
      await removeOfflineStory(story.id);
      onOfflineStatusChange?.();
    }
  };

  const safeUpdatedDate = parseSafeTimestamp(story.lastUpdated);
  const coverUrl = !imageError && story.coverImageUrl ? story.coverImageUrl : null;

  return (
    <article
      className={cn(
        'w-full rounded-2xl border border-border/50 bg-card/70 hover:bg-card hover:border-border transition-colors p-3.5 sm:p-4 flex gap-4 sm:gap-5 items-stretch',
        isOffline && !isSavedOffline && 'opacity-50'
      )}
    >
      <button
        type="button"
        onClick={handleOpenPreviewOrRead}
        className="relative w-24 sm:w-28 aspect-[2/3] rounded-xl overflow-hidden bg-muted shrink-0 border border-border/40 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {coverUrl ? (
          <Image
            src={coverUrl}
            alt={story.title}
            fill
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            className="object-cover group-hover:scale-105 transition-transform duration-500"
            sizes="120px"
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center bg-muted">
            <BookOpen className="h-6 w-6 text-muted-foreground/40 mb-1" />
            <span className="text-[11px] font-medium text-muted-foreground line-clamp-2">{story.title}</span>
          </div>
        )}
      </button>

      <div className="flex-1 min-w-0 flex flex-col justify-between gap-3 py-0.5">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-start justify-between gap-3">
            <button
              type="button"
              onClick={handleOpenPreviewOrRead}
              className="text-left min-w-0 focus-visible:outline-none focus-visible:underline"
            >
              <h3 className="text-base sm:text-lg font-headline font-bold text-foreground hover:text-primary transition-colors line-clamp-1">
                {story.title}
              </h3>
            </button>

            <div className="flex items-center gap-2 shrink-0 text-xs font-medium">
              {isSavedOffline && (
                <span className="inline-flex items-center gap-1 text-emerald-500">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Offline</span>
                </span>
              )}
              {isOffline && !isSavedOffline && (
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <WifiOff className="h-3.5 w-3.5" />
                  <span>Online Only</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
            {story.author?.username && <span className="font-medium text-foreground/80">@{story.author.username}</span>}
            {story.author?.username && <span aria-hidden="true">·</span>}
            <span>{totalChapters} {totalChapters === 1 ? 'part' : 'parts'}</span>
            {story.status && (
              <>
                <span aria-hidden="true">·</span>
                <span>{story.status}</span>
              </>
            )}
            {safeUpdatedDate && (
              <>
                <span aria-hidden="true">·</span>
                <span>Updated {formatDate(safeUpdatedDate)}</span>
              </>
            )}
          </div>

          {progress && (
            <div className="pt-1 max-w-sm space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                <span>Part {progress.chapterOrder} of {Math.max(1, totalChapters)}</span>
                <span>{computedProgress}%</span>
              </div>
              <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-500"
                  style={{ width: `${computedProgress}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {targetChapterId ? (
            <Button
              size="sm"
              onClick={handleReadClick}
              disabled={isOffline && !isSavedOffline}
              className="rounded-xl h-10 px-4 font-semibold gap-1.5 whitespace-nowrap shrink-0"
            >
              {isOffline && !isSavedOffline ? (
                <>
                  <WifiOff className="h-4 w-4" />
                  Online Only
                </>
              ) : (
                <>
                  {progress ? `Continue Part ${progress.chapterOrder}` : 'Start Reading'}
                  <ChevronRight className="h-4 w-4" />
                </>
              )}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              disabled={isOffline}
              className="rounded-xl h-10 px-4 font-semibold whitespace-nowrap shrink-0"
              onClick={handleOpenPreviewOrRead}
            >
              View Overview
            </Button>
          )}

          {!isOffline && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={handleToggleOfflineSave}
                disabled={isTogglingOffline}
                className={cn(
                  'rounded-xl h-10 px-3.5 font-medium gap-1.5 whitespace-nowrap shrink-0',
                  isSavedOffline && 'border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10'
                )}
              >
                {isTogglingOffline ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isSavedOffline ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <DownloadCloud className="h-4 w-4" />
                )}
                {isSavedOffline ? 'Saved Offline' : 'Save Offline'}
              </Button>

              <Button
                variant="ghost"
                size="icon"
                onClick={handleRemoveFromLibrary}
                aria-label={`Remove ${story.title} from library`}
                title="Remove from Library"
                className="rounded-xl h-10 w-10 text-muted-foreground hover:text-destructive hover:bg-destructive/10 ml-auto shrink-0"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
