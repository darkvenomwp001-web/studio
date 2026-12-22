'use client';

import Link from 'next/link';
import type { Story } from '@/types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Eye, Edit2, BookOpen, Star, MoreVertical } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import BookCoverImage from '@/components/shared/BookCoverImage';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';

interface DashboardStoryCardProps {
  story: Story;
}

export default function DashboardStoryCard({ story }: DashboardStoryCardProps) {
  const { user } = useAuth();
  const { config: cfg, aspectRatioCss, shadowClass } = useHomepageDisplay();

  const totalVotes = story.chapters?.reduce((acc, chapter) => acc + (chapter.votes || 0), 0) || 0;

  const getStatusBadgeClasses = (status?: Story['status'], visibility?: Story['visibility']) => {
    if (visibility === 'Private' || visibility === 'Unlisted') {
      return 'bg-yellow-100/90 text-yellow-900 border-yellow-300 dark:bg-yellow-900/70 dark:text-yellow-200 dark:border-yellow-700';
    }
    switch (status) {
      case 'Completed':
        return 'bg-green-100/90 text-green-900 border-green-300 dark:bg-green-900/70 dark:text-green-200 dark:border-green-700';
      case 'Ongoing':
        return 'bg-blue-100/90 text-blue-900 border-blue-300 dark:bg-blue-900/70 dark:text-blue-200 dark:border-blue-700';
      case 'Draft':
        return 'bg-gray-100/90 text-gray-900 border-gray-300 dark:bg-zinc-900/80 dark:text-gray-200 dark:border-zinc-700';
      default:
        return 'bg-muted/90 text-muted-foreground border-border';
    }
  };

  const displayStatus = story.visibility !== 'Public' ? story.visibility : (story.status || 'Draft');
  const isCollaborator = story.author?.id !== user?.id;

  return (
    <div className="w-full min-w-0 group">
      <div
        style={{
          aspectRatio: aspectRatioCss,
          borderRadius: `${cfg.cardRadius}px`,
        }}
        className={cn(
          'relative w-full overflow-hidden transition-all duration-300 group-hover:shadow-xl bg-muted',
          shadowClass,
          cfg.cardBorder && 'border border-border/40'
        )}
      >
        <Link href={`/stories/${story.id}`} className="block w-full h-full">
          <BookCoverImage
            src={story.coverImageUrl}
            alt={story.title}
            showFallbackTitle
            imgClassName="group-hover:scale-[1.03]"
          />
        </Link>
        <div className="absolute top-1 right-1 z-20 pointer-events-none">
          <Badge variant="outline" className={cn('text-[8px] sm:text-[9px] px-1.5 py-0 capitalize h-fit backdrop-blur-sm', getStatusBadgeClasses(story.status, story.visibility))}>
            {displayStatus}
          </Badge>
        </div>
      </div>

      <div className="mt-1.5 space-y-0.5">
        <div className="flex justify-between items-start gap-0.5">
          <div className="flex-1 min-w-0">
            <Link href={`/write/edit-details?storyId=${story.id}`} className="font-semibold text-[11px] sm:text-xs hover:underline line-clamp-1 leading-snug">
              {story.title}
            </Link>
            {story.seriesName && (story.seriesLabel?.trim() || (typeof story.seriesOrder === 'number' && story.seriesOrder > 0)) && (
              <p className="text-[10px] font-semibold text-primary truncate tabular-nums">
                {story.seriesLabel?.trim() || `Book ${story.seriesOrder}`} · {story.seriesName}
              </p>
            )}
            {isCollaborator && (
              <p className="text-[10px] text-muted-foreground truncate">by @{story.author?.username || 'unknown'}</p>
            )}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-5 w-5 -mr-1 -mt-0.5 flex-shrink-0">
                <MoreVertical className="h-3 w-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <Link href={`/write/edit-details?storyId=${story.id}`} passHref>
                <DropdownMenuItem><Edit2 className="mr-2 h-4 w-4" />Manage</DropdownMenuItem>
              </Link>
              <Link href={`/stories/${story.id}`} passHref>
                <DropdownMenuItem><Eye className="mr-2 h-4 w-4" />View Story</DropdownMenuItem>
              </Link>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="flex items-center text-[10px] text-muted-foreground gap-x-2 gap-y-0.5 flex-wrap tabular-nums">
          <span className="flex items-center gap-0.5" title="Chapters">
            <BookOpen className="h-3 w-3" />
            {story.chapters?.length || 0}
          </span>
          <span className="flex items-center gap-0.5" title="Views">
            <Eye className="h-3 w-3" />
            {(story.views || 0).toLocaleString()}
          </span>
          <span className="flex items-center gap-0.5" title="Votes">
            <Star className="h-3 w-3" />
            {totalVotes.toLocaleString()}
          </span>
        </div>
      </div>
    </div>
  );
}

