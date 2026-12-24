'use client';

import { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Header from '@/components/layout/Header';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  ArrowLeft,
  BookOpen,
  Eye,
  ListOrdered,
  Loader2,
  Info,
  Edit,
  Star,
  MessageSquare,
  BookmarkPlus,
  BookmarkCheck,
  Lock,
  ChevronRight,
  Share2,
  Calendar,
  DownloadCloud,
  CheckCircle2,
  Users,
} from 'lucide-react';
import type { Story } from '@/types';
import { normalizeStoryCompendium } from '@/lib/compendium';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { cn, formatCompactNumber } from '@/lib/utils';
import { db } from '@/lib/firebase';
import { doc, onSnapshot, collection, query, where } from 'firebase/firestore';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { getOfflineStory, isStorySavedOffline, parseSafeTimestamp, removeOfflineStory, saveStoryOffline } from '@/lib/offline-db';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import BookCoverImage from '@/components/shared/BookCoverImage';
import StorySeriesSection from '@/components/story/StorySeriesSection';

export default function StoryOverviewClient({ storyId }: { storyId: string }) {
  const router = useRouter();
  const { user, addToLibrary, removeFromLibrary } = useAuth();
  const { toast } = useToast();
  const { config: cfg, aspectRatioCss, shadowClass } = useHomepageDisplay();
  const isOnline = useOnlineStatus();
  const isOffline = !isOnline;

  const [story, setStory] = useState<Story | null>(null);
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
          }
          setIsLoading(false);
        })
        .catch(() => setIsLoading(false));
      return;
    }

    const storyDocRef = doc(db, 'stories', storyId);
    const unsubscribeStory = onSnapshot(
      storyDocRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const data = { id: docSnap.id, ...docSnap.data() } as Story;
          setStory(data);
        }
        setIsLoading(false);
      },
      async () => {
        const offlineStory = await getOfflineStory(storyId);
        if (offlineStory) {
          setStory(offlineStory);
        }
        setIsLoading(false);
      }
    );

    const commentsQuery = query(collection(db, 'comments'), where('storyId', '==', storyId));
    const unsubscribeComments = onSnapshot(
      commentsQuery,
      (snapshot) => {
        setCommentCount(snapshot.size);
      },
      () => {}
    );

    return () => {
      unsubscribeStory();
      unsubscribeComments();
    };
  }, [storyId, isOffline]);

  const publishedChapters = useMemo(() => {
    if (!story) return [];
    const authorId = story.author?.id;
    const isOwner = user && authorId && (authorId === user.id || story.collaboratorIds?.includes(user.id));

    return (story.chapters || [])
      .filter((ch) => {
        if (isOwner) return true;

        if (ch.scheduledAt) {
          const scheduledDate = parseSafeTimestamp(ch.scheduledAt);
          if (scheduledDate && scheduledDate > new Date()) return false;
        }

        return (
          ch.status === 'Published' ||
          ch.accessType === 'premium' ||
          (ch.accessType === 'exclusive' && user && ch.invitedUserIds?.includes(user.id))
        );
      })
      .sort((a, b) => a.order - b.order);
  }, [story, user]);

  const publishedCharacters = useMemo(() => {
    if (!story?.compendium) return [];
    return normalizeStoryCompendium(story.compendium, story.notes).characters.filter(
      (c) => c.isPublishedToReaders !== false
    );
  }, [story]);

  const handleReadClick = async () => {
    if (!story) return;
    const firstChapter = publishedChapters[0];
    if (firstChapter) {
      router.push(`/stories/${story.id}/read/${firstChapter.id}`);
    } else {
      toast({
        title: 'No Chapters Available',
        description: "This author hasn't published any public parts yet.",
      });
    }
  };

  const handleLibraryAction = () => {
    if (!story || isOffline) return;
    if (!user) {
      toast({
        title: 'Please Sign In',
        description: 'You must be logged in to manage your library.',
        variant: 'destructive',
      });
      router.push('/auth/signin');
      return;
    }

    const isInLibrary = user.readingList?.some((item) => item && item.id === story.id);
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

  const handleShare = async () => {
    if (!story) return;
    const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: story.title,
          text: `Read "${story.title}" by @${story.author?.username || 'author'}`,
          url: shareUrl,
        });
      } else if (typeof navigator !== 'undefined' && navigator.clipboard && shareUrl) {
        await navigator.clipboard.writeText(shareUrl);
        toast({ title: 'Link copied', description: 'Story link copied to your clipboard.' });
      }
    } catch {
      // ignore user cancel
    }
  };

  if (isLoading) {
    return (
      <>
        <Header />
        <div className="flex justify-center items-center min-h-[calc(100vh-12rem)]">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
        </div>
        <BottomNavigationBar />
      </>
    );
  }

  if (!story) {
    return (
      <>
        <Header />
        <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-4">
          <Info className="h-14 w-14 text-muted-foreground/30 mb-4" />
          <h2 className="text-2xl font-headline font-bold">Story Not Found</h2>
          <p className="text-muted-foreground mt-2 text-sm">
            The story you&apos;re looking for might be private or removed.
          </p>
          <Button onClick={() => router.push('/')} variant="outline" className="mt-6 rounded-full">
            Go Home
          </Button>
        </div>
        <BottomNavigationBar />
      </>
    );
  }

  const isInLibrary = user?.readingList?.some((item) => item && item.id === story.id);
  const totalVotes = story.chapters?.reduce((acc, chapter) => acc + (chapter.votes || 0), 0) || 0;
  const isOwnerOrCollaborator =
    user && (story.author?.id === user.id || story.collaboratorIds?.includes(user.id));

  return (
    <>
      <Header />
      <main className="w-full min-w-0 max-w-2xl md:max-w-4xl lg:max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-28 md:pb-14 space-y-6 lg:space-y-8 animate-in fade-in duration-500">
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              if (typeof window !== 'undefined' && window.history.length > 1) {
                router.back();
              } else {
                router.push('/');
              }
            }}
            className="h-9 rounded-full px-3 text-muted-foreground hover:text-foreground -ml-2 gap-1.5"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="text-xs font-semibold">Back</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleShare}
            className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground"
            aria-label="Share story"
          >
            <Share2 className="h-4 w-4" />
          </Button>
        </div>

        <div className="space-y-6 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-10 lg:items-start">
          {/* Left sticky column on desktop */}
          <div className="space-y-6 lg:col-span-4 lg:sticky lg:top-24">
            {/* Hero section matching homepage story preview card aesthetic */}
            <div className="flex flex-col sm:flex-row lg:flex-col items-center sm:items-start lg:items-center gap-5 sm:gap-7 lg:gap-5">
              <div
                style={{
                  aspectRatio: aspectRatioCss,
                  borderRadius: `${cfg.cardRadius}px`,
                }}
                className={cn(
                  'relative w-28 sm:w-36 lg:w-full lg:max-w-[260px] flex-shrink-0 overflow-hidden bg-muted group',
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

              <div className="flex flex-col items-center sm:items-start lg:items-center flex-grow min-w-0 w-full text-center sm:text-left lg:text-center">
                <h1 className="lg:hidden text-2xl sm:text-3xl font-headline font-bold text-foreground leading-tight tracking-tight [overflow-wrap:anywhere]">
                  {story.title}
                </h1>
                <Link
                  href={isOffline ? '#' : `/profile/${story.author?.id || 'unknown'}`}
                  onClick={(e) => {
                    if (isOffline) e.preventDefault();
                  }}
                  className={cn(
                    'lg:hidden inline-flex items-center gap-1.5 text-sm sm:text-base text-muted-foreground hover:text-primary transition-colors mt-1',
                    isOffline && 'pointer-events-none opacity-60'
                  )}
                >
                  <span>by</span>
                  <span className="font-semibold text-foreground/90 hover:underline">
                    @{story.author?.username || 'unknown'}
                  </span>
                </Link>

                <div className="lg:hidden flex flex-wrap items-center justify-center sm:justify-start gap-1.5 mt-3">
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
                  <Badge
                    variant="outline"
                    className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-muted/40 text-muted-foreground border-border/60"
                  >
                    {story.copyrightType === 'creative-commons'
                      ? 'Creative Commons'
                      : story.copyrightType === 'public-archive'
                        ? 'Open Archive'
                        : 'All Rights Reserved'}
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

                <div className="flex items-center justify-center sm:justify-start lg:justify-center gap-2 mt-5 lg:mt-0 flex-wrap w-full">
                  <Button
                    size="lg"
                    className="bg-primary hover:bg-primary/90 text-primary-foreground h-11 px-7 lg:w-full rounded-full shadow-lg font-semibold"
                    onClick={handleReadClick}
                  >
                    <BookOpen className="mr-2 h-4 w-4" /> Start Reading
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    disabled={isOffline}
                    className="rounded-full h-11 w-11 border-border/60 hover:bg-muted shrink-0"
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
                        'rounded-full h-11 w-11 border-border/60 hover:bg-muted shrink-0',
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
                  {isOwnerOrCollaborator && !isOffline && (
                    <Link href={`/write/edit-details?storyId=${story.id}`} passHref>
                      <Button
                        size="icon"
                        variant="outline"
                        className="rounded-full h-11 w-11 border-border/60 hover:bg-muted shrink-0"
                        title="Edit Story"
                      >
                        <Edit className="h-5 w-5 text-muted-foreground" />
                      </Button>
                    </Link>
                  )}
                </div>
              </div>
            </div>

            {/* Unified 4-column single-row stats bar */}
            <div className="grid grid-cols-4 lg:grid-cols-2 gap-2 lg:gap-4 text-center py-4 border-y border-border/40 lg:border lg:rounded-2xl lg:bg-card/50">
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
                    {formatCompactNumber(commentCount || 0)}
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
                    {formatCompactNumber(publishedChapters.length || 0)}
                  </strong>
                </div>
                <span className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground mt-1">
                  Parts
                </span>
              </div>
            </div>

            {/* Character Profiles Reader Navigation (desktop sidebar placement) */}
            <Link
              href={`/stories/${story.id}/characters`}
              className="hidden lg:flex group items-center justify-between gap-4 rounded-2xl border border-border/60 bg-card/70 hover:bg-primary/5 hover:border-primary/35 p-4 transition-all"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="h-11 w-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Users className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-headline font-bold text-sm sm:text-base text-foreground group-hover:text-primary transition-colors">
                    Character Profiles
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {publishedCharacters.length > 0
                      ? `Meet the cast (${publishedCharacters.length} ${publishedCharacters.length === 1 ? 'profile' : 'profiles'})`
                      : 'Explore character bios, traits, and connections'}
                  </p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0" />
            </Link>
          </div>

          {/* Right main column on desktop */}
          <div className="space-y-6 lg:col-span-8 min-w-0">
            <div className="hidden lg:block space-y-3">
              <h1 className="text-4xl font-headline font-bold text-foreground leading-tight tracking-tight [overflow-wrap:anywhere]">
                {story.title}
              </h1>
              <Link
                href={isOffline ? '#' : `/profile/${story.author?.id || 'unknown'}`}
                onClick={(e) => {
                  if (isOffline) e.preventDefault();
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 text-base text-muted-foreground hover:text-primary transition-colors',
                  isOffline && 'pointer-events-none opacity-60'
                )}
              >
                <span>by</span>
                <span className="font-semibold text-foreground/90 hover:underline">
                  @{story.author?.username || 'unknown'}
                </span>
              </Link>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {story.genre && (
                  <Badge
                    variant="outline"
                    className="bg-primary/5 text-primary border-primary/20 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider"
                  >
                    {story.genre}
                  </Badge>
                )}
                <Badge
                  variant="outline"
                  className={cn(
                    'px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider',
                    story.status === 'Completed'
                      ? 'bg-green-500/10 text-green-500 border-green-500/20'
                      : 'bg-blue-500/10 text-blue-500 border-blue-500/20'
                  )}
                >
                  {story.status || 'Ongoing'}
                </Badge>
                <Badge
                  variant="outline"
                  className="px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-muted/40 text-muted-foreground border-border/60"
                >
                  {story.copyrightType === 'creative-commons'
                    ? 'Creative Commons'
                    : story.copyrightType === 'public-archive'
                      ? 'Open Archive'
                      : 'All Rights Reserved'}
                </Badge>
                {story.protectCopying && (
                  <Badge
                    variant="outline"
                    className="px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-600 border-emerald-500/20 gap-1"
                  >
                    <Lock className="h-3 w-3" /> Protected
                  </Badge>
                )}
              </div>
            </div>

            {/* Summary */}
            <div className="space-y-2.5">
              <h2 className="text-lg font-headline font-bold text-foreground">Summary</h2>
              <div className="prose prose-sm dark:prose-invert max-w-none">
                <p
                  className={cn(
                    'whitespace-pre-line text-muted-foreground leading-relaxed text-sm sm:text-base transition-all duration-300',
                    !isDescriptionExpanded && 'line-clamp-5 lg:line-clamp-none'
                  )}
                >
                  {story.summary || "This author hasn't provided a summary for this story yet."}
                </p>
                {story.summary && story.summary.length > 200 && (
                  <Button
                    variant="link"
                    onClick={() => setIsDescriptionExpanded(!isDescriptionExpanded)}
                    className="lg:hidden p-0 h-auto text-xs text-primary font-bold uppercase mt-1 hover:no-underline"
                  >
                    {isDescriptionExpanded ? 'Show Less' : 'Show More'}
                  </Button>
                )}
              </div>
            </div>

            {/* Series */}
            <StorySeriesSection story={story} isOffline={isOffline} variant="page" />

            {/* Character Profiles Reader Navigation (mobile & tablet placement) */}
            <Link
              href={`/stories/${story.id}/characters`}
              className="lg:hidden group flex items-center justify-between gap-4 rounded-2xl border border-border/60 bg-card/70 hover:bg-primary/5 hover:border-primary/35 p-4 transition-all"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="h-11 w-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <Users className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="font-headline font-bold text-sm sm:text-base text-foreground group-hover:text-primary transition-colors">
                    Character Profiles
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {publishedCharacters.length > 0
                      ? `Meet the cast (${publishedCharacters.length} ${publishedCharacters.length === 1 ? 'profile' : 'profiles'})`
                      : 'Explore character bios, traits, and connections'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {publishedCharacters.length > 0 && (
                  <div className="hidden sm:flex -space-x-2">
                    {publishedCharacters.slice(0, 3).map((ch) => (
                      <div
                        key={ch.id}
                        className="h-7 w-7 rounded-full border-2 border-background bg-muted overflow-hidden flex items-center justify-center"
                      >
                        {ch.portraitUrl ? (
                          <img src={ch.portraitUrl} alt={ch.name} className="h-full w-full object-cover" />
                        ) : (
                          <span className="text-[9px] font-bold text-muted-foreground">
                            {(ch.name || '?')[0]}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
              </div>
            </Link>

            <Separator className="opacity-40" />

            {/* Table of Contents */}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-headline font-bold text-foreground">Table of Contents</h2>
                <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground bg-muted px-2.5 py-1 rounded-full">
                  {publishedChapters.length} {publishedChapters.length === 1 ? 'Part' : 'Parts'}
                </span>
              </div>

              {publishedChapters.length > 0 ? (
                <div className="border border-border/50 rounded-2xl overflow-hidden bg-card/50">
                  <ul className="divide-y divide-border/40">
                    {publishedChapters.map((chapter) => (
                      <li key={chapter.id}>
                        <Link
                          href={`/stories/${story.id}/read/${chapter.id}`}
                          className="group block p-4 hover:bg-primary/5 transition-all"
                        >
                          <div className="flex justify-between items-center gap-3">
                            <span className="font-bold text-sm text-foreground group-hover:text-primary transition-colors flex items-center gap-2 min-w-0 truncate">
                              <span className="truncate">
                                {chapter.order}. {chapter.title}
                              </span>
                              {(chapter.accessType === 'premium' || chapter.accessType === 'exclusive') && (
                                <Lock className="h-3.5 w-3.5 text-yellow-500 shrink-0" />
                              )}
                              {chapter.scheduledAt && <Calendar className="h-3.5 w-3.5 text-primary shrink-0" />}
                            </span>
                            <ChevronRight className="h-4 w-4 text-muted-foreground/40 group-hover:text-primary shrink-0 transition-transform group-hover:translate-x-0.5" />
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
      </main>
      <BottomNavigationBar />
    </>
  );
}
