'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Check, List } from 'lucide-react';
import type { Story } from '@/types';
import { db } from '@/lib/firebase';
import { cn } from '@/lib/utils';
import { useStoryPreview } from '@/context/StoryPreviewProvider';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import BookCoverImage from '@/components/shared/BookCoverImage';

interface StorySeriesSectionProps {
  story: Story;
  isOffline?: boolean;
  variant?: 'drawer' | 'page';
}

export default function StorySeriesSection({
  story,
  isOffline = false,
  variant = 'drawer',
}: StorySeriesSectionProps) {
  const { onOpen } = useStoryPreview();
  const { config: cfg, aspectRatioCss, shadowClass } = useHomepageDisplay();
  const [authorStories, setAuthorStories] = useState<Story[]>([]);

  const trimmedSeriesName = story.seriesName?.trim() || '';
  const seriesKey = trimmedSeriesName.toLowerCase();
  const authorId = story.author?.id;

  useEffect(() => {
    if (!trimmedSeriesName || !authorId || isOffline || !db) {
      setAuthorStories([]);
      return;
    }

    const q = query(collection(db, 'stories'), where('author.id', '==', authorId));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const docs = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        })) as Story[];
        setAuthorStories(docs);
      },
      () => {
        setAuthorStories([]);
      }
    );

    return () => unsubscribe();
  }, [trimmedSeriesName, authorId, isOffline]);

  const seriesBooks = useMemo(() => {
    if (!trimmedSeriesName) return [];
    const matching = authorStories.filter((item) => {
      if (!item.seriesName) return false;
      if (item.seriesName.trim().toLowerCase() !== seriesKey) return false;
      return item.visibility === 'Public' && item.status !== 'Draft';
    });

    if (
      matching.length === 0 &&
      story.visibility === 'Public' &&
      story.status !== 'Draft'
    ) {
      return [story];
    }

    return [...matching].sort((a, b) => {
      const orderA =
        typeof a.seriesOrder === 'number' && a.seriesOrder > 0
          ? a.seriesOrder
          : Number.MAX_SAFE_INTEGER;
      const orderB =
        typeof b.seriesOrder === 'number' && b.seriesOrder > 0
          ? b.seriesOrder
          : Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) return orderA - orderB;
      return (a.title || '').localeCompare(b.title || '');
    });
  }, [authorStories, seriesKey, trimmedSeriesName, story]);

  if (!trimmedSeriesName || seriesBooks.length === 0) {
    return null;
  }

  return (
    <section
      className="space-y-3 border-t border-border/40 pt-5"
      aria-label="Book series"
    >
      <div className="space-y-0.5 min-w-0">
        <p className="text-xs sm:text-sm text-muted-foreground font-normal leading-none">
          Series
        </p>
        <h2 className="text-lg sm:text-xl font-headline font-bold text-foreground tracking-tight leading-snug truncate">
          {trimmedSeriesName}
        </h2>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
        {seriesBooks.map((book, idx) => {
          const isCurrent = book.id === story.id;
          const bookOrder =
            typeof book.seriesOrder === 'number' && book.seriesOrder > 0
              ? book.seriesOrder
              : idx + 1;
          const entryLabel = book.seriesLabel?.trim() || `Book ${bookOrder}`;
          const publishedParts =
            book.chapters?.filter(
              (ch) => ch.status === 'Published' || ch.accessType === 'premium'
            ).length || 0;

          const cardInner = (
            <div className="w-[118px] sm:w-[132px] shrink-0 group flex flex-col text-left">
              <div
                style={{
                  aspectRatio: aspectRatioCss,
                  borderRadius: `${Math.min(cfg.cardRadius, 12)}px`,
                }}
                className={cn(
                  'relative w-full overflow-hidden bg-muted transition-all duration-300',
                  shadowClass,
                  cfg.cardBorder && 'border border-border/40',
                  !isCurrent && 'group-hover:shadow-lg group-hover:-translate-y-0.5'
                )}
              >
                <BookCoverImage
                  src={book.coverImageUrl}
                  alt={book.title}
                  showFallbackTitle
                  imgClassName={!isCurrent ? 'group-hover:scale-[1.03]' : undefined}
                />

                {isCurrent && (
                  <div className="absolute inset-0 z-20 bg-black/50 flex flex-col items-center justify-center p-2 text-center select-none pointer-events-none">
                    <div className="h-10 w-10 rounded-full bg-zinc-900/90 border border-white/15 text-white flex items-center justify-center shadow-lg">
                      <Check className="h-5 w-5 stroke-[2.5]" />
                    </div>
                    <span className="mt-2 text-xs sm:text-[13px] font-semibold text-white tracking-tight drop-shadow-sm">
                      Current read
                    </span>
                  </div>
                )}
              </div>

              <p
                className={cn(
                  'mt-2 text-xs sm:text-sm font-medium leading-snug truncate transition-colors',
                  isCurrent ? 'text-foreground' : 'text-foreground group-hover:text-primary'
                )}
              >
                {entryLabel}
              </p>

              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] sm:text-xs text-muted-foreground tabular-nums leading-tight">
                <List className="h-3.5 w-3.5 shrink-0 opacity-80" />
                <span>
                  {publishedParts} {publishedParts === 1 ? 'part' : 'parts'}
                </span>
              </div>
            </div>
          );

          if (isCurrent) {
            return (
              <div key={book.id} aria-current="true" className="shrink-0">
                {cardInner}
              </div>
            );
          }

          if (variant === 'drawer') {
            return (
              <button
                key={book.id}
                type="button"
                onClick={() => onOpen(book.id)}
                className="shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl"
              >
                {cardInner}
              </button>
            );
          }

          return (
            <Link
              key={book.id}
              href={`/stories/${book.id}`}
              className="shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl"
            >
              {cardInner}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
