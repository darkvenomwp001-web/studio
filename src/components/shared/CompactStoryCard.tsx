'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import type { Story } from '@/types';
import { useStoryPreview } from '@/context/StoryPreviewProvider';
import { cn } from '@/lib/utils';
import StorySpotlightOverlay, { type SpotlightStory } from '@/components/shared/StorySpotlightOverlay';

interface CompactStoryCardProps {
  story: Pick<Story, 'id' | 'title' | 'coverImageUrl'> &
    Partial<Pick<Story, 'author' | 'status' | 'genre' | 'chapters' | 'lastUpdated'>> & {
      dataAiHint?: string;
    };
  onLongPress?: (story: SpotlightStory) => void;
}

export default function CompactStoryCard({ story, onLongPress }: CompactStoryCardProps) {
  const { onOpen } = useStoryPreview();
  const [isPressing, setIsPressing] = useState(false);
  const [isFallbackSpotlightOpen, setIsFallbackSpotlightOpen] = useState(false);

  const pressFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const didLongPressRef = useRef(false);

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

  const spotlightPayload: SpotlightStory = {
    id: story.id,
    title: story.title,
    coverImageUrl: story.coverImageUrl,
    status: story.status || 'Ongoing',
    author: story.author || { id: '', username: 'author' },
    genre: story.genre,
    chapters: story.chapters,
    lastUpdated: story.lastUpdated,
    dataAiHint: story.dataAiHint,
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
        onLongPress(spotlightPayload);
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
        className={cn(
          'flex-shrink-0 w-32 md:w-40 group cursor-pointer transition-transform duration-200 select-none',
          isPressing ? 'scale-[0.95]' : 'active:scale-95'
        )}
      >
        <div className="aspect-[2/3] relative rounded-xl overflow-hidden shadow-md group-hover:shadow-xl transition-all duration-300 bg-muted border border-border/40">
          <Image
            src={story.coverImageUrl || `https://picsum.photos/seed/${story.id}/512/800`}
            alt={story.title}
            fill
            referrerPolicy="no-referrer"
            draggable={false}
            className="object-cover group-hover:scale-110 transition-transform duration-700 ease-in-out pointer-events-none"
            sizes="(max-width: 768px) 128px, 160px"
            data-ai-hint={story.dataAiHint || 'book cover'}
          />
        </div>
        <p className="mt-2 text-[11px] md:text-sm font-bold text-foreground truncate group-hover:text-primary transition-colors px-0.5 leading-tight">
          {story.title}
        </p>
      </div>

      {!onLongPress && isFallbackSpotlightOpen && (
        <StorySpotlightOverlay
          isOpen={isFallbackSpotlightOpen}
          stories={[spotlightPayload]}
          initialIndex={0}
          onClose={() => setIsFallbackSpotlightOpen(false)}
        />
      )}
    </>
  );
}
