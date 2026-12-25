'use client';

import { useEffect, useState, Suspense } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import CommentSection from '@/components/comments/CommentSection';
import { Loader2, ArrowLeft, MessageSquare } from 'lucide-react';
import type { Story, Chapter } from '@/types';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useToast } from '@/hooks/use-toast';

function CommentsContent() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const storyId = Array.isArray(params.storyId) ? params.storyId[0] : params.storyId;
  const chapterId = Array.isArray(params.chapterId) ? params.chapterId[0] : params.chapterId;
  const quote = searchParams.get('quote');

  const [story, setStory] = useState<Story | null>(null);
  const [chapter, setChapter] = useState<Chapter | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!storyId || !chapterId || !db) {
      if (!storyId || !chapterId) {
        toast({ title: 'Error', description: 'Missing story or chapter.', variant: 'destructive' });
        router.push('/');
      }
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const storyDocRef = doc(db, 'stories', storyId);
    const unsubscribe = onSnapshot(
      storyDocRef,
      (storySnap) => {
        if (storySnap.exists()) {
          const storyData = { id: storySnap.id, ...storySnap.data() } as Story;
          setStory(storyData);
          const chapterData = (storyData.chapters || []).find((c) => c.id === chapterId) || null;
          setChapter(chapterData);
        } else {
          toast({ title: 'Story not found', variant: 'destructive' });
        }
        setIsLoading(false);
      },
      (error) => {
        toast({ title: 'Could not load comments', variant: 'destructive' });
        console.error('Error loading story for comments:', error);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [storyId, chapterId, router, toast]);

  if (isLoading) {
    return (
      <div className="flex flex-col justify-center items-center min-h-screen gap-3 bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Loading comments...</p>
      </div>
    );
  }

  if (!storyId || !chapterId) {
    return null;
  }

  const commentsPaused = story?.allowComments === false;

  return (
    <div className="min-h-screen w-full min-w-0 bg-background">
      <header className="sticky top-0 z-30 h-14 bg-background/90 backdrop-blur-md border-b border-border/60">
        <div className="max-w-2xl mx-auto h-full px-3 sm:px-5 flex items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => router.back()}
            aria-label="Back to chapter"
            className="h-10 w-10 rounded-full shrink-0 text-foreground hover:bg-muted"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-semibold tracking-tight text-foreground truncate">
              Comments
            </h1>
            {story && chapter && (
              <p className="text-xs text-muted-foreground truncate">
                {story.title} · Part {chapter.order}
              </p>
            )}
          </div>
        </div>
      </header>

      <main className="w-full min-w-0 max-w-2xl mx-auto px-3.5 sm:px-5 pt-4 pb-36 space-y-4">
        {quote && !commentsPaused && (
          <section className="rounded-2xl bg-muted/40 border border-border/60 p-4 sm:p-5 space-y-2">
            {chapter && (
              <p className="text-xs font-medium text-muted-foreground">
                From Part {chapter.order} · {chapter.title || 'Untitled Chapter'}
              </p>
            )}
            <p className="font-serif italic text-[15px] sm:text-base text-foreground/90 leading-relaxed">
              “{quote}”
            </p>
          </section>
        )}

        {!quote && chapter && !commentsPaused && (
          <section className="pt-0.5 pb-1">
            <h2 className="text-lg sm:text-xl font-headline font-bold tracking-tight text-foreground text-balance">
              {chapter.title || `Part ${chapter.order}`}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Part {chapter.order}{story?.author?.displayName || story?.author?.username ? ` · by ${story.author.displayName || story.author.username}` : ''}
            </p>
          </section>
        )}

        {commentsPaused ? (
          <div className="mt-6 rounded-2xl border border-border/60 bg-muted/20 p-8 text-center space-y-3">
            <MessageSquare className="h-9 w-9 text-muted-foreground/50 mx-auto" />
            <h3 className="text-base font-semibold text-foreground">Comments are off</h3>
            <p className="text-sm text-muted-foreground max-w-sm mx-auto">
              The author turned off comments for this story.
            </p>
            <Button variant="outline" className="rounded-full mt-2 px-6" onClick={() => router.back()}>
              Back to chapter
            </Button>
          </div>
        ) : (
          <CommentSection
            storyId={storyId}
            chapterId={chapterId}
            quote={quote || undefined}
            storyAuthorId={story?.author?.id}
            storyAuthor={story?.author}
            chapterContent={chapter?.content}
            chapterTitle={chapter?.title}
            chapterOrder={chapter?.order}
          />
        )}
      </main>
    </div>
  );
}

export default function CommentsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center items-center h-screen bg-background">
          <Loader2 className="animate-spin text-primary h-8 w-8" />
        </div>
      }
    >
      <CommentsContent />
    </Suspense>
  );
}