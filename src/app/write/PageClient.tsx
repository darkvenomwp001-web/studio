'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  PlusCircle,
  Loader2,
  BookOpen,
  Feather,
  TrendingUp,
  Heart,
  Lock,
  BarChart3,
  User as UserIcon,
} from 'lucide-react';
import { canWriteStories, getAccountRoleLabel } from '@/lib/ownership';
import { useState, useEffect, useMemo, Suspense } from 'react';
import type { Story } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { auth, db } from '@/lib/firebase';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import DashboardStoryCard from '@/components/shared/DashboardStoryCard';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatCompactNumber } from '@/lib/utils';

function DashboardContent() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [userStories, setUserStories] = useState<Story[]>([]);
  const [isLoadingStories, setIsLoadingStories] = useState(true);

  const initialTab = searchParams.get('tab') === 'drafts' ? 'drafts' : 'published';
  const [activeTab, setActiveTab] = useState<'published' | 'drafts'>(initialTab);

  useEffect(() => {
    const param = searchParams.get('tab');
    if (param === 'drafts' || param === 'published') {
      setActiveTab(param);
    }
  }, [searchParams]);

  const handleTabChange = (val: string) => {
    const next = val === 'drafts' ? 'drafts' : 'published';
    setActiveTab(next);
    router.replace(`/write?tab=${next}`, { scroll: false });
  };

  useEffect(() => {
    if (user && !authLoading && db && auth?.currentUser) {
      setIsLoadingStories(true);

      const storiesCollectionRef = collection(db, 'stories');
      const authorQuery = query(storiesCollectionRef, where('author.id', '==', user.id));
      const collaboratorQuery = query(storiesCollectionRef, where('collaboratorIds', 'array-contains', user.id));

      const mapDocToStory = (docSnap: any): Story => {
        const data = docSnap.data();
        let isoDate = '';
        if (data.lastUpdated) {
          if (typeof data.lastUpdated.toDate === 'function') {
            isoDate = data.lastUpdated.toDate().toISOString();
          } else {
            isoDate = new Date(data.lastUpdated).toISOString();
          }
        }

        const authorData = data.author
          ? {
              id: data.author.id || 'unknown',
              username: data.author.username || 'Unknown Author',
              displayName: data.author.displayName,
              avatarUrl: data.author.avatarUrl,
            }
          : { id: 'unknown', username: 'Unknown Author' };

        return {
          id: docSnap.id,
          ...data,
          author: authorData,
          lastUpdated: isoDate,
          chapters: data.chapters || [],
          tags: data.tags || [],
        } as Story;
      };

      let authoredStories: Story[] = [];
      let collaboratingStories: Story[] = [];

      const combineAndSetStories = () => {
        const allStoriesMap = new Map<string, Story>();
        [...authoredStories, ...collaboratingStories].forEach((story) => {
          allStoriesMap.set(story.id, story);
        });
        const combined = Array.from(allStoriesMap.values());
        combined.sort((a, b) => new Date(b.lastUpdated).getTime() - new Date(a.lastUpdated).getTime());
        setUserStories(combined);
      };

      const unsubscribeAuthor = onSnapshot(
        authorQuery,
        (querySnapshot) => {
          authoredStories = querySnapshot.docs.map(mapDocToStory);
          combineAndSetStories();
          setIsLoadingStories(false);
        },
        () => {
          setIsLoadingStories(false);
        }
      );

      const unsubscribeCollaborator = onSnapshot(
        collaboratorQuery,
        (querySnapshot) => {
          collaboratingStories = querySnapshot.docs.map(mapDocToStory);
          combineAndSetStories();
          setIsLoadingStories(false);
        },
        () => {
          setIsLoadingStories(false);
        }
      );

      return () => {
        unsubscribeAuthor();
        unsubscribeCollaborator();
      };
    } else if (!authLoading && (!user || !auth?.currentUser)) {
      setIsLoadingStories(false);
      setUserStories([]);
    }
  }, [user?.id, authLoading]);

  const { publishedStories, draftStories } = useMemo(() => {
    const published = userStories.filter((s) => s.status !== 'Draft' && s.visibility === 'Public');
    const drafts = userStories.filter((s) => s.status === 'Draft' || s.visibility !== 'Public');
    return { publishedStories: published, draftStories: drafts };
  }, [userStories]);

  const totalVotes = useMemo(() => {
    return userStories.reduce((acc, story) => {
      return acc + (story.chapters?.reduce((cAcc, ch) => cAcc + (ch.votes || 0), 0) || 0);
    }, 0);
  }, [userStories]);

  const totalReads = useMemo(() => {
    return userStories.reduce((acc, story) => acc + (story.views || 0), 0);
  }, [userStories]);

  if (authLoading || (isLoadingStories && user)) {
    return (
      <div className="flex flex-col justify-center items-center h-[calc(100vh-10rem)] gap-4">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <p className="text-xs font-medium text-muted-foreground">Loading Writer Studio...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="space-y-6 text-center py-20 px-4 animate-in fade-in duration-500">
        <div className="bg-muted/30 w-20 h-20 rounded-full flex items-center justify-center mx-auto">
          <Feather className="h-9 w-9 text-muted-foreground/40" />
        </div>
        <h1 className="text-3xl font-headline font-bold text-foreground">Writer Studio</h1>
        <p className="text-sm text-muted-foreground max-w-xs mx-auto">
          Please{' '}
          <Link href="/auth/signin" className="text-primary font-bold hover:underline">
            sign in
          </Link>{' '}
          to write and manage your stories.
        </p>
      </div>
    );
  }

  if (!canWriteStories(user)) {
    return (
      <div className="max-w-lg mx-auto py-20 px-4 text-center space-y-6 animate-in fade-in duration-500">
        <div className="bg-primary/10 w-20 h-20 rounded-2xl flex items-center justify-center mx-auto text-primary">
          <Lock className="h-9 w-9" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold text-primary">Account Role: {getAccountRoleLabel(user)}</p>
          <h1 className="text-2xl sm:text-3xl font-headline font-bold text-foreground">Writer Approval Required</h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Your account is currently a Reader account. Submit the Writer Application on your profile to unlock story creation and publishing once approved.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href={`/profile/${user.id}?tab=works`}>
            <Button className="min-h-[44px] rounded-xl px-6 font-semibold">Apply for Writer Access</Button>
          </Link>
          <Link href="/">
            <Button variant="outline" className="min-h-[44px] rounded-xl px-6 font-semibold">Explore Stories</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 space-y-6 pb-32 animate-in fade-in duration-500 px-3 sm:px-6 mt-4 sm:mt-6 max-w-6xl mx-auto">
      {/* Studio Header */}
      <header className="flex flex-col sm:flex-row items-center justify-between p-5 sm:p-6 bg-card/70 backdrop-blur-2xl rounded-3xl border border-border/60 shadow-sm gap-4">
        <div className="flex items-center gap-4 text-center sm:text-left">
          <div className="p-3 bg-primary/10 rounded-2xl hidden sm:block">
            <Feather className="h-6 w-6 text-primary" />
          </div>
          <div className="space-y-0.5">
            <h1 className="text-2xl md:text-3xl font-headline font-bold tracking-tight">Writer Studio</h1>
            <p className="text-xs text-muted-foreground">Manage your published stories and private drafts.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button asChild variant="outline" size="sm" className="rounded-full font-bold text-xs gap-1.5 h-10 px-4">
            <Link href="/settings/echoes">
              <BarChart3 className="h-4 w-4 text-amber-500" />
              Writer Stats
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="rounded-full font-bold text-xs gap-1.5 h-10 px-4">
            <Link href={`/profile/${user.id}?tab=works`}>
              <UserIcon className="h-4 w-4 text-primary" />
              My Profile
            </Link>
          </Button>
          <Button asChild size="sm" className="rounded-full shadow-md shadow-primary/20 gap-1.5 font-bold text-xs h-10 px-5">
            <Link href="/write/edit-details">
              <PlusCircle className="h-4 w-4" />
              New Story
            </Link>
          </Button>
        </div>
      </header>

      {/* Quick Totals Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="flex items-center gap-3 bg-card/70 px-4 py-3 rounded-2xl border border-border/50">
          <BookOpen className="h-5 w-5 text-primary shrink-0" />
          <div>
            <p className="text-base font-bold leading-none">{publishedStories.length}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Published</p>
          </div>
        </div>

        <div className="flex items-center gap-3 bg-card/70 px-4 py-3 rounded-2xl border border-border/50">
          <Feather className="h-5 w-5 text-muted-foreground shrink-0" />
          <div>
            <p className="text-base font-bold leading-none">{draftStories.length}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Drafts</p>
          </div>
        </div>

        <div className="flex items-center gap-3 bg-card/70 px-4 py-3 rounded-2xl border border-border/50">
          <TrendingUp className="h-5 w-5 text-blue-500 shrink-0" />
          <div>
            <p className="text-base font-bold leading-none">{totalReads > 0 ? formatCompactNumber(totalReads) : '0'}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Total Reads</p>
          </div>
        </div>

        <div className="flex items-center gap-3 bg-card/70 px-4 py-3 rounded-2xl border border-border/50">
          <Heart className="h-5 w-5 text-rose-500 shrink-0" />
          <div>
            <p className="text-base font-bold leading-none">{totalVotes > 0 ? formatCompactNumber(totalVotes) : '0'}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">Total Votes</p>
          </div>
        </div>
      </div>

      {/* 2-Button Toolbar: Published & Drafts */}
      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <div className="flex flex-col sm:flex-row justify-between items-center mb-6 gap-4 border-b border-border/40 pb-4">
          <TabsList className="bg-muted/50 p-1 rounded-full border border-border/50 w-full max-w-[360px] h-11">
            <TabsTrigger
              value="published"
              className="rounded-full font-bold text-xs flex-1 gap-2 data-[state=active]:bg-background data-[state=active]:shadow-sm transition-all"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Published
              <Badge variant="secondary" className="h-5 px-1.5 font-bold min-w-[20px] bg-primary/10 text-primary border-none text-[10px]">
                {publishedStories.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="drafts"
              className="rounded-full font-bold text-xs flex-1 gap-2 data-[state=active]:bg-background data-[state=active]:shadow-sm transition-all"
            >
              <Feather className="h-3.5 w-3.5" />
              Drafts
              <Badge variant="secondary" className="h-5 px-1.5 font-bold min-w-[20px] bg-muted-foreground/15 text-muted-foreground border-none text-[10px]">
                {draftStories.length}
              </Badge>
            </TabsTrigger>
          </TabsList>

          <p className="text-xs text-muted-foreground">
            {activeTab === 'published'
              ? 'Stories visible to readers on DVHIDEOUT'
              : 'Private works-in-progress only visible to you'}
          </p>
        </div>

        <TabsContent value="published" className="mt-0 focus-visible:outline-none animate-in fade-in slide-in-from-bottom-2 duration-300">
          {publishedStories.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-5 gap-y-10">
              {publishedStories.map((story) => (
                <DashboardStoryCard key={story.id} story={story} />
              ))}
            </div>
          ) : (
            <div className="text-center py-24 bg-card/30 rounded-3xl border-2 border-dashed border-border/50 max-w-xl mx-auto flex flex-col items-center gap-4 px-6">
              <div className="p-5 rounded-full bg-muted/40">
                <BookOpen className="h-9 w-9 text-muted-foreground/40" />
              </div>
              <div className="space-y-1">
                <p className="text-xl font-headline font-bold text-foreground">No published stories yet</p>
                <p className="text-xs text-muted-foreground max-w-xs">
                  Start a new story or publish one of your drafts when you are ready to share it.
                </p>
              </div>
              <Button asChild className="rounded-full font-bold text-xs px-6">
                <Link href="/write/edit-details">Create New Story</Link>
              </Button>
            </div>
          )}
        </TabsContent>

        <TabsContent value="drafts" className="mt-0 focus-visible:outline-none animate-in fade-in slide-in-from-bottom-2 duration-300">
          {draftStories.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-5 gap-y-10">
              {draftStories.map((story) => (
                <DashboardStoryCard key={story.id} story={story} />
              ))}
            </div>
          ) : (
            <div className="text-center py-24 bg-card/30 rounded-3xl border-2 border-dashed border-border/50 max-w-xl mx-auto flex flex-col items-center gap-4 px-6">
              <div className="p-5 rounded-full bg-muted/40">
                <Feather className="h-9 w-9 text-muted-foreground/40" />
              </div>
              <div className="space-y-1">
                <p className="text-xl font-headline font-bold text-foreground">No drafts yet</p>
                <p className="text-xs text-muted-foreground max-w-xs">
                  Your private works-in-progress will stay safely saved here until you publish.
                </p>
              </div>
              <Button asChild variant="outline" className="rounded-full font-bold text-xs px-6">
                <Link href="/write/edit-details">Start a Draft</Link>
              </Button>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default function WriteDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col justify-center items-center h-screen bg-background gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
          <p className="text-xs font-medium text-muted-foreground">Opening Writer Studio...</p>
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}