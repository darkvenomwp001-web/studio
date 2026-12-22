'use client';

import { useEffect, useState, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import {
  BookOpen,
  Eye,
  ListOrdered,
  Plus,
  Loader2,
  Info,
  Edit,
  Sparkles,
  Star,
  MessageSquare,
  BookmarkPlus,
  BookmarkCheck,
  Lock,
  ChevronDown,
  Share2,
  Calendar,
  DownloadCloud,
  CheckCircle2
} from 'lucide-react';
import type { Story, UserSummary, Chapter } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { cn, formatCompactNumber } from '@/lib/utils';
import { db } from '@/lib/firebase';
import { doc, onSnapshot, collection, query, where, Timestamp, updateDoc, increment } from 'firebase/firestore';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { getOfflineStory, isStorySavedOffline, parseSafeTimestamp, removeOfflineStory, saveStoryOffline } from '@/lib/offline-db';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import BookCoverImage from '@/components/shared/BookCoverImage';

export default function StoryOverviewClient({ storyId }: { storyId: string }) {
  const router = useRouter();
  const { user, addToLibrary, removeFromLibrary, authLoading } = useAuth();
  const { toast } = useToast();
  const { config: cfg, aspectRatioCss, shadowClass } = useHomepageDisplay();
  const isOnline = useOnlineStatus();
  const isOffline = !isOnline;

  const [story, setStory] = useState<Story | null>(null);
  const [authorInfo, setAuthorInfo] = useState<UserSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);
  const [commentCount, setCommentCount] = useState(0);
  const [isSavedOffline, setIsSavedOffline] = useState(false);
  const [isTogglingOffline, setIsTogglingOffline] = useState(false);

  useEffect(() => {
    if (!storyId) return;
    isStorySavedOffline(storyId).then(setIsSavedOffline).catch(() => {});
  }, [storyId]);

  useEffect(() => {
    if (!storyId) return;

    setIsLoading(true);
    if (isOffline) {
      getOfflineStory(storyId)
        .then((offlineStory) => {
          if (offlineStory) {
            setStory(offlineStory);
            setAuthorInfo(offlineStory.author);
          }
          setIsLoading(false);
        })
        .catch(() => setIsLoading(false));
      return;
    }

    const storyDocRef = doc(db, 'stories', storyId);
    const unsubscribeStory = onSnapshot(storyDocRef, (docSnap) => {
        if (docSnap.exists()) {
            const data = { id: docSnap.id, ...docSnap.data() } as Story;
            setStory(data);
            setAuthorInfo(data.author);
        }
        setIsLoading(false);
    }, async () => {
        const offlineStory = await getOfflineStory(storyId);
        if (offlineStory) {
          setStory(offlineStory);
          setAuthorInfo(offlineStory.author);
        }
        setIsLoading(false);
    });

    const commentsQuery = query(collection(db, 'comments'), where('storyId', '==', storyId));
    const unsubscribeComments = onSnapshot(commentsQuery, (snapshot) => {
      setCommentCount(snapshot.size);
    }, () => {});

    return () => {
      unsubscribeStory();
      unsubscribeComments();
    };
  }, [storyId, isOffline]);

  const publishedChapters = useMemo(() => {
    if (!story) return [];
    // Author safety node
    const authorId = story.author?.id;
    const isOwner = user && authorId && (authorId === user.id || story.collaboratorIds?.includes(user.id));
    
    return story.chapters.filter(ch => {
        if (isOwner) return true;
        
        // Hide scheduled chapters
        if (ch.scheduledAt) {
            const scheduledDate = parseSafeTimestamp(ch.scheduledAt);
            if (scheduledDate && scheduledDate > new Date()) return false;
        }

        // Standard checks
        return ch.status === 'Published' || ch.accessType === 'premium' || (ch.accessType === 'exclusive' && user && ch.invitedUserIds?.includes(user.id));
    }).sort((a, b) => a.order - b.order);
  }, [story, user]);

  const handleReadClick = async () => {
    if (!story) return;
    const firstChapter = publishedChapters[0];
    if (firstChapter) {
      // Views are now incremented inside the reader to ensure accuracy and prevent manipulation
      router.push(`/stories/${story.id}/read/${firstChapter.id}`);
    } else {
      toast({ title: "Manuscript Entry Restricted", description: "This author hasn't released any public parts yet." });
    }
  };

  const handleLibraryAction = () => {
    if (!story) return;
    if (!user) {
        toast({ title: "Please Sign In", description: "You must be logged in to manage your library.", variant: "destructive"});
        router.push('/auth/signin');
        return;
    }

    const isInLibrary = user.readingList?.some(item => item && item.id === story.id);
    if (isInLibrary) {
      removeFromLibrary(story.id);
    } else {
      addToLibrary(story);
    }
  };

  const handleToggleOfflineSave = async () => {
    if (!story || isOffline || isTogglingOffline) return;
    setIsTogglingOffline(true);
    try {
      if (isSavedOffline) {
        await removeOfflineStory(story.id);
        setIsSavedOffline(false);
        toast({ title: 'Removed from device', description: `"${story.title}" removed from offline storage.` });
      } else {
        await saveStoryOffline(story);
        setIsSavedOffline(true);
        toast({ title: 'Saved for offline', description: `"${story.title}" is now readable offline.` });
      }
    } catch {
      toast({ title: 'Save failed', description: 'Could not save this story for offline reading.', variant: 'destructive' });
    } finally {
      setIsTogglingOffline(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center items-center min-h-[calc(100vh-12rem)]">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  if (!story) return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-4">
        <Info className="h-16 w-16 text-muted-foreground/30 mb-4" />
        <h2 className="text-2xl font-headline font-bold">Story Not Found</h2>
        <p className="text-muted-foreground mt-2">The manuscript you're looking for might be private or deleted.</p>
        <Button onClick={() => router.push('/')} variant="outline" className="mt-6 rounded-full">Go Home</Button>
    </div>
  );

  const isInLibrary = user?.readingList?.some(item => item && item.id === story.id);
  const totalVotes = story.chapters?.reduce((acc, chapter) => acc + (chapter.votes || 0), 0) || 0;
  const isOwner = user && story.author?.id === user.id;

  return (
    <div className="w-full min-w-0 max-w-4xl mx-auto py-6 sm:py-8 px-3.5 sm:px-6 space-y-8 sm:space-y-10 animate-in fade-in duration-700 pb-28">
      <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 sm:gap-8">
        <div
          style={{
            aspectRatio: aspectRatioCss,
            borderRadius: `${cfg.cardRadius}px`,
          }}
          className={cn(
            'relative w-36 sm:w-48 flex-shrink-0 overflow-hidden bg-muted group',
            shadowClass,
            cfg.cardBorder && 'border border-border/40'
          )}
        >
          <BookCoverImage
            src={story.coverImageUrl}
            alt={story.title}
            priority
            showFallbackTitle
            imgClassName="group-hover:scale-[1.03]"
          />
        </div>

        <div className="flex flex-col items-center sm:items-start flex-grow min-w-0 w-full text-center sm:text-left pt-2">
          <div className="space-y-1 mb-4 w-full min-w-0">
            <h1 className="text-2xl sm:text-3xl md:text-5xl font-headline font-bold text-foreground leading-tight tracking-tight [overflow-wrap:anywhere]">{story.title}</h1>
            <Link href={`/profile/${story.author?.id || 'unknown'}`} className="inline-flex items-center gap-2 text-base sm:text-lg text-muted-foreground hover:text-primary transition-colors font-medium">
                <span>by</span>
                <span className="font-bold text-foreground hover:underline">@{story.author?.username || 'unknown'}</span>
            </Link>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-6 sm:mb-8">
              <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest">{story.genre}</Badge>
              <Badge variant="outline" className={cn(
                  "px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest",
                  story.status === 'Completed' ? "bg-green-500/10 text-green-500 border-green-500/20" : "bg-blue-500/10 text-blue-500 border-blue-500/20"
              )}>{story.status || 'Ongoing'}</Badge>
              <Badge variant="outline" className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest bg-muted/40 text-muted-foreground border-border/60">
                  {story.copyrightType === 'creative-commons' ? 'Creative Commons' : story.copyrightType === 'public-archive' ? 'Open Archive' : 'All Rights Reserved'}
              </Badge>
              {story.protectCopying && (
                <Badge variant="outline" className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest bg-emerald-500/10 text-emerald-600 border-emerald-500/20 gap-1">
                  <Lock className="h-3 w-3" /> Protected
                </Badge>
              )}
          </div>

          <div className="flex items-center justify-center sm:justify-start gap-2.5 sm:gap-3 w-full sm:w-auto flex-wrap">
              <Button size="lg" className="flex-1 sm:flex-none min-w-[160px] bg-primary hover:bg-primary/90 text-primary-foreground h-12 px-6 sm:px-10 rounded-full shadow-xl shadow-primary/20 text-base sm:text-lg font-bold" onClick={handleReadClick}>
                <BookOpen className="mr-2 h-5 w-5" /> Start Reading
              </Button>
              <Button size="icon" variant="outline" disabled={isOffline} className="rounded-full h-12 w-12 border-border/60 hover:bg-muted shrink-0" onClick={handleLibraryAction} title={isInLibrary ? "In Library" : "Add to Library"}>
                {isInLibrary ? <BookmarkCheck className="h-6 w-6 text-primary" /> : <BookmarkPlus className="h-6 w-6 text-muted-foreground" />}
              </Button>
              {!isOffline && (
                <Button
                  size="icon"
                  variant="outline"
                  disabled={isTogglingOffline}
                  className={cn("rounded-full h-12 w-12 border-border/60 hover:bg-muted shrink-0", isSavedOffline && "border-emerald-500/40 text-emerald-500 bg-emerald-500/10")}
                  onClick={handleToggleOfflineSave}
                  title={isSavedOffline ? "Saved for offline (tap to remove)" : "Save for offline reading"}
                >
                  {isTogglingOffline ? <Loader2 className="h-5 w-5 animate-spin" /> : isSavedOffline ? <CheckCircle2 className="h-5 w-5" /> : <DownloadCloud className="h-5 w-5 text-muted-foreground" />}
                </Button>
              )}
              {isOwner && !isOffline && (
                <Link href={`/write/edit-details?storyId=${story.id}`} passHref>
                    <Button size="icon" variant="outline" className="rounded-full h-12 w-12 border-border/60 hover:bg-muted shrink-0" title="Manage Manuscript">
                        <Edit className="h-5 w-5 text-muted-foreground" />
                    </Button>
                </Link>
              )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 items-start justify-center gap-4 sm:gap-x-2 text-center py-6 sm:py-8 px-3 border-y border-border/40 bg-card/30 rounded-2xl">
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-1.5 text-foreground">
            <Eye className="h-4 w-4 sm:h-5 sm:w-5 text-primary/60" />
            <strong className="text-xl sm:text-2xl font-bold">{formatCompactNumber(story.views || 0)}</strong>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mt-1">Reads</span>
        </div>
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-1.5 text-foreground">
            <Star className="h-4 w-4 sm:h-5 sm:w-5 text-yellow-500/60" />
            <strong className="text-xl sm:text-2xl font-bold">{formatCompactNumber(totalVotes)}</strong>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mt-1">Votes</span>
        </div>
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-1.5 text-foreground">
            <MessageSquare className="h-4 w-4 sm:h-5 sm:w-5 text-accent/60" />
            <strong className="text-xl sm:text-2xl font-bold">{formatCompactNumber(commentCount || 0)}</strong>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mt-1">Chat</span>
        </div>
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-1.5 text-foreground">
            <ListOrdered className="h-4 w-4 sm:h-5 sm:w-5 text-purple-500/60" />
            <strong className="text-xl sm:text-2xl font-bold">{formatCompactNumber(publishedChapters.length || 0)}</strong>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mt-1">Parts</span>
        </div>
      </div>
      
      <div className="space-y-4">
        <h2 className="text-2xl font-headline font-bold text-foreground tracking-tight">Summary</h2>
        <div className="prose prose-sm sm:prose-base dark:prose-invert max-w-none">
            <p className={cn(
                "whitespace-pre-line text-muted-foreground leading-relaxed text-base transition-all duration-300",
                !isDescriptionExpanded && "line-clamp-4"
            )}>
            {story.summary || "This author hasn't provided a summary for this manuscript yet."}
            </p>
            {story.summary && story.summary.length > 250 && (
                <Button 
                    variant="link" 
                    onClick={() => setIsDescriptionExpanded(!isDescriptionExpanded)} 
                    className="p-0 h-auto text-primary font-black uppercase text-[10px] tracking-widest mt-2 hover:no-underline"
                >
                    {isDescriptionExpanded ? "Show Less" : "See More"}
                </Button>
            )}
        </div>
      </div>

      <Separator className="opacity-40" />

      <div className="space-y-6">
        <div className="flex items-center justify-between">
            <h2 className="text-2xl font-headline font-bold text-foreground tracking-tight">Table of Contents</h2>
            <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground bg-muted px-3 py-1 rounded-full">{publishedChapters.length} Public Parts</span>
        </div>
        
        {publishedChapters.length > 0 ? (
          <div className="border border-border/40 rounded-3xl overflow-hidden bg-card/30 backdrop-blur-sm shadow-inner">
            <ul className="divide-y divide-border/20">
              {publishedChapters.map((chapter) => (
                <li key={chapter.id}>
                  <Link href={`/stories/${story.id}/read/${chapter.id}`} className="group block p-6 hover:bg-primary/5 transition-all">
                    <div className="flex justify-between items-center">
                      <div className="flex items-center gap-4 min-w-0">
                        <span className="flex-shrink-0 text-[10px] font-bold text-muted-foreground bg-muted w-8 h-8 flex items-center justify-center rounded-full shadow-sm group-hover:bg-primary group-hover:text-white transition-colors">{chapter.order}</span>
                        <div className="min-w-0">
                            <span className="font-bold text-base text-foreground group-hover:text-primary transition-colors flex items-center gap-2 truncate">
                                {chapter.title}
                                {chapter.accessType === 'exclusive' && <Lock className="h-3.5 w-3.5 text-yellow-500" />}
                                {chapter.scheduledAt && <Calendar className="h-3.5 w-3.5 text-primary" />}
                            </span>
                        </div>
                      </div>
                      <ChevronDown className="h-5 w-5 text-muted-foreground/30 -rotate-90 group-hover:text-primary transition-all group-hover:translate-x-1" />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="text-center py-16 bg-muted/20 rounded-3xl border-2 border-dashed border-border/40">
              <BookOpen className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-muted-foreground font-medium">Archive entries pending release...</p>
          </div>
        )}
      </div>

      <div className="pt-10 pb-20" />
    </div>
  );
}
