'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { BookOpen, BookmarkPlus, BookmarkCheck, ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react';
import type { ReadingListItem, Story } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { cn } from '@/lib/utils';
import { db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { getOfflineStory, getReadingProgress, resolveTargetChapterId } from '@/lib/offline-db';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import { optimizeCloudinaryUrl } from '@/lib/cloudinary';

export type SpotlightStory = Pick<
  Story,
  'id' | 'title' | 'coverImageUrl' | 'status' | 'author'
> &
  Partial<Pick<Story, 'genre' | 'summary' | 'chapters' | 'lastUpdated' | 'views'>> & {
    rating?: number;
    dataAiHint?: string;
  };

interface StorySpotlightOverlayProps {
  isOpen: boolean;
  stories: SpotlightStory[];
  initialIndex: number;
  onClose: () => void;
}

/**
 * Lightweight compositor-safe cover renderer tailored for smooth 60/120fps sliding.
 * Avoids expensive animated CSS blur layers inside moving carousel items while preserving full uncropped cover edges.
 */
function SpotlightCoverCard({
  src,
  alt,
  eager,
}: {
  src?: string | null;
  alt: string;
  eager: boolean;
}) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  const validSrc = !hasError && src && src.trim().length > 0 ? src.trim() : null;
  const coverSrc = validSrc ? optimizeCloudinaryUrl(validSrc, { width: 560, quality: 'auto:good' }) : null;

  if (!validSrc || !coverSrc) {
    return (
      <div className="relative w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center bg-zinc-900 text-zinc-400 select-none">
        <BookOpen className="h-7 w-7 opacity-50" />
        <span className="text-xs font-medium line-clamp-2 leading-tight">{alt}</span>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden rounded-[inherit] bg-zinc-950 flex items-center justify-center">
      <img
        src={coverSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
        onError={() => setHasError(true)}
        className="w-full h-full object-contain pointer-events-none select-none"
      />
    </div>
  );
}

export default function StorySpotlightOverlay({
  isOpen,
  stories,
  initialIndex,
  onClose,
}: StorySpotlightOverlayProps) {
  const router = useRouter();
  const { user, addToLibrary } = useAuth();
  const { toast } = useToast();
  const { config: cfg, aspectRatioCss } = useHomepageDisplay();
  const isOnline = useOnlineStatus();

  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(initialIndex);
  const [cardWidth, setCardWidth] = useState(248);
  const [containerWidth, setContainerWidth] = useState(0);
  const [enableTrackTransition, setEnableTrackTransition] = useState(false);
  const [isOpeningReader, setIsOpeningReader] = useState(false);
  const [isAddingLibrary, setIsAddingLibrary] = useState(false);

  // Ref-driven drag physics: zero React re-renders per pixel while sliding
  const trackContainerRef = useRef<HTMLDivElement | null>(null);
  const trackInnerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    velocityX: number;
    currentOffset: number;
    lockedAxis: 'none' | 'x' | 'y';
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastTime: 0,
    velocityX: 0,
    currentOffset: 0,
    lockedAxis: 'none',
  });
  const rafIdRef = useRef<number | null>(null);
  const didSwipeRef = useRef(false);

  const cardGap = 20;
  const stepWidth = cardWidth + cardGap;

  const getBaseTranslateX = useCallback(
    (index: number, cWidth: number, cCardWidth: number) => {
      const vw = cWidth || (typeof window !== 'undefined' ? window.innerWidth : 390);
      return vw / 2 - cCardWidth / 2 - index * (cCardWidth + cardGap);
    },
    []
  );

  const applyTrackTransform = useCallback(
    (offsetPx: number, animate: boolean) => {
      const track = trackInnerRef.current;
      if (!track) return;
      const baseX = getBaseTranslateX(selectedIndex, containerWidth, cardWidth);
      track.style.transition = animate
        ? 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)'
        : 'none';
      track.style.transform = `translate3d(${baseX + offsetPx}px, 0, 0)`;
    },
    [selectedIndex, containerWidth, cardWidth, getBaseTranslateX]
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  // Measure actual container width & responsive card width
  useEffect(() => {
    const updateSize = () => {
      const vw = trackContainerRef.current?.clientWidth || window.innerWidth;
      setContainerWidth(vw);
      if (vw < 420) setCardWidth(220);
      else if (vw < 768) setCardWidth(246);
      else setCardWidth(272);
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      const clamped = Math.max(0, Math.min(initialIndex, Math.max(0, stories.length - 1)));
      setEnableTrackTransition(false);
      setSelectedIndex(clamped);
      dragStateRef.current.currentOffset = 0;

      const frame = requestAnimationFrame(() => {
        if (trackContainerRef.current) {
          setContainerWidth(trackContainerRef.current.clientWidth);
        }
        requestAnimationFrame(() => {
          setVisible(true);
          setEnableTrackTransition(true);
        });
      });

      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        cancelAnimationFrame(frame);
        document.body.style.overflow = prevOverflow;
      };
    } else {
      setVisible(false);
      setEnableTrackTransition(false);
    }
  }, [isOpen, initialIndex, stories.length]);

  // Sync transform when selectedIndex or viewport dimensions settle
  useEffect(() => {
    if (!isOpen) return;
    applyTrackTransform(0, enableTrackTransition && !dragStateRef.current.active);
  }, [isOpen, selectedIndex, containerWidth, cardWidth, enableTrackTransition, applyTrackTransform]);

  // Cleanup any pending animation frame on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  const handleClose = useCallback(() => {
    setVisible(false);
    setTimeout(() => {
      onClose();
    }, 180);
  }, [onClose]);

  const goToIndex = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(idx, stories.length - 1));
      setSelectedIndex(clamped);
    },
    [stories.length]
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
      if (e.key === 'ArrowRight') goToIndex(selectedIndex + 1);
      if (e.key === 'ArrowLeft') goToIndex(selectedIndex - 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, selectedIndex, goToIndex, handleClose]);

  if (!mounted || !isOpen || stories.length === 0) return null;

  const activeStory = stories[selectedIndex] || stories[0];
  const isInLibrary = Boolean(user?.readingList?.some((item) => item && item.id === activeStory?.id));

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const now = performance.now();
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: now,
      velocityX: 0,
      currentOffset: 0,
      lockedAxis: 'none',
    };
    didSwipeRef.current = false;
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (drag.lockedAxis === 'none') {
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        drag.lockedAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
        if (drag.lockedAxis === 'x') {
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {}
        }
      }
    }

    if (drag.lockedAxis === 'y') return;
    if (Math.abs(dx) > 6) didSwipeRef.current = true;

    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    drag.velocityX = (e.clientX - drag.lastX) / dt;
    drag.lastX = e.clientX;
    drag.lastTime = now;

    // Gentle rubber-band resistance at carousel edges
    const atStart = selectedIndex === 0 && dx > 0;
    const atEnd = selectedIndex === stories.length - 1 && dx < 0;
    drag.currentOffset = atStart || atEnd ? dx * 0.28 : dx;

    if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
    rafIdRef.current = requestAnimationFrame(() => {
      applyTrackTransform(drag.currentOffset, false);
    });
  };

  const handleTrackPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active) return;

    if (drag.pointerId !== null) {
      try {
        if (e.currentTarget.hasPointerCapture(drag.pointerId)) {
          e.currentTarget.releasePointerCapture(drag.pointerId);
        }
      } catch {}
    }

    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    const offset = drag.currentOffset;
    const velocity = drag.velocityX;
    drag.active = false;
    drag.currentOffset = 0;
    drag.pointerId = null;

    // Fast flick OR drag past 22% of card width advances smoothly
    const distThreshold = cardWidth * 0.22;
    const isFlickLeft = velocity < -0.32 && offset < -18;
    const isFlickRight = velocity > 0.32 && offset > 18;

    let nextIndex = selectedIndex;
    if ((offset < -distThreshold || isFlickLeft) && selectedIndex < stories.length - 1) {
      nextIndex = selectedIndex + 1;
    } else if ((offset > distThreshold || isFlickRight) && selectedIndex > 0) {
      nextIndex = selectedIndex - 1;
    }

    // Even for multi-card high-speed swipe on wide screens
    if (Math.abs(offset) > stepWidth * 1.35) {
      const steps = Math.round(-offset / stepWidth);
      nextIndex = Math.max(0, Math.min(stories.length - 1, selectedIndex + steps));
    }

    if (nextIndex !== selectedIndex) {
      setSelectedIndex(nextIndex);
    } else {
      applyTrackTransform(0, true);
    }
  };

  const handleStartReading = async () => {
    if (!activeStory || isOpeningReader) return;
    setIsOpeningReader(true);
    try {
      const progress = await getReadingProgress(activeStory.id).catch(() => null);
      let fullStory: Story | ReadingListItem | SpotlightStory = activeStory;

      if (!fullStory.chapters || fullStory.chapters.length === 0) {
        const offline = await getOfflineStory(activeStory.id).catch(() => null);
        if (offline) {
          fullStory = offline;
        } else if (isOnline && db) {
          const snap = await getDoc(doc(db, 'stories', activeStory.id));
          if (snap.exists()) {
            fullStory = { id: snap.id, ...snap.data() } as Story;
          }
        }
      }

      const targetChapterId = resolveTargetChapterId(
        { id: fullStory.id, chapters: fullStory.chapters || [] },
        progress
      );

      onClose();
      if (targetChapterId) {
        router.push(`/stories/${activeStory.id}/read/${targetChapterId}`);
      } else {
        router.push(`/stories/${activeStory.id}`);
      }
    } catch {
      onClose();
      router.push(`/stories/${activeStory.id}`);
    } finally {
      setIsOpeningReader(false);
    }
  };

  const handleAddToLibrary = async () => {
    if (!activeStory || isAddingLibrary) return;
    setIsAddingLibrary(true);
    try {
      if (!user) {
        toast({ title: 'Sign in required', description: 'Sign in to save stories to your library.' });
        onClose();
        router.push('/auth/signin');
        return;
      }

      if (!isInLibrary && isOnline && db) {
        let storyToSave: Story = activeStory as Story;
        if (!storyToSave.chapters || storyToSave.chapters.length === 0) {
          const snap = await getDoc(doc(db, 'stories', activeStory.id)).catch(() => null);
          if (snap && snap.exists()) {
            storyToSave = { id: snap.id, ...snap.data() } as Story;
          }
        }
        await addToLibrary(storyToSave);
      }

      onClose();
      router.push('/library');
    } finally {
      setIsAddingLibrary(false);
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={activeStory?.title || 'Story spotlight'}
      className={cn(
        'fixed inset-0 z-[95] flex flex-col items-center justify-center overflow-hidden select-none transition-opacity duration-200 ease-out',
        visible ? 'opacity-100' : 'opacity-0'
      )}
    >
      {/* Static GPU-friendly backdrop scrim (never animates blur radius) */}
      <div
        onClick={handleClose}
        className={cn(
          'absolute inset-0 bg-black/75 backdrop-blur-md transition-opacity duration-200',
          visible ? 'opacity-100' : 'opacity-0'
        )}
      />

      {/* Top Close Button */}
      <button
        type="button"
        onClick={handleClose}
        aria-label="Close spotlight"
        className={cn(
          'absolute top-5 right-5 z-30 h-11 w-11 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white flex items-center justify-center shadow-lg transition-[transform,opacity] duration-200 active:scale-90',
          visible ? 'opacity-100 scale-100' : 'opacity-0 scale-90'
        )}
      >
        <X className="h-5 w-5" />
      </button>

      {/* Main Centered Stage */}
      <div
        className={cn(
          'relative z-20 w-full flex flex-col items-center transition-[transform,opacity] duration-200 ease-out',
          visible ? 'scale-100 translate-y-0 opacity-100' : 'scale-95 translate-y-2 opacity-0'
        )}
      >
        {/* Full-Width Centered Carousel Track */}
        <div
          ref={trackContainerRef}
          className="relative w-full overflow-hidden py-6 touch-pan-y cursor-grab active:cursor-grabbing"
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={handleTrackPointerEnd}
          onPointerCancel={handleTrackPointerEnd}
        >
          <div
            ref={trackInnerRef}
            className="flex items-center will-change-transform"
            style={{
              gap: `${cardGap}px`,
              transform: `translate3d(${getBaseTranslateX(
                selectedIndex,
                containerWidth,
                cardWidth
              )}px, 0, 0)`,
            }}
          >
            {stories.map((story, idx) => {
              const distance = Math.abs(idx - selectedIndex);
              const isFocused = distance === 0;
              const isNear = distance === 1;
              const shouldRenderCover = distance <= 4;

              return (
                <div
                  key={story.id}
                  onClick={() => {
                    if (didSwipeRef.current) return;
                    if (!isFocused) goToIndex(idx);
                  }}
                  style={{ width: `${cardWidth}px` }}
                  className={cn(
                    'shrink-0 transition-[transform,opacity] duration-250 ease-out origin-center will-change-transform',
                    isFocused
                      ? 'scale-100 opacity-100 z-20 cursor-default'
                      : isNear
                      ? 'scale-[0.86] opacity-55 z-10 cursor-pointer hover:opacity-75'
                      : 'scale-[0.76] opacity-25 z-0 cursor-pointer'
                  )}
                >
                  <div
                    style={{
                      aspectRatio: aspectRatioCss,
                      borderRadius: `${cfg.cardRadius}px`,
                    }}
                    className={cn(
                      'relative w-full overflow-hidden bg-zinc-900',
                      isFocused
                        ? 'ring-1 ring-white/30 shadow-[0_24px_48px_-12px_rgba(0,0,0,0.65)]'
                        : 'ring-1 ring-white/10'
                    )}
                  >
                    {shouldRenderCover ? (
                      <SpotlightCoverCard
                        src={story.coverImageUrl}
                        alt={story.title}
                        eager={distance <= 2}
                      />
                    ) : (
                      <div className="w-full h-full bg-zinc-900" />
                    )}
                  </div>
                  <div className="mt-3 text-center space-y-0.5 pointer-events-none px-1">
                    <h3 className="text-sm sm:text-base font-headline font-bold text-white leading-snug line-clamp-1">
                      {story.title}
                    </h3>
                    <div className="flex items-center justify-center gap-1.5 text-xs text-white/80 truncate">
                      {story.author?.username && <span>@{story.author.username}</span>}
                      {story.author?.username && (story.genre || story.status) && (
                        <span aria-hidden="true">·</span>
                      )}
                      {(story.genre || story.status) && (
                        <span className="truncate">{story.genre || story.status}</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Side Navigation Controls */}
          {stories.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => goToIndex(selectedIndex - 1)}
                disabled={selectedIndex === 0}
                aria-label="Previous story"
                className="hidden sm:flex absolute left-6 top-1/2 -translate-y-1/2 z-30 h-11 w-11 rounded-full bg-black/50 hover:bg-black/70 disabled:opacity-25 disabled:pointer-events-none border border-white/20 text-white items-center justify-center shadow-lg transition-transform active:scale-90"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => goToIndex(selectedIndex + 1)}
                disabled={selectedIndex === stories.length - 1}
                aria-label="Next story"
                className="hidden sm:flex absolute right-6 top-1/2 -translate-y-1/2 z-30 h-11 w-11 rounded-full bg-black/50 hover:bg-black/70 disabled:opacity-25 disabled:pointer-events-none border border-white/20 text-white items-center justify-center shadow-lg transition-transform active:scale-90"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}
        </div>

        {/* Two Centered Action Buttons Directly Below Focused Card */}
        <div
          className={cn(
            'mt-2 w-full max-w-[360px] px-4 flex items-center justify-center gap-3 transition-[transform,opacity] duration-200 ease-out',
            visible ? 'translate-y-0 opacity-100 scale-100' : 'translate-y-2 opacity-0 scale-95'
          )}
        >
          <button
            type="button"
            onClick={handleStartReading}
            disabled={isOpeningReader}
            className="flex-1 h-12 px-4 rounded-2xl bg-white hover:bg-zinc-100 active:scale-[0.97] text-zinc-900 font-semibold text-sm shadow-lg flex items-center justify-center gap-2 transition-[transform,background-color] duration-150 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {isOpeningReader ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            ) : (
              <BookOpen className="h-4 w-4 shrink-0" />
            )}
            <span>Start Reading</span>
          </button>

          <button
            type="button"
            onClick={handleAddToLibrary}
            disabled={isAddingLibrary}
            className="flex-1 h-12 px-4 rounded-2xl bg-white/15 hover:bg-white/25 active:scale-[0.97] border border-white/25 text-white font-semibold text-sm shadow-lg flex items-center justify-center gap-2 transition-[transform,background-color] duration-150 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {isAddingLibrary ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            ) : isInLibrary ? (
              <BookmarkCheck className="h-4 w-4 text-white shrink-0" />
            ) : (
              <BookmarkPlus className="h-4 w-4 shrink-0" />
            )}
            <span>{isInLibrary ? 'In Library' : 'Add to Library'}</span>
          </button>
        </div>

        {/* Minimal Carousel Position Indicator */}
        {stories.length > 1 && (
          <div className="mt-5 flex items-center justify-center gap-1.5" aria-label="Story position">
            {stories.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => goToIndex(idx)}
                aria-label={`Focus ${s.title}`}
                className={cn(
                  'h-1.5 rounded-full transition-all duration-200',
                  idx === selectedIndex
                    ? 'w-5 bg-white'
                    : 'w-1.5 bg-white/30 hover:bg-white/55'
                )}
              />
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
