'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { SharedShelfNoteSnapshot, ThreadPost } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import BookCoverImage from '@/components/shared/BookCoverImage';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  buildCanonicalReviewUrl,
  formatShelfRatingNumber,
  getReadingStateLabel,
} from '@/lib/shelf-notes';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  MessageSquare,
  Star,
  ThumbsDown,
  ThumbsUp,
  NotebookPen,
} from 'lucide-react';

const SUB_RATING_LABELS: Array<{
  key: keyof NonNullable<SharedShelfNoteSnapshot['subRatings']>;
  label: string;
}> = [
  { key: 'plot', label: 'Plot' },
  { key: 'characters', label: 'Characters' },
  { key: 'writing', label: 'Writing' },
  { key: 'pacing', label: 'Pacing' },
];

function formatDisplayDate(val?: any): string {
  if (!val) return '';
  try {
    const date = typeof val.toDate === 'function' ? val.toDate() : new Date(val);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export default function ReviewPreviewClient({ reviewId }: { reviewId: string }) {
  const { toast } = useToast();
  const { showIsland } = useDynamicIsland();
  const { config: cfg, aspectRatioCss } = useHomepageDisplay();

  const [post, setPost] = useState<ThreadPost | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState(false);
  const [spoilerRevealed, setSpoilerRevealed] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    const activeDb = db;
    if (!activeDb || !reviewId) {
      setNotFoundError(true);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setNotFoundError(false);

    const resolveReviewPost = async () => {
      try {
        const directSnap = await getDoc(doc(activeDb, 'feedPosts', reviewId));
        if (directSnap.exists()) {
          const directData = { id: directSnap.id, ...directSnap.data() } as ThreadPost;
          if (directData.shelfNoteReview) return directData;
        }

        const slugQuery = query(
          collection(activeDb, 'feedPosts'),
          where('reviewSlug', '==', reviewId.toLowerCase()),
          limit(1)
        );
        const slugSnap = await getDocs(slugQuery);
        if (!slugSnap.empty) {
          const matchDoc = slugSnap.docs[0];
          const matchData = { id: matchDoc.id, ...matchDoc.data() } as ThreadPost;
          if (matchData.shelfNoteReview) return matchData;
        }
        return null;
      } catch {
        return null;
      }
    };

    resolveReviewPost()
      .then((resolved) => {
        if (cancelled) return;
        if (!resolved || !resolved.shelfNoteReview) {
          setNotFoundError(true);
          return;
        }
        setPost(resolved);
        setSpoilerRevealed(!resolved.shelfNoteReview.containsSpoilers);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reviewId]);

  const handleCopyLink = async () => {
    const slugOrId = post?.reviewSlug || reviewId;
    const url = buildCanonicalReviewUrl(slugOrId);
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      showIsland({ title: 'Review link copied', type: 'success' });
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast({ title: 'Could not copy link', variant: 'destructive' });
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Loading book review...</p>
      </div>
    );
  }

  if (notFoundError || !post || !post.shelfNoteReview) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center text-center p-6 space-y-4">
        <div className="h-14 w-14 rounded-2xl bg-muted flex items-center justify-center">
          <BookOpen className="h-7 w-7 text-muted-foreground/60" />
        </div>
        <div className="space-y-1 max-w-sm">
          <h1 className="text-xl font-headline font-bold text-foreground">Review not available</h1>
          <p className="text-sm text-muted-foreground">
            This book review link may have been removed or is no longer public.
          </p>
        </div>
        <Link href="/?tab=feed">
          <Button className="rounded-xl h-11 px-6">Back to Feed</Button>
        </Link>
      </div>
    );
  }

  const review = post.shelfNoteReview;
  const reviewer = post.author;
  const statusLabel = getReadingStateLabel(review.readingState);
  const postedDate = formatDisplayDate(post.timestamp || review.updatedAt);
  const hasSubRatings = Boolean(
    review.subRatings &&
      SUB_RATING_LABELS.some(
        (item) => typeof review.subRatings?.[item.key] === 'number' && (review.subRatings[item.key] || 0) > 0
      )
  );
  const isMasked = Boolean(review.containsSpoilers) && !spoilerRevealed;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="sticky top-0 z-30 h-14 bg-background/90 backdrop-blur-xl border-b border-border/50">
        <div className="max-w-4xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
          <Link href="/?tab=feed">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-10 px-2.5 sm:px-3 rounded-xl gap-1.5 text-muted-foreground hover:text-foreground -ml-2"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="text-sm font-medium">Feed</span>
            </Button>
          </Link>

          <p className="text-sm font-semibold text-foreground truncate">Book Review</p>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyLink}
            className="h-10 px-3 rounded-xl gap-1.5 shrink-0"
          >
            {copiedLink ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
            <span className="hidden sm:inline text-xs font-semibold">
              {copiedLink ? 'Copied' : 'Copy Link'}
            </span>
          </Button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-20 space-y-8">
        {/* Hero Split: Book Cover + Review Overview */}
        <section className="flex flex-col sm:flex-row gap-6 sm:gap-8 items-center sm:items-start">
          <Link
            href={`/stories/${encodeURIComponent(review.storyId)}`}
            style={{
              aspectRatio: aspectRatioCss,
              borderRadius: `${Math.min(cfg.cardRadius + 4, 18)}px`,
            }}
            className="w-36 sm:w-44 shrink-0 overflow-hidden bg-muted shadow-xl border border-border/50 group block"
          >
            <BookCoverImage
              src={review.coverImageUrl || post.storyCoverUrl}
              alt={review.storyTitle}
              showFallbackTitle
              imgClassName="group-hover:scale-[1.03] transition-transform duration-300"
            />
          </Link>

          <div className="flex-1 min-w-0 w-full text-center sm:text-left space-y-4">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">
                Shelf Note Review
                {review.authorUsername ? ` · by @${review.authorUsername}` : ''}
                {statusLabel ? ` · ${statusLabel}` : ''}
              </p>
              <h1 className="text-2xl sm:text-4xl font-headline font-bold tracking-tight text-foreground leading-tight [overflow-wrap:anywhere]">
                {review.storyTitle}
              </h1>
            </div>

            {/* Rating Summary */}
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-2">
              <div className="inline-flex items-center gap-1" aria-label={`Rated ${review.rating} out of 5`}>
                {[1, 2, 3, 4, 5].map((n) => {
                  const isFull = review.rating >= n;
                  const isHalf = !isFull && review.rating >= n - 0.5;
                  return (
                    <Star
                      key={n}
                      className={cn(
                        'h-5 w-5',
                        isFull
                          ? 'fill-amber-400 text-amber-400'
                          : isHalf
                          ? 'fill-amber-400/50 text-amber-400'
                          : 'text-muted-foreground/30'
                      )}
                    />
                  );
                })}
                <span className="ml-1.5 text-base font-bold tabular-nums text-foreground">
                  {formatShelfRatingNumber(review.rating)}
                </span>
              </div>

              {review.recommend && (
                <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  {review.recommend === 'yes' ? (
                    <>
                      <ThumbsUp className="h-4 w-4 text-emerald-500" />
                      <span className="text-foreground font-medium">Recommended</span>
                    </>
                  ) : review.recommend === 'maybe' ? (
                    <>
                      <NotebookPen className="h-4 w-4 text-amber-500" />
                      <span className="text-foreground font-medium">Mixed feelings</span>
                    </>
                  ) : (
                    <>
                      <ThumbsDown className="h-4 w-4 text-rose-500" />
                      <span className="text-foreground font-medium">Not recommended</span>
                    </>
                  )}
                </span>
              )}
            </div>

            {/* Moods metadata (unboxed clean typography) */}
            {review.moods && review.moods.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {review.moods.join(' · ')}
              </p>
            )}

            {/* Reviewer Row + Actions */}
            <div className="pt-3 border-t border-border/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <Link
                href={`/profile/${reviewer.id}`}
                className="inline-flex items-center justify-center sm:justify-start gap-2.5 group min-w-0"
              >
                <Avatar className="h-9 w-9 border border-border/50 shrink-0">
                  <AvatarImage src={reviewer.avatarUrl} alt={reviewer.displayName || reviewer.username} />
                  <AvatarFallback>{(reviewer.username || 'R').slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 text-left">
                  <p className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                    {reviewer.displayName || `@${reviewer.username}`}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    @{reviewer.username}
                    {postedDate ? ` · ${postedDate}` : ''}
                  </p>
                </div>
              </Link>

              <div className="flex items-center justify-center sm:justify-end gap-2 shrink-0">
                <Link href={`/stories/${encodeURIComponent(review.storyId)}`}>
                  <Button className="h-11 px-5 rounded-xl font-semibold gap-2">
                    <BookOpen className="h-4 w-4" />
                    <span>Read Story</span>
                  </Button>
                </Link>
                {!post.isHidden && (
                  <Link href={`/?tab=feed&postId=${encodeURIComponent(post.id)}`}>
                    <Button variant="outline" className="h-11 px-4 rounded-xl gap-1.5">
                      <MessageSquare className="h-4 w-4" />
                      <span>Discuss</span>
                    </Button>
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Spoiler Curtain or Full Review Content */}
        {isMasked ? (
          <section className="rounded-3xl border border-border/60 bg-card/60 p-8 sm:p-12 text-center space-y-4">
            <div className="h-12 w-12 rounded-2xl bg-muted flex items-center justify-center mx-auto">
              <EyeOff className="h-6 w-6 text-muted-foreground" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="text-lg font-headline font-bold text-foreground">
                This review contains spoilers
              </h2>
              <p className="text-sm text-muted-foreground">
                {review.headline
                  ? `“${review.headline}” — reveal when you are ready to read the full thoughts.`
                  : 'Reveal this review only if you have read the story or do not mind spoilers.'}
              </p>
            </div>
            <Button
              type="button"
              onClick={() => setSpoilerRevealed(true)}
              className="h-11 px-6 rounded-xl gap-2 font-semibold"
            >
              <Eye className="h-4 w-4" />
              <span>Reveal Full Review</span>
            </Button>
          </section>
        ) : (
          <div className="space-y-8">
            {review.containsSpoilers && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setSpoilerRevealed(false)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  <span>Hide spoilers</span>
                </button>
              </div>
            )}

            {/* Headline & Full Written Review */}
            <article className="rounded-3xl bg-card/70 border border-border/50 p-6 sm:p-8 space-y-5">
              {review.headline && (
                <h2 className="text-xl sm:text-3xl font-headline font-bold text-foreground leading-snug text-balance">
                  {review.headline}
                </h2>
              )}

              {review.note ? (
                <p className="font-serif text-base sm:text-lg leading-[1.8] text-foreground/95 whitespace-pre-line max-w-[68ch]">
                  {review.note}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground italic">
                  No long-form review body was added for this rating.
                </p>
              )}

              {review.favoriteLine && (
                <blockquote className="rounded-2xl bg-muted/35 border border-border/50 p-5 sm:p-6 space-y-1.5">
                  <p className="text-xs font-semibold text-muted-foreground">Favorite Line</p>
                  <p className="font-serif italic text-base sm:text-lg leading-relaxed text-foreground">
                    &ldquo;{review.favoriteLine}&rdquo;
                  </p>
                </blockquote>
              )}

              {review.favoriteMoment && (
                <div className="space-y-1 pt-2 border-t border-border/40">
                  <p className="text-xs font-semibold text-muted-foreground">Standout Moment</p>
                  <p className="text-sm sm:text-base text-foreground/90 leading-relaxed whitespace-pre-line">
                    {review.favoriteMoment}
                  </p>
                </div>
              )}

              {review.critiqueNotes && (
                <div className="space-y-1 pt-3 border-t border-border/40">
                  <p className="text-xs font-semibold text-muted-foreground">
                    What Felt Slow or Could Improve
                  </p>
                  <p className="text-sm sm:text-base text-foreground/85 leading-relaxed whitespace-pre-line">
                    {review.critiqueNotes}
                  </p>
                </div>
              )}
            </article>

            {/* Secondary Details Grid */}
            {(hasSubRatings ||
              (review.lovedMost && review.lovedMost.length > 0) ||
              review.startedAt ||
              review.finishedAt) && (
              <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {hasSubRatings && (
                  <div className="rounded-2xl bg-card/60 border border-border/50 p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-foreground">Story Aspect Ratings</h3>
                    <div className="space-y-2.5">
                      {SUB_RATING_LABELS.map((field) => {
                        const score = review.subRatings?.[field.key];
                        if (!score) return null;
                        return (
                          <div key={field.key} className="flex items-center justify-between gap-3">
                            <span className="text-sm text-muted-foreground">{field.label}</span>
                            <div className="flex items-center gap-1" aria-label={`${field.label}: ${score} of 5`}>
                              {[1, 2, 3, 4, 5].map((n) => (
                                <Star
                                  key={n}
                                  className={cn(
                                    'h-4 w-4',
                                    n <= score
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-muted-foreground/25'
                                  )}
                                />
                              ))}
                              <span className="ml-1 text-xs font-semibold tabular-nums text-foreground">
                                {score}/5
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="rounded-2xl bg-card/60 border border-border/50 p-5 space-y-4">
                  {review.lovedMost && review.lovedMost.length > 0 && (
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-foreground">What Stood Out</h3>
                      <p className="text-sm text-muted-foreground leading-relaxed">
                        {review.lovedMost.join(' · ')}
                      </p>
                    </div>
                  )}

                  {(review.startedAt || review.finishedAt) && (
                    <div className="space-y-1 pt-2 border-t border-border/40">
                      <h3 className="text-sm font-semibold text-foreground">Reading Timeline</h3>
                      <p className="text-sm text-muted-foreground tabular-nums">
                        {review.startedAt ? `Started ${review.startedAt}` : ''}
                        {review.startedAt && review.finishedAt ? ' · ' : ''}
                        {review.finishedAt ? `Finished ${review.finishedAt}` : ''}
                      </p>
                    </div>
                  )}

                  {typeof review.extraNotesCount === 'number' && review.extraNotesCount > 0 && (
                    <p className="text-xs text-muted-foreground tabular-nums pt-2 border-t border-border/40">
                      Includes {review.extraNotesCount}{' '}
                      {review.extraNotesCount === 1 ? 'private journal entry' : 'private journal entries'}{' '}
                      kept in the reviewer&apos;s personal shelf.
                    </p>
                  )}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
