'use client';

import NextImage from 'next/image';
import { useRef, useState } from 'react';
import type { Story, HomepageDisplayConfig } from '@/types';
import { Eye, Star } from 'lucide-react';
import { cn, formatCompactNumber } from '@/lib/utils';
import { useStoryPreview } from '@/context/StoryPreviewProvider';
import StorySpotlightOverlay, { type SpotlightStory } from '@/components/shared/StorySpotlightOverlay';
import {
  DEFAULT_HOMEPAGE_DISPLAY_CONFIG,
  getAspectRatioCss,
  getCardShadowClass,
} from '@/lib/homepage-display';

interface StoryCardProps {
  story: Pick<Story, 'id' | 'title' | 'author' | 'coverImageUrl' | 'status' | 'summary' | 'tags' | 'views' | 'genre'> &
    Partial<Pick<Story, 'chapters' | 'lastUpdated'>> & {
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

  const cfg = displayConfig || DEFAULT_HOMEPAGE_DISPLAY_CONFIG;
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
    }, 420);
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
          'group cursor-pointer flex flex-col space-y-1.5 animate-in fade-in duration-500 select-none transition-transform duration-200',
          fullWidth
            ? 'w-full'
            : 'flex-shrink-0 w-[var(--card-w-mobile)] md:w-[var(--card-w-desktop)]',
          isPressing && 'scale-[0.95]'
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
          <NextImage
            src={story.coverImageUrl || `https://picsum.photos/seed/${story.id}/512/800`}
            alt={story.title}
            fill
            referrerPolicy="no-referrer"
            draggable={false}
            className="object-cover transition-transform duration-700 ease-out group-hover:scale-110 pointer-events-none"
            sizes="(max-width: 640px) 33vw, (max-width: 1024px) 25vw, 20vw"
            data-ai-hint={story.dataAiHint || 'book cover art'}
          />

          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col justify-end p-1.5 md:p-2">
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

        <div className="space-y-0.5 px-0.5">
          <h3 className="font-headline font-bold text-[10px] md:text-xs leading-tight line-clamp-2 group-hover:text-primary transition-colors">
            {story.title}
          </h3>
          {cfg.showCardMeta && (
            <>
              <p className="text-[9px] md:text-[10px] text-muted-foreground font-bold truncate uppercase tracking-tighter opacity-80">
                @{story.author?.username || 'author'}
              </p>

              <div className="flex items-center gap-1 pt-0.5 opacity-60">
                <span className="text-[7px] md:text-[8px] font-black uppercase tracking-widest text-accent truncate max-w-[50%]">
                  {story.genre || 'Story'}
                </span>
                <span className="w-0.5 h-0.5 rounded-full bg-muted-foreground/30"></span>
                <span
                  className={cn(
                    'text-[7px] md:text-[8px] font-black uppercase tracking-widest',
                    story.status === 'Completed' ? 'text-green-500' : 'text-primary'
                  )}
                >
                  {story.status || 'Ongoing'}
                </span>
              </div>
            </>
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
