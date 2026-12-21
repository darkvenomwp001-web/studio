'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ReadingListItem } from '@/types';
import { useStoryPreview } from '@/context/StoryPreviewProvider';
import { cn } from '@/lib/utils';
import {
  Check,
  DownloadCloud,
  Loader2,
  MoreVertical,
  BookOpen,
  Info,
  Trash2,
  Star,
  Archive,
  ArchiveRestore,
  FolderPlus,
  NotebookPen,
  WifiOff,
} from 'lucide-react';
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

export interface LibraryStoryTileProps {
  story: ReadingListItem | OfflineStory;
  viewMode: 'grid' | 'list';
  isOffline?: boolean;
  isSavedOffline?: boolean;
  isStarred?: boolean;
  isArchived?: boolean;
  hasShelfNote?: boolean;
  progress?: ReadingProgress | null;
  onOfflineStatusChange?: () => void;
  onToggleStar?: (storyId: string) => void;
  onToggleArchive?: (storyId: string) => void;
  onOpenAddToList?: (story: ReadingListItem | OfflineStory) => void;
  onOpenShelfNote?: (story: ReadingListItem | OfflineStory) => void;
}

export default function LibraryStoryTile({
  story,
  viewMode,
  isOffline = false,
  isSavedOffline = false,
  isStarred = false,
  isArchived = false,
  hasShelfNote = false,
  progress = null,
  onOfflineStatusChange,
  onToggleStar,
  onToggleArchive,
  onOpenAddToList,
  onOpenShelfNote,
}: LibraryStoryTileProps) {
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
          6,
          Math.round(
            ((currentOrder - 1 + (progress.scrollProgress || 0) / 100) / Math.max(1, totalChapters)) * 100
          )
        )
      )
    : 0;

  const handleDirectRead = () => {
    if (isOffline && !isSavedOffline) {
      toast({
        title: 'Unavailable offline',
        description: 'Save this story while online to read it offline.',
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
        title: 'No chapters available',
        description: 'This story does not have saved chapters yet.',
        variant: 'destructive',
      });
    }
  };

  const handleToggleOfflineSave = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (isOffline || isTogglingOffline) return;

    setIsTogglingOffline(true);
    try {
      if (isSavedOffline) {
        await removeOfflineStory(story.id);
        toast({ title: 'Removed from device', description: `"${story.title}" removed from offline storage.` });
      } else {
        await saveStoryOffline(story);
        toast({ title: 'Available offline', description: `"${story.title}" is saved on this device.` });
      }
      onOfflineStatusChange?.();
    } catch {
      toast({
        title: 'Download failed',
        description: 'Could not save this story right now. Check your connection.',
        variant: 'destructive',
      });
    } finally {
      setIsTogglingOffline(false);
    }
  };

  const handleRemoveFromLibrary = async () => {
    if (isOffline) return;
    try {
      await removeFromLibrary(story.id);
      if (isSavedOffline) {
        await removeOfflineStory(story.id).catch(() => {});
      }
      onOfflineStatusChange?.();
      toast({ title: 'Removed from library', description: `"${story.title}" was removed.` });
    } catch {
      toast({ title: 'Could not remove story', variant: 'destructive' });
    }
  };

  const coverUrl = story.coverImageUrl;

  const menuContent = (
    <DropdownMenuContent align="end" className="w-52 rounded-xl">
      <DropdownMenuItem onClick={handleDirectRead} className="gap-2.5 cursor-pointer py-2.5">
        <BookOpen className="h-4 w-4 text-muted-foreground" />
        <span>{progress ? 'Continue Reading' : 'Start Reading'}</span>
      </DropdownMenuItem>
      {!isOffline && (
        <DropdownMenuItem onClick={() => onOpen(story.id)} className="gap-2.5 cursor-pointer py-2.5">
          <Info className="h-4 w-4 text-muted-foreground" />
          <span>Story Details</span>
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        onClick={() => handleToggleOfflineSave()}
        disabled={isOffline || isTogglingOffline}
        className="gap-2.5 cursor-pointer py-2.5"
      >
        {isOffline ? (
          <WifiOff className="h-4 w-4 text-muted-foreground" />
        ) : isSavedOffline ? (
          <Check className="h-4 w-4 text-emerald-500" />
        ) : (
          <DownloadCloud className="h-4 w-4 text-muted-foreground" />
        )}
        <span>{isSavedOffline ? 'Remove Offline Copy' : 'Make Available Offline'}</span>
      </DropdownMenuItem>

      <DropdownMenuSeparator />

      {onToggleStar && (
        <DropdownMenuItem onClick={() => onToggleStar(story.id)} className="gap-2.5 cursor-pointer py-2.5">
          <Star className={cn('h-4 w-4', isStarred ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground')} />
          <span>{isStarred ? 'Remove Star' : 'Star to Saved Stories'}</span>
        </DropdownMenuItem>
      )}
      {onOpenAddToList && (
        <DropdownMenuItem onClick={() => onOpenAddToList(story)} className="gap-2.5 cursor-pointer py-2.5">
          <FolderPlus className="h-4 w-4 text-muted-foreground" />
          <span>Add to Reading List</span>
        </DropdownMenuItem>
      )}
      {onOpenShelfNote && (
        <DropdownMenuItem onClick={() => onOpenShelfNote(story)} className="gap-2.5 cursor-pointer py-2.5">
          <NotebookPen className="h-4 w-4 text-muted-foreground" />
          <span>{hasShelfNote ? 'Edit Shelf Note' : 'Add Shelf Note'}</span>
        </DropdownMenuItem>
      )}

      <DropdownMenuSeparator />

      {onToggleArchive && (
        <DropdownMenuItem onClick={() => onToggleArchive(story.id)} className="gap-2.5 cursor-pointer py-2.5">
          {isArchived ? (
            <ArchiveRestore className="h-4 w-4 text-muted-foreground" />
          ) : (
            <Archive className="h-4 w-4 text-muted-foreground" />
          )}
          <span>{isArchived ? 'Move to Current Reads' : 'Move to Archive'}</span>
        </DropdownMenuItem>
      )}

      {!isOffline && (
        <DropdownMenuItem
          onClick={handleRemoveFromLibrary}
          className="gap-2.5 cursor-pointer py-2.5 text-destructive focus:text-destructive"
        >
          <Trash2 className="h-4 w-4" />
          <span>Remove from Library</span>
        </DropdownMenuItem>
      )}
    </DropdownMenuContent>
  );

  if (viewMode === 'list') {
    return (
      <div
        onClick={handleDirectRead}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleDirectRead();
          }
        }}
        className="group flex items-center gap-3.5 p-2.5 rounded-xl bg-card/60 hover:bg-card border border-border/40 transition-colors cursor-pointer"
      >
        <div className="relative w-14 aspect-[2/3] shrink-0 rounded-lg overflow-hidden bg-muted shadow-sm">
          {coverUrl && !imageError ? (
            <img
              src={coverUrl}
              alt={story.title}
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={() => setImageError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-muted text-muted-foreground">
              <BookOpen className="h-5 w-5" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <h3 className="font-semibold text-sm sm:text-base text-foreground line-clamp-1">
            {story.title}
          </h3>
          <p className="text-xs text-muted-foreground line-clamp-1 tabular-nums">
            {story.author?.username ? `@${story.author.username}` : 'Unknown author'}
            {totalChapters > 0 && ` · ${totalChapters} ${totalChapters === 1 ? 'part' : 'parts'}`}
            {story.status && ` · ${story.status}`}
            {hasShelfNote && ' · Noted'}
          </p>
          <div className="flex items-center gap-2 max-w-[200px]">
            <div className="h-[3px] flex-1 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-300"
                style={{ width: `${computedProgress}%` }}
              />
            </div>
            {computedProgress > 0 && (
              <span className="text-[11px] text-muted-foreground tabular-nums">{computedProgress}%</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
          {onToggleStar && (
            <button
              type="button"
              onClick={() => onToggleStar(story.id)}
              aria-label={isStarred ? 'Remove star' : 'Star story'}
              className="h-10 w-10 rounded-full flex items-center justify-center hover:bg-muted transition-colors"
            >
              <Star
                className={cn(
                  'h-[18px] w-[18px] transition-colors',
                  isStarred ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground'
                )}
              />
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleOfflineSave}
            disabled={isOffline || isTogglingOffline}
            aria-label={isSavedOffline ? 'Saved offline' : 'Save for offline'}
            className="h-10 w-10 rounded-full flex items-center justify-center hover:bg-muted transition-colors disabled:opacity-60"
          >
            {isTogglingOffline ? (
              <Loader2 className="h-[18px] w-[18px] animate-spin text-muted-foreground" />
            ) : isSavedOffline ? (
              <Check className="h-[18px] w-[18px] text-foreground" strokeWidth={2.4} />
            ) : (
              <DownloadCloud className="h-[18px] w-[18px] text-muted-foreground" />
            )}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="More options"
                className="h-10 w-10 rounded-full flex items-center justify-center hover:bg-muted transition-colors text-muted-foreground"
              >
                <MoreVertical className="h-[18px] w-[18px]" />
              </button>
            </DropdownMenuTrigger>
            {menuContent}
          </DropdownMenu>
        </div>
      </div>
    );
  }

  return (
    <article className="group flex flex-col min-w-0">
      <div
        onClick={handleDirectRead}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleDirectRead();
          }
        }}
        className="relative aspect-[2/3] w-full rounded-lg overflow-hidden bg-muted cursor-pointer shadow-sm ring-1 ring-border/30"
      >
        {coverUrl && !imageError ? (
          <img
            src={coverUrl}
            alt={story.title}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setImageError(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-2 text-center bg-muted text-muted-foreground">
            <BookOpen className="h-6 w-6 opacity-60" />
            <span className="text-[11px] font-medium line-clamp-2 leading-tight">{story.title}</span>
          </div>
        )}

        <div
          className="absolute inset-x-1 top-1 flex items-start justify-between pointer-events-none"
          onClick={(e) => e.stopPropagation()}
        >
          {onToggleStar ? (
            <button
              type="button"
              onClick={() => onToggleStar(story.id)}
              aria-label={isStarred ? 'Remove star' : 'Star story'}
              className={cn(
                'pointer-events-auto h-7 w-7 rounded-full flex items-center justify-center transition-all',
                isStarred
                  ? 'bg-black/65 text-amber-400 backdrop-blur-sm opacity-100'
                  : 'bg-black/45 text-white/90 backdrop-blur-sm opacity-0 group-hover:opacity-100 focus:opacity-100'
              )}
            >
              <Star className={cn('h-3.5 w-3.5', isStarred && 'fill-amber-400')} />
            </button>
          ) : (
            <span />
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Options for ${story.title}`}
                className="pointer-events-auto h-7 w-7 rounded-full bg-black/45 hover:bg-black/70 text-white backdrop-blur-sm flex items-center justify-center transition-opacity"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            {menuContent}
          </DropdownMenu>
        </div>
      </div>

      <div className="flex items-center gap-2 mt-2">
        <div className="h-[3px] flex-1 rounded-full bg-muted-foreground/25 overflow-hidden">
          <div
            className={cn(
              'h-full rounded-full transition-all duration-300',
              computedProgress > 0 ? 'bg-primary' : 'bg-transparent'
            )}
            style={{ width: `${computedProgress}%` }}
          />
        </div>
        <button
          type="button"
          onClick={handleToggleOfflineSave}
          disabled={isOffline || isTogglingOffline}
          aria-label={isSavedOffline ? 'Available offline' : 'Download for offline reading'}
          title={isSavedOffline ? 'Available offline (tap to remove)' : 'Save offline'}
          className="h-6 w-6 -mr-1 shrink-0 rounded-full flex items-center justify-center hover:bg-muted transition-colors disabled:opacity-70"
        >
          {isTogglingOffline ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
          ) : isSavedOffline ? (
            <Check className="h-[17px] w-[17px] text-foreground" strokeWidth={2.5} />
          ) : (
            <DownloadCloud className="h-4 w-4 text-muted-foreground/80 hover:text-foreground" />
          )}
        </button>
      </div>

      <button
        type="button"
        onClick={handleDirectRead}
        className="mt-1 text-left text-[13px] sm:text-sm font-medium leading-snug text-foreground line-clamp-2 hover:text-primary transition-colors"
      >
        {story.title}
      </button>
    </article>
  );
}
