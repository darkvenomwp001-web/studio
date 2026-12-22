'use client';

import { useRef, useState } from 'react';
import type { Story, HomepageDisplayConfig } from '@/types';
import { Eye, Star } from 'lucide-react';
import { cn, formatCompactNumber } from '@/lib/utils';
import { useStoryPreview } from '@/context/StoryPreviewProvider';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import StorySpotlightOverlay, { type SpotlightStory } from '@/components/shared/StorySpotlightOverlay';
import BookCoverImage from '@/components/shared/BookCoverImage';
import {
  getAspectRatioCss,
  getCardShadowClass,
} from '@/lib/homepage-display';

interface StoryCardProps {
  story: Pick<Story, 'id' | 'title' | 'author' | 'coverImageUrl' | 'status' | 'summary' | 'tags' | 'views' | 'genre'> &
    Partial<Pick<Story, 'chapters' | 'lastUpdated' | 'seriesName' | 'seriesOrder' | 'seriesLabel'>> & {
      rating?: number;
      dataAiHint?: string;
    };
  onLongPress?: (story: SpotlightStory) => void;
  displayConfig?: HomepageDisplayConfig;
  fullWidth?: boolean;
}

export default function StoryCard({ story, onLongPress, displayConfig, fullWidth = false }: StoryCardProps) {
  const { onOpen } = useStoryPreview();
  const [isPressing, setIsPressing] = useState(false);
  const [isFallbackSpotlightOpen, setIsFallbackSpotlightOpen] = useState(false);

  const pressFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const didLongPressRef = useRef(false);

  const { config: globalConfig } = useHomepageDisplay();
  const cfg = displayConfig || globalConfig;
  const shadowClass = getCardShadowClass(cfg.cardShadow);
  const aspectRatioCss = getAspectRatioCss(cfg.cardAspectRatio);

  const clearTimers = () => {
    if (pressFeedbackTimerRef.current) {
      clearTimeout(pressFeedbackTimerRef.current);
      pressFeedbackTimerRef.current = null;
    }
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    setIsPressing(false);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    didLongPressRef.current = false;
    startPosRef.current = { x: e.clientX, y: e.clientY };

    pressFeedbackTimerRef.current = setTimeout(() => {
      setIsPressing(true);
    }, 100);

    longPressTimerRef.current = setTimeout(() => {
      didLongPressRef.current = true;
      setIsPressing(false);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(14);
        } catch {
          // ignore
        }
      }
      if (onLongPress) {
        onLongPress(story);
      } else {
        setIsFallbackSpotlightOpen(true);
      }
    }, 360);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!startPosRef.current) return;
    const dx = e.clientX - startPosRef.current.x;
    const dy = e.clientY - startPosRef.current.y;
    if (Math.hypot(dx, dy) > 10) {
      clearTimers();
      startPosRef.current = null;
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    if (didLongPressRef.current) {
      didLongPressRef.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    onOpen(story.id);
  };

  return (
    <>
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={clearTimers}
        onPointerCancel={clearTimers}
        onPointerLeave={clearTimers}
        onContextMenu={(e) => e.preventDefault()}
        onClick={handleClick}
        style={
          fullWidth
            ? undefined
            : ({
                ['--card-w-mobile' as string]: `${cfg.cardWidthMobile}px`,
                ['--card-w-desktop' as string]: `${cfg.cardWidthDesktop}px`,
              } as React.CSSProperties)
        }
        className={cn(
          'group cursor-pointer flex flex-col space-y-1.5 animate-in fade-in duration-500 select-none transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]',
          fullWidth
            ? 'w-full'
            : 'flex-shrink-0 w-[var(--card-w-mobile)] md:w-[var(--card-w-desktop)]',
          isPressing && 'scale-[0.94]'
        )}
      >
        <div
          style={{
            aspectRatio: aspectRatioCss,
            borderRadius: `${cfg.cardRadius}px`,
          }}
          className={cn(
            'relative w-full overflow-hidden transition-all duration-500 group-hover:shadow-xl group-hover:shadow-primary/20 group-hover:-translate-y-1 bg-muted',
            shadowClass,
            cfg.cardBorder && 'border border-border/40'
          )}
        >
          <BookCoverImage
            src={story.coverImageUrl}
            alt={story.title}
            showFallbackTitle
            imgClassName="group-hover:scale-[1.03]"
          />

          <div className="absolute inset-0 z-20 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col justify-end p-1.5 md:p-2 pointer-events-none">
            <div className="flex items-center justify-between text-white text-[8px] md:text-[9px] font-black tracking-tighter">
              <span className="flex items-center gap-0.5">
                <Eye className="h-2.5 w-2.5" /> {formatCompactNumber(story.views || 0)}
              </span>
              <span className="flex items-center gap-0.5 text-yellow-400">
                <Star className="h-2.5 w-2.5 fill-yellow-400" /> {story.rating?.toFixed(1) || '4.8'}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-1 px-0.5 pt-0.5">
          <h3 className="font-headline font-semibold text-[11px] md:text-xs leading-snug line-clamp-1 group-hover:text-primary transition-colors">
            {story.title}
          </h3>
          {cfg.showCardMeta && (
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1 min-w-0">
                <span className="inline-flex items-center rounded-[4px] bg-muted px-1.5 py-0.5 text-[9px] font-medium text-muted-foreground lowercase truncate max-w-full leading-none">
                  {(story.genre || 'story').replace(/\s+/g, '')}
                </span>
                {story.seriesName && (story.seriesLabel?.trim() || (typeof story.seriesOrder === 'number' && story.seriesOrder > 0)) && (
                  <span className="inline-flex items-center rounded-[4px] bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold text-primary shrink-0 leading-none tabular-nums">
                    {story.seriesLabel?.trim() || `Book ${story.seriesOrder}`}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-1 text-[10px] text-muted-foreground tabular-nums leading-none">
                <span className="flex items-center gap-1 shrink-0">
                  <Eye className="h-3 w-3 opacity-75" />
                  {formatCompactNumber(story.views || 0)}
                </span>
                <span className="truncate opacity-75">@{story.author?.username || 'author'}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {!onLongPress && isFallbackSpotlightOpen && (
        <StorySpotlightOverlay
          isOpen={isFallbackSpotlightOpen}
          stories={[story]}
          initialIndex={0}
          onClose={() => setIsFallbackSpotlightOpen(false)}
        />
      )}
    </>
  );
}
