'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import type { ReadingListItem } from '@/types';
import { useStoryPreview } from '@/context/StoryPreviewProvider';
import { cn } from '@/lib/utils';
import {
  DownloadCloud,
  CheckCircle2,
  Loader2,
  WifiOff,
  MoreHorizontal,
  BookOpen,
  Info,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  saveStoryOffline,
  removeOfflineStory,
  resolveTargetChapterId,
  type ReadingProgress,
  type OfflineStory,
} from '@/lib/offline-db';

interface YourStoryCardProps {
  story: ReadingListItem | OfflineStory;
  isOffline?: boolean;
  isSavedOffline?: boolean;
  progress?: ReadingProgress | null;
  onOfflineStatusChange?: () => void;
}

export default function YourStoryCard({
  story,
  isOffline = false,
  isSavedOffline = false,
  progress = null,
  onOfflineStatusChange,
}: YourStoryCardProps) {
  const { onOpen } = useStoryPreview();
  const { removeFromLibrary } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const [isTogglingOffline, setIsTogglingOffline] = useState(false);
  const [imageError, setImageError] = useState(false);

  const publishedChapters = (story.chapters || []).filter(
    (ch) => ch.status === 'Published' || ch.accessType === 'premium'
  );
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

  const handleDirectRead = () => {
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

  const handleCardClick = () => {
    if (isOffline) {
      handleDirectRead();
      return;
    }
    onOpen(story.id);
  };

  const handleToggleOfflineSave = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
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
        description: 'Could not save this story to your device. Please check your connection.',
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

  const coverUrl = !imageError && story.coverImageUrl ? story.coverImageUrl : null;

  return (
    <div
      onClick={handleCardClick}
      className={cn(
        'w-full group cursor-pointer transition-transform duration-200 active:scale-[0.98]',
        isOffline && !isSavedOffline && 'opacity-50'
      )}
    >
      <div className="aspect-[2/3] relative rounded-2xl overflow-hidden bg-muted border border-border/50 shadow-sm group-hover:shadow-lg group-hover:border-border transition-all duration-300">
        {coverUrl ? (
          <Image
            src={coverUrl}
            alt={story.title}
            fill
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            className="object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
            sizes="(max-width: 640px) 46vw, (max-width: 1024px) 24vw, 18vw"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-muted via-card to-muted/80 flex flex-col items-center justify-center p-4 text-center">
            <BookOpen className="h-8 w-8 text-muted-foreground/40 mb-2" />
            <span className="text-xs font-semibold text-foreground/80 line-clamp-3">{story.title}</span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-black/25" />

        {/* Top-right offline control */}
        <div className="absolute top-2 right-2 z-10">
          {!isOffline ? (
            <button
              type="button"
              onClick={handleToggleOfflineSave}
              disabled={isTogglingOffline}
              aria-label={isSavedOffline ? 'Remove offline copy' : 'Save for offline reading'}
              title={isSavedOffline ? 'Saved for offline reading (tap to remove)' : 'Save story for offline reading'}
              className={cn(
                'h-10 w-10 rounded-full flex items-center justify-center backdrop-blur-md border transition-colors shadow-sm',
                isSavedOffline
                  ? 'bg-emerald-600/90 text-white border-emerald-400/50 hover:bg-emerald-700'
                  : 'bg-black/55 text-white/90 border-white/20 hover:bg-primary hover:text-primary-foreground'
              )}
            >
              {isTogglingOffline ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isSavedOffline ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <DownloadCloud className="h-4 w-4" />
              )}
            </button>
          ) : (
            <span
              className={cn(
                'px-2.5 py-1 rounded-full text-[11px] font-medium backdrop-blur-md border flex items-center gap-1',
                isSavedOffline
                  ? 'bg-emerald-600/90 text-white border-emerald-400/40'
                  : 'bg-black/75 text-white/80 border-white/15'
              )}
            >
              {isSavedOffline ? (
                <>
                  <CheckCircle2 className="h-3 w-3" />
                  Offline
                </>
              ) : (
                <>
                  <WifiOff className="h-3 w-3" />
                  Online Only
                </>
              )}
            </span>
          )}
        </div>

        {/* Bottom cover progress bar & read cue */}
        <div className="absolute bottom-0 left-0 right-0 p-3 space-y-1.5">
          {progress ? (
            <>
              <div className="flex items-center justify-between text-white text-[11px] font-medium tabular-nums">
                <span>Part {progress.chapterOrder}</span>
                <span className="opacity-85">{computedProgress}%</span>
              </div>
              <div className="h-1 w-full bg-white/25 rounded-full overflow-hidden">
                <div
                  className="h-full bg-white transition-all duration-500"
                  style={{ width: `${computedProgress}%` }}
                />
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between text-white/90 text-[11px] font-medium">
              <span>{totalChapters > 0 ? `${totalChapters} ${totalChapters === 1 ? 'part' : 'parts'}` : 'Story'}</span>
              {isSavedOffline && <span className="text-emerald-300">Saved</span>}
            </div>
          )}
        </div>
      </div>

      {/* Unboxed editorial metadata below card */}
      <div className="mt-2.5 px-0.5 flex items-start justify-between gap-1">
        <div className="min-w-0 flex-1 space-y-0.5">
          <h3 className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors line-clamp-1 leading-snug">
            {story.title}
          </h3>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums truncate">
            {story.author?.username && <span className="truncate">@{story.author.username}</span>}
            {story.author?.username && story.status && <span aria-hidden="true">·</span>}
            {story.status && <span className="shrink-0">{story.status}</span>}
          </div>
        </div>

        {!isOffline && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                onClick={(e) => e.stopPropagation()}
                aria-label={`Actions for ${story.title}`}
                className="h-9 w-9 -mr-1.5 -mt-0.5 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors shrink-0"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()} className="w-48 rounded-xl">
              {targetChapterId && (
                <DropdownMenuItem onClick={handleDirectRead} className="gap-2 cursor-pointer">
                  <BookOpen className="h-4 w-4" />
                  <span>{progress ? `Continue Part ${progress.chapterOrder}` : 'Start Reading'}</span>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => onOpen(story.id)} className="gap-2 cursor-pointer">
                <Info className="h-4 w-4" />
                <span>Story Details</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleToggleOfflineSave()} className="gap-2 cursor-pointer">
                {isSavedOffline ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <span>Remove Offline Copy</span>
                  </>
                ) : (
                  <>
                    <DownloadCloud className="h-4 w-4" />
                    <span>Save Offline</span>
                  </>
                )}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={handleRemoveFromLibrary}
                className="gap-2 text-destructive focus:text-destructive cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                <span>Remove from Library</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}
