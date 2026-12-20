'use client';

import { useEffect, useState, Suspense } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import CommentSection from '@/components/comments/CommentSection';
import { Loader2, ArrowLeft, MessageSquare, Sparkles, BookOpen } from 'lucide-react';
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
                toast({ title: "Error", description: "Missing story or chapter ID.", variant: "destructive" });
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

                    const chapterData = (storyData.chapters || []).find(c => c.id === chapterId) || null;
                    setChapter(chapterData);
                } else {
                    toast({ title: "Error", description: "Story not found.", variant: "destructive" });
                }
                setIsLoading(false);
            },
            (error) => {
                toast({ title: "Error", description: "Failed to load story details.", variant: "destructive" });
                console.error("Error listening to story for comments:", error);
                setIsLoading(false);
            }
        );

        return () => unsubscribe();
    }, [storyId, chapterId, router, toast]);
    
    if (isLoading) {
        return (
            <div className="flex flex-col justify-center items-center min-h-screen gap-4 bg-background">
                <Loader2 className="h-12 w-12 animate-spin text-primary" />
                <p className="text-muted-foreground font-black text-[10px] uppercase tracking-[0.2em] animate-pulse">Loading discussion...</p>
            </div>
        );
    }

    if (!storyId || !chapterId) {
        return null;
    }

    const commentsPaused = story?.allowComments === false;
    
    return (
        <div className="min-h-screen w-full min-w-0 bg-background animate-in fade-in duration-700">
            <div className="w-full min-w-0 max-w-3xl mx-auto py-4 md:py-6 px-3.5 sm:px-6 space-y-4">
                <header className="flex items-center justify-between border-b border-border/20 pb-3">
                    <div className="flex items-center gap-3">
                        <Button 
                            variant="ghost" 
                            size="icon"
                            onClick={() => router.back()} 
                            className="rounded-full h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-muted/50"
                        >
                            <ArrowLeft className="h-4 w-4"/>
                        </Button>
                        <h2 className="text-[10px] font-black uppercase tracking-widest text-primary">Discussion Hub</h2>
                    </div>
                    
                    <div className="flex items-center gap-2 bg-muted/40 rounded-full px-3 py-1 border border-border/20">
                        <Sparkles className="h-3 w-3 text-primary" />
                        <span className="text-[8px] font-black uppercase tracking-widest opacity-60">Context</span>
                    </div>
                </header>

                <main className="space-y-1 pb-32">
                    {quote && !commentsPaused && (
                        <section className="space-y-2 animate-in slide-in-from-top-4 duration-500 mb-2">
                             {chapter && (
                                <div className="flex items-center gap-1.5 text-[9px] font-bold text-muted-foreground/60 uppercase tracking-widest ml-1">
                                    <BookOpen className="h-3 w-3 opacity-40" />
                                    <span>Part {chapter.order}: {chapter.title}</span>
                                </div>
                             )}
                            <div className="bg-muted/10 p-6 rounded-xl border-l-4 border-l-primary/40 shadow-inner relative overflow-hidden w-full">
                                <p className="italic text-base md:text-lg text-foreground/90 leading-relaxed font-serif">
                                    “{quote}”
                                </p>
                            </div>
                        </section>
                    )}

                    {!quote && chapter && !commentsPaused && (
                        <section className="text-center py-6 space-y-1">
                             <h1 className="text-2xl md:text-3xl font-headline font-bold tracking-tight">{chapter.title}</h1>
                             <div className="flex items-center justify-center gap-2 text-primary font-bold text-[8px] uppercase tracking-[0.2em]">
                                <MessageSquare className="h-3 w-3" />
                                <span>Chapter Discussion</span>
                             </div>
                        </section>
                    )}

                    {commentsPaused ? (
                        <div className="mt-8 rounded-3xl border border-border/70 bg-card p-8 text-center space-y-3">
                            <MessageSquare className="h-10 w-10 text-muted-foreground/40 mx-auto" />
                            <h3 className="font-headline text-lg font-bold">Comments Paused</h3>
                            <p className="text-sm text-muted-foreground max-w-md mx-auto">The author has turned off comments for this story.</p>
                            <Button variant="outline" className="rounded-full mt-2" onClick={() => router.back()}>Back to Chapter</Button>
                        </div>
                    ) : (
                        <CommentSection storyId={storyId} chapterId={chapterId} quote={quote || undefined} />
                    )}
                </main>
            </div>
        </div>
    );
}

export default function CommentsPage() {
    return (
        <Suspense fallback={<div className="flex justify-center items-center h-screen bg-background"><Loader2 className="animate-spin text-primary h-12 w-12" /></div>}>
            <CommentsContent />
        </Suspense>
    );
}