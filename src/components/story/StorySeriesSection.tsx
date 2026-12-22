'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Layers } from 'lucide-react';
import type { Story } from '@/types';
import { db } from '@/lib/firebase';
import { cn, formatCompactNumber } from '@/lib/utils';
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
      const orderA = typeof a.seriesOrder === 'number' && a.seriesOrder > 0 ? a.seriesOrder : Number.MAX_SAFE_INTEGER;
      const orderB = typeof b.seriesOrder === 'number' && b.seriesOrder > 0 ? b.seriesOrder : Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) return orderA - orderB;
      return (a.title || '').localeCompare(b.title || '');
    });
  }, [authorStories, seriesKey, trimmedSeriesName, story]);

  if (!trimmedSeriesName || seriesBooks.length === 0) {
    return null;
  }

  const totalBooks = seriesBooks.length;
  const currentPosition = seriesBooks.findIndex((b) => b.id === story.id);
  const currentOrderLabel =
    typeof story.seriesOrder === 'number' && story.seriesOrder > 0
      ? story.seriesOrder
      : currentPosition >= 0
        ? currentPosition + 1
        : null;

  return (
    <section className="space-y-3" aria-label="Book series">
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5">
            <Layers className="h-4 w-4 text-primary shrink-0" />
            <h2 className="text-lg font-headline font-bold text-foreground">Series</h2>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground truncate">
            <span className="font-semibold text-foreground/90">{trimmedSeriesName}</span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">
              {currentOrderLabel ? `Book ${currentOrderLabel} of ${totalBooks}` : `${totalBooks} ${totalBooks === 1 ? 'Book' : 'Books'}`}
            </span>
          </p>
        </div>
      </div>

      <div className="flex gap-3.5 overflow-x-auto pb-2 no-scrollbar">
        {seriesBooks.map((book, idx) => {
          const isCurrent = book.id === story.id;
          const bookOrder =
            typeof book.seriesOrder === 'number' && book.seriesOrder > 0
              ? book.seriesOrder
              : idx + 1;
          const publishedParts =
            book.chapters?.filter(
              (ch) => ch.status === 'Published' || ch.accessType === 'premium'
            ).length || 0;

          const cardInner = (
            <div className="w-[116px] sm:w-[128px] shrink-0 group flex flex-col gap-1.5 text-left">
              <div
                style={{
                  aspectRatio: aspectRatioCss,
                  borderRadius: `${cfg.cardRadius}px`,
                }}
                className={cn(
                  'relative w-full overflow-hidden bg-muted transition-all duration-300',
                  shadowClass,
                  isCurrent
                    ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                    : 'group-hover:shadow-lg group-hover:-translate-y-0.5 border border-border/40'
                )}
              >
                <BookCoverImage
                  src={book.coverImageUrl}
                  alt={book.title}
                  showFallbackTitle
                  imgClassName={!isCurrent ? 'group-hover:scale-[1.03]' : undefined}
                />
              </div>

              <div className="px-0.5 space-y-0.5 min-w-0">
                <div className="flex items-center justify-between gap-1 text-[10px] font-bold uppercase tracking-wider leading-none tabular-nums">
                  <span className={isCurrent ? 'text-primary' : 'text-foreground/80'}>
                    Book {bookOrder} of {totalBooks}
                  </span>
                </div>
                <p
                  className={cn(
                    'text-xs font-semibold line-clamp-1 leading-snug transition-colors',
                    isCurrent ? 'text-primary' : 'text-foreground group-hover:text-primary'
                  )}
                >
                  {book.title}
                </p>
                <p className="text-[10px] text-muted-foreground truncate tabular-nums">
                  {publishedParts} {publishedParts === 1 ? 'Part' : 'Parts'} ·{' '}
                  {formatCompactNumber(book.views || 0)} Reads
                </p>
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
