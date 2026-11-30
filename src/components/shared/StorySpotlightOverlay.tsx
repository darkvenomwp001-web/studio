'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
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

export default function StorySpotlightOverlay({
  isOpen,
  stories,
  initialIndex,
  onClose,
}: StorySpotlightOverlayProps) {
  const router = useRouter();
  const { user, addToLibrary } = useAuth();
  const { toast } = useToast();
  const isOnline = useOnlineStatus();

  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(initialIndex);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [cardWidth, setCardWidth] = useState(250);
  const [containerWidth, setContainerWidth] = useState(0);
  const [enableTrackTransition, setEnableTrackTransition] = useState(false);
  const [isOpeningReader, setIsOpeningReader] = useState(false);
  const [isAddingLibrary, setIsAddingLibrary] = useState(false);

  const dragStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const trackContainerRef = useRef<HTMLDivElement | null>(null);
  const didSwipeRef = useRef(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Measure actual container width & responsive card width for pixel-perfect centering
  useEffect(() => {
    const updateSize = () => {
      const vw = trackContainerRef.current?.clientWidth || window.innerWidth;
      setContainerWidth(vw);
      if (vw < 420) setCardWidth(224);
      else if (vw < 768) setCardWidth(248);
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
      setDragOffset(0);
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

  const handleClose = useCallback(() => {
    setVisible(false);
    setTimeout(() => {
      onClose();
    }, 260);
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
  const cardGap = 24;
  const stepWidth = cardWidth + cardGap;

  // Touch / pointer swipe physics for centered carousel track
  const handleTrackPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
    didSwipeRef.current = false;
    setIsDragging(true);
  };

  const handleTrackPointerMove = (e: React.PointerEvent) => {
    if (!dragStartRef.current || !isDragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    if (Math.abs(dx) > 6) didSwipeRef.current = true;

    // Rubber-band resistance at carousel ends
    const atStart = selectedIndex === 0 && dx > 0;
    const atEnd = selectedIndex === stories.length - 1 && dx < 0;
    setDragOffset(atStart || atEnd ? dx * 0.3 : dx);
  };

  const handleTrackPointerEnd = () => {
    if (!dragStartRef.current) return;
    const elapsed = Date.now() - dragStartRef.current.time;
    const threshold = elapsed < 260 ? 36 : cardWidth * 0.28;

    if (dragOffset < -threshold && selectedIndex < stories.length - 1) {
      goToIndex(selectedIndex + 1);
    } else if (dragOffset > threshold && selectedIndex > 0) {
      goToIndex(selectedIndex - 1);
    }

    dragStartRef.current = null;
    setIsDragging(false);
    setDragOffset(0);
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

  const activeCoverUrl =
    activeStory?.coverImageUrl || `https://picsum.photos/seed/${activeStory?.id}/512/800`;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={activeStory?.title || 'Story spotlight'}
      className={cn(
        'fixed inset-0 z-[95] flex flex-col items-center justify-center overflow-hidden select-none transition-opacity duration-300 ease-out',
        visible ? 'opacity-100' : 'opacity-0'
      )}
    >
      {/* Rich Frosted Backdrop Blur Layer */}
      <div
        onClick={handleClose}
        className="absolute inset-0 bg-black/[0.72] transition-all duration-300 ease-out"
        style={{
          backdropFilter: visible ? 'blur(30px) saturate(150%)' : 'blur(0px)',
          WebkitBackdropFilter: visible ? 'blur(30px) saturate(150%)' : 'blur(0px)',
        }}
      />

      {/* Cover-matched Ambient Blurred Aura (creates genuine focus-light depth behind the centered story) */}
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[380px] sm:w-[460px] h-[500px] rounded-full overflow-hidden transition-all duration-500 ease-out',
          visible ? 'opacity-50 scale-100' : 'opacity-0 scale-75'
        )}
        style={{ filter: 'blur(90px) saturate(160%)' }}
      >
        <Image
          src={activeCoverUrl}
          alt=""
          fill
          referrerPolicy="no-referrer"
          className="object-cover"
          sizes="460px"
        />
      </div>

      {/* Crisp Central Spotlight Halo */}
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2 w-[260px] h-[360px] rounded-full bg-white/[0.14] transition-all duration-500 ease-out',
          visible ? 'opacity-100 scale-100' : 'opacity-0 scale-75'
        )}
        style={{ filter: 'blur(65px)' }}
      />

      {/* Top Close Button */}
      <button
        type="button"
        onClick={handleClose}
        aria-label="Close spotlight"
        className={cn(
          'absolute top-5 right-5 z-30 h-11 w-11 rounded-full bg-white/[0.14] hover:bg-white/[0.24] border border-white/25 text-white flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_8px_24px_rgba(0,0,0,0.4)] transition-all duration-200 active:scale-90',
          visible ? 'opacity-100 scale-100' : 'opacity-0 scale-90'
        )}
        style={{
          backdropFilter: 'blur(20px) saturate(160%)',
          WebkitBackdropFilter: 'blur(20px) saturate(160%)',
        }}
      >
        <X className="h-5 w-5" />
      </button>

      {/* Main Centered Stage */}
      <div
        className={cn(
          'relative z-20 w-full flex flex-col items-center transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
          visible ? 'scale-100 translate-y-0 opacity-100' : 'scale-[0.86] translate-y-6 opacity-0'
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
            className={cn(
              'flex items-center will-change-transform',
              enableTrackTransition &&
                !isDragging &&
                'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
            )}
            style={{
              gap: `${cardGap}px`,
              transform: `translate3d(${
                (containerWidth || (typeof window !== 'undefined' ? window.innerWidth : 390)) / 2 -
                cardWidth / 2 -
                selectedIndex * stepWidth +
                dragOffset
              }px, 0, 0)`,
            }}
          >
            {stories.map((story, idx) => {
              const distance = idx - selectedIndex;
              const isFocused = distance === 0;
              const isNear = Math.abs(distance) === 1;

              return (
                <div
                  key={story.id}
                  onClick={() => {
                    if (didSwipeRef.current) return;
                    if (!isFocused) goToIndex(idx);
                  }}
                  style={{ width: `${cardWidth}px` }}
                  className={cn(
                    'shrink-0 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center',
                    isFocused
                      ? 'scale-100 opacity-100 z-20 cursor-default'
                      : isNear
                      ? 'scale-[0.84] opacity-45 blur-[1.5px] z-10 cursor-pointer hover:opacity-65'
                      : 'scale-[0.76] opacity-20 blur-[2.5px] z-0 cursor-pointer'
                  )}
                >
                  <div
                    className={cn(
                      'relative aspect-[2/3] w-full rounded-[1.35rem] overflow-hidden bg-zinc-900 transition-all duration-300',
                      isFocused
                        ? 'ring-1 ring-white/40 shadow-[0_30px_80px_rgba(0,0,0,0.85),0_0_55px_rgba(255,255,255,0.2)]'
                        : 'ring-1 ring-white/10 shadow-xl'
                    )}
                  >
                    <Image
                      src={story.coverImageUrl || `https://picsum.photos/seed/${story.id}/512/800`}
                      alt={story.title}
                      fill
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="object-cover pointer-events-none"
                      sizes="280px"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-white/[0.06] pointer-events-none" />

                    {/* Focused Card Specular Top Rim & Title Overlay */}
                    <div className="absolute bottom-0 left-0 right-0 p-4 text-left space-y-1 pointer-events-none">
                      <h3 className="text-base sm:text-lg font-headline font-bold text-white leading-snug line-clamp-2 drop-shadow">
                        {story.title}
                      </h3>
                      <div className="flex items-center gap-1.5 text-xs text-white/80 truncate">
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
                className="hidden sm:flex absolute left-6 top-1/2 -translate-y-1/2 z-30 h-11 w-11 rounded-full bg-white/[0.14] hover:bg-white/[0.24] disabled:opacity-25 disabled:pointer-events-none border border-white/25 text-white items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_8px_24px_rgba(0,0,0,0.4)] transition-all active:scale-90"
                style={{
                  backdropFilter: 'blur(20px) saturate(160%)',
                  WebkitBackdropFilter: 'blur(20px) saturate(160%)',
                }}
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => goToIndex(selectedIndex + 1)}
                disabled={selectedIndex === stories.length - 1}
                aria-label="Next story"
                className="hidden sm:flex absolute right-6 top-1/2 -translate-y-1/2 z-30 h-11 w-11 rounded-full bg-white/[0.14] hover:bg-white/[0.24] disabled:opacity-25 disabled:pointer-events-none border border-white/25 text-white items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_8px_24px_rgba(0,0,0,0.4)] transition-all active:scale-90"
                style={{
                  backdropFilter: 'blur(20px) saturate(160%)',
                  WebkitBackdropFilter: 'blur(20px) saturate(160%)',
                }}
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}
        </div>

        {/* Two Centered Frosted Glassmorphism Action Buttons Directly Below Focused Card */}
        <div
          className={cn(
            'mt-2 w-full max-w-[360px] px-4 flex items-center justify-center gap-3 transition-all duration-300 delay-75 ease-[cubic-bezier(0.22,1,0.36,1)]',
            visible ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'
          )}
        >
          <button
            type="button"
            onClick={handleStartReading}
            disabled={isOpeningReader}
            className="flex-1 h-12 px-4 rounded-2xl bg-white/[0.24] hover:bg-white/[0.34] active:scale-[0.96] border border-white/40 text-white font-semibold text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_14px_34px_rgba(0,0,0,0.45)] flex items-center justify-center gap-2 transition-all duration-200 whitespace-nowrap shrink-0 disabled:opacity-60"
            style={{
              backdropFilter: 'blur(22px) saturate(180%)',
              WebkitBackdropFilter: 'blur(22px) saturate(180%)',
            }}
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
            className="flex-1 h-12 px-4 rounded-2xl bg-white/[0.13] hover:bg-white/[0.22] active:scale-[0.96] border border-white/25 text-white font-semibold text-sm shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_14px_34px_rgba(0,0,0,0.45)] flex items-center justify-center gap-2 transition-all duration-200 whitespace-nowrap shrink-0 disabled:opacity-60"
            style={{
              backdropFilter: 'blur(22px) saturate(180%)',
              WebkitBackdropFilter: 'blur(22px) saturate(180%)',
            }}
          >
            {isAddingLibrary ? (
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            ) : isInLibrary ? (
              <BookmarkCheck className="h-4 w-4 text-emerald-300 shrink-0" />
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
                  'h-1.5 rounded-full transition-all duration-300',
                  idx === selectedIndex
                    ? 'w-5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.7)]'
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
