'use client';

import { useEffect, useState, useMemo } from 'react';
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
  ChevronRight,
  X,
  DownloadCloud,
  CheckCircle2,
  Users
} from 'lucide-react';
import type { Story, UserSummary } from '@/types';
import { normalizeStoryCompendium } from '@/lib/compendium';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { cn, formatCompactNumber } from '@/lib/utils';
import { db } from '@/lib/firebase';
import { doc, onSnapshot, collection, query, where } from 'firebase/firestore';
import { useStoryPreview } from '@/context/StoryPreviewProvider';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from '@/components/ui/drawer';
import { useRouter } from 'next/navigation';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { getOfflineStory, isStorySavedOffline, removeOfflineStory, saveStoryOffline } from '@/lib/offline-db';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import BookCoverImage from '@/components/shared/BookCoverImage';
import StorySeriesSection from '@/components/story/StorySeriesSection';

function StoryPreviewContent({ storyId }: { storyId: string }) {
  const { user, addToLibrary, removeFromLibrary, authLoading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const { onClose } = useStoryPreview();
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
    if (!storyId) {
        setIsLoading(false);
        return;
    }

    setIsLoading(true);

    if (isOffline) {
      getOfflineStory(storyId)
        .then((offlineStory) => {
          if (offlineStory) {
            setStory(offlineStory);
            setAuthorInfo(offlineStory.author);
          } else {
            setStory(null);
            onClose();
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

            const canView = 
                data.visibility === 'Public' ||
                data.visibility === 'Unlisted' ||
                (data.visibility === 'Private' && user && (data.author?.id === user.id || data.collaborators?.some(c => c.id === user.id))) ||
                (data.status === 'Draft' && user && (data.author?.id === user.id || data.collaborators?.some(c => c.id === user.id)));

            if (canView) {
                setStory(data);
                setAuthorInfo(data.author);
            } else {
                setStory(null);
                onClose();
            }
        } else {
            setStory(null);
            onClose(); // Automatically close if story doesn't exist
        }
        setIsLoading(false);
    }, async (error) => {
        console.warn("Story preview listener fallback:", error?.code || error?.message);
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
  }, [storyId, user?.id, onClose, toast, isOffline]);

  const publishedChapters = useMemo(() => {
    return story?.chapters?.filter(ch => ch.status === 'Published' || ch.accessType === 'premium') || [];
  }, [story]);

  const publishedCharacters = useMemo(() => {
    if (!story?.compendium) return [];
    return normalizeStoryCompendium(story.compendium, story.notes).characters.filter(
      (c) => c.isPublishedToReaders !== false
    );
  }, [story]);

  const handleReadClick = () => {
    if (!story) return;
    const firstChapter = publishedChapters.sort((a, b) => a.order - b.order)[0];
    if (firstChapter) {
      onClose(); 
      router.push(`/stories/${story.id}/read/${firstChapter.id}`);
    } else {
      toast({ title: "No chapters published" });
    }
  };

  const handleLibraryAction = () => {
    if (!story || isOffline) return;
    if (!user) {
        router.push('/auth/signin');
        return;
    }

    const isInLibrary = user.readingList?.some(item => item.id === story.id);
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
      <div className="flex justify-center items-center h-full min-h-[50vh]">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  if (!story) return null;
  
  const totalPublishedChapters = publishedChapters.length;
  const isAuthorOrCollaborator = user && (story.author?.id === user.id || story.collaborators?.some(c => c.id === user.id));
  const isInLibrary = user?.readingList?.some(item => item.id === story.id);
  const totalVotes = story.chapters?.reduce((acc, chapter) => acc + (chapter.votes || 0), 0) || 0;

  return (
    <div className="p-4 pt-0 md:p-6 md:pt-2 space-y-6 md:space-y-0 md:grid md:grid-cols-12 md:gap-8 md:items-start">
      {/* Left column on tablet/desktop: cover, primary actions, stats, cast link */}
      <div className="space-y-6 md:col-span-5 lg:col-span-4 md:sticky md:top-0">
        <div className="flex flex-col sm:flex-row md:flex-col items-center sm:items-start md:items-center gap-5 sm:gap-6 md:gap-4">
          <div
            style={{
              aspectRatio: aspectRatioCss,
              borderRadius: `${cfg.cardRadius}px`,
            }}
            className={cn(
              'relative w-28 sm:w-32 md:w-44 flex-shrink-0 overflow-hidden bg-muted',
              shadowClass,
              cfg.cardBorder && 'border border-border/40'
            )}
          >
            <BookCoverImage
              src={story.coverImageUrl}
              alt={story.title}
              priority
              showFallbackTitle
            />
          </div>

          <div className="flex flex-col items-center sm:items-start md:items-center flex-grow min-w-0 text-center sm:text-left md:text-center w-full">
            <h1 className="text-2xl md:text-2xl font-headline font-bold text-foreground leading-tight [overflow-wrap:anywhere] md:sr-only">
              {story.title}
            </h1>
            <Link
              href={isOffline ? '#' : `/profile/${story.author?.id || ''}`}
              onClick={(e) => {
                if (isOffline) e.preventDefault();
              }}
              className={cn(
                'inline-flex items-center gap-1.5 text-sm sm:text-base text-muted-foreground hover:text-primary transition-colors group mt-1 md:hidden',
                isOffline && 'pointer-events-none opacity-60'
              )}
            >
              <span>by</span>
              <span className="font-semibold text-foreground/90 group-hover:underline">
                @{story.author?.username || 'unknown'}
              </span>
            </Link>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 mt-3 md:hidden">
              {story.genre && (
                <Badge
                  variant="outline"
                  className="bg-primary/5 text-primary border-primary/20 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
                >
                  {story.genre}
                </Badge>
              )}
              <Badge
                variant="outline"
                className={cn(
                  'px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider',
                  story.status === 'Completed'
                    ? 'bg-green-500/10 text-green-500 border-green-500/20'
                    : 'bg-blue-500/10 text-blue-500 border-blue-500/20'
                )}
              >
                {story.status || 'Ongoing'}
              </Badge>
              {story.protectCopying && (
                <Badge
                  variant="outline"
                  className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-600 border-emerald-500/20 gap-1"
                >
                  <Lock className="h-2.5 w-2.5" /> Protected
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-2 mt-4 md:mt-2 flex-wrap justify-center sm:justify-start md:justify-center w-full">
              <Button
                size="lg"
                onClick={handleReadClick}
                className="bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg rounded-full h-11 px-7 md:w-full font-semibold"
              >
                <BookOpen className="mr-2 h-4 w-4" /> Start Reading
              </Button>
              <Button
                size="icon"
                variant="outline"
                disabled={isOffline}
                className="rounded-full h-11 w-11 border-border/60"
                onClick={handleLibraryAction}
                title={isInLibrary ? 'In Library' : 'Add to Library'}
              >
                {isInLibrary ? (
                  <BookmarkCheck className="h-5 w-5 text-primary" />
                ) : (
                  <BookmarkPlus className="h-5 w-5 text-muted-foreground" />
                )}
              </Button>
              {!isOffline && (
                <Button
                  size="icon"
                  variant="outline"
                  disabled={isTogglingOffline}
                  className={cn(
                    'rounded-full h-11 w-11 border-border/60',
                    isSavedOffline && 'border-emerald-500/40 text-emerald-500 bg-emerald-500/10'
                  )}
                  onClick={handleToggleOfflineSave}
                  title={isSavedOffline ? 'Saved for offline (tap to remove)' : 'Save for offline reading'}
                >
                  {isTogglingOffline ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : isSavedOffline ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : (
                    <DownloadCloud className="h-5 w-5 text-muted-foreground" />
                  )}
                </Button>
              )}
              {isAuthorOrCollaborator && !isOffline && (
                <Link href={`/write/edit-details?storyId=${story.id}`} onClick={onClose} passHref>
                  <Button size="icon" variant="outline" className="rounded-full h-11 w-11 border-border/60">
                    <Edit className="h-5 w-5 text-muted-foreground" />
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-4 md:grid-cols-2 gap-2 md:gap-3 text-center py-4 md:py-3.5 border-y border-border/40 md:border md:rounded-2xl md:bg-card/50">
          <div className="flex flex-col items-center justify-center min-w-0">
            <div className="flex items-center justify-center gap-1 text-foreground">
              <Eye className="h-4 w-4 opacity-70 shrink-0" />
              <strong className="text-base sm:text-lg font-bold tabular-nums">
                {formatCompactNumber(story.views || 0)}
              </strong>
            </div>
            <span className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground mt-1">
              Reads
            </span>
          </div>
          <div className="flex flex-col items-center justify-center min-w-0">
            <div className="flex items-center justify-center gap-1 text-foreground">
              <Star className="h-4 w-4 opacity-70 shrink-0" />
              <strong className="text-base sm:text-lg font-bold tabular-nums">
                {formatCompactNumber(totalVotes)}
              </strong>
            </div>
            <span className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground mt-1">
              Votes
            </span>
          </div>
          <div className="flex flex-col items-center justify-center min-w-0">
            <div className="flex items-center justify-center gap-1 text-foreground">
              <MessageSquare className="h-4 w-4 opacity-70 shrink-0" />
              <strong className="text-base sm:text-lg font-bold tabular-nums">
                {formatCompactNumber(commentCount)}
              </strong>
            </div>
            <span className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground mt-1">
              Chat
            </span>
          </div>
          <div className="flex flex-col items-center justify-center min-w-0">
            <div className="flex items-center justify-center gap-1 text-foreground">
              <ListOrdered className="h-4 w-4 opacity-70 shrink-0" />
              <strong className="text-base sm:text-lg font-bold tabular-nums">
                {formatCompactNumber(totalPublishedChapters)}
              </strong>
            </div>
            <span className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground mt-1">
              Parts
            </span>
          </div>
        </div>

        <Link
          href={`/stories/${story.id}/characters`}
          onClick={onClose}
          className="hidden md:flex group items-center justify-between gap-3 rounded-2xl border border-border/60 bg-card/60 hover:bg-primary/5 hover:border-primary/35 p-3.5 transition-all"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Users className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="font-headline font-bold text-sm text-foreground group-hover:text-primary transition-colors">
                Character Profiles
              </p>
              <p className="text-[11px] text-muted-foreground truncate">
                {publishedCharacters.length > 0
                  ? `${publishedCharacters.length} character ${publishedCharacters.length === 1 ? 'profile' : 'profiles'}`
                  : 'View character cast & traits'}
              </p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
        </Link>
      </div>

      {/* Right column on tablet/desktop: heading, summary, series, TOC */}
      <div className="space-y-6 md:col-span-7 lg:col-span-8 min-w-0">
        <div className="hidden md:block space-y-2">
          <h1 className="text-3xl font-headline font-bold text-foreground leading-tight [overflow-wrap:anywhere]">
            {story.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={isOffline ? '#' : `/profile/${story.author?.id || ''}`}
              onClick={(e) => {
                if (isOffline) e.preventDefault();
              }}
              className={cn(
                'inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary transition-colors group',
                isOffline && 'pointer-events-none opacity-60'
              )}
            >
              <span>by</span>
              <span className="font-semibold text-foreground/90 group-hover:underline">
                @{story.author?.username || 'unknown'}
              </span>
            </Link>
            {story.genre && (
              <Badge
                variant="outline"
                className="bg-primary/5 text-primary border-primary/20 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
              >
                {story.genre}
              </Badge>
            )}
            <Badge
              variant="outline"
              className={cn(
                'px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider',
                story.status === 'Completed'
                  ? 'bg-green-500/10 text-green-500 border-green-500/20'
                  : 'bg-blue-500/10 text-blue-500 border-blue-500/20'
              )}
            >
              {story.status || 'Ongoing'}
            </Badge>
            {story.protectCopying && (
              <Badge
                variant="outline"
                className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-600 border-emerald-500/20 gap-1"
              >
                <Lock className="h-2.5 w-2.5" /> Protected
              </Badge>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-lg font-headline font-bold text-foreground">Summary</h2>
          <div className="prose prose-sm dark:prose-invert max-w-none">
            <p
              className={cn(
                !isDescriptionExpanded && 'line-clamp-5 md:line-clamp-6',
                'whitespace-pre-line text-muted-foreground leading-relaxed text-sm'
              )}
            >
              {story.summary || 'No description available.'}
            </p>
            {story.summary && story.summary.length > 200 && (
              <Button
                variant="link"
                onClick={() => setIsDescriptionExpanded(!isDescriptionExpanded)}
                className="p-0 h-auto text-xs text-primary font-bold uppercase mt-1 hover:no-underline"
              >
                {isDescriptionExpanded ? 'Show Less' : 'Show More'}
              </Button>
            )}
          </div>
        </div>

        <StorySeriesSection story={story} isOffline={isOffline} variant="drawer" />

        <Link
          href={`/stories/${story.id}/characters`}
          onClick={onClose}
          className="md:hidden group flex items-center justify-between gap-3 rounded-2xl border border-border/60 bg-card/60 hover:bg-primary/5 hover:border-primary/35 p-3.5 transition-all"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Users className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="font-headline font-bold text-sm text-foreground group-hover:text-primary transition-colors">
                Character Profiles
              </p>
              <p className="text-[11px] text-muted-foreground truncate">
                {publishedCharacters.length > 0
                  ? `${publishedCharacters.length} character ${publishedCharacters.length === 1 ? 'profile' : 'profiles'}`
                  : 'View character cast & traits'}
              </p>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
        </Link>

        <Separator className="opacity-40" />

        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-headline font-bold">Table of Contents</h2>
            <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground bg-muted px-2.5 py-1 rounded-full">
              {totalPublishedChapters} {totalPublishedChapters === 1 ? 'Part' : 'Parts'}
            </span>
          </div>
          {publishedChapters.length > 0 ? (
            <div className="border border-border/50 rounded-2xl overflow-hidden bg-card/50">
              <ul className="divide-y divide-border/40">
                {publishedChapters
                  .sort((a, b) => a.order - b.order)
                  .map((chapter) => (
                    <li key={chapter.id}>
                      <Link href={`/stories/${story.id}/read/${chapter.id}`} onClick={onClose} passHref>
                        <div className="block p-4 hover:bg-primary/5 transition-all cursor-pointer group">
                          <div className="flex justify-between items-center gap-3">
                            <span className="font-bold text-sm text-foreground group-hover:text-primary transition-colors truncate">
                              {chapter.order}. {chapter.title}
                              {chapter.accessType === 'premium' && (
                                <Lock className="h-3 w-3 text-yellow-500 inline ml-2" />
                              )}
                            </span>
                            <ChevronRight className="h-4 w-4 text-muted-foreground/40 group-hover:text-primary shrink-0" />
                          </div>
                        </div>
                      </Link>
                    </li>
                  ))}
              </ul>
            </div>
          ) : (
            <p className="text-muted-foreground text-center py-10 bg-muted/20 rounded-2xl border border-dashed text-sm">
              No chapters published yet.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}


export default function StoryPreviewDrawer() {
  const { storyId, isOpen, onClose } = useStoryPreview();

  return (
    <Drawer open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DrawerContent className="max-h-[90vh] border-none rounded-t-[32px] bg-background">
        <div className="mx-auto w-full max-w-lg md:max-w-3xl lg:max-w-4xl">
             <div className="mx-auto mt-4 w-12 h-1.5 flex-shrink-0 rounded-full bg-muted-foreground/20" />
            <div className="h-[80vh] md:h-[76vh] mt-4">
                <DrawerHeader className="sr-only">
                    <DrawerTitle>Story Preview</DrawerTitle>
                    <DrawerDescription>Manuscript Overview</DrawerDescription>
                </DrawerHeader>
                <ScrollArea className="h-full px-2 md:px-4">
                    {storyId && <StoryPreviewContent storyId={storyId} />}
                </ScrollArea>
            </div>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
