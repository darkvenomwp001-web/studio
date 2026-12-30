'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, BookOpen, Feather, Lock, ArrowLeft, Plus, HeartHandshake } from 'lucide-react';
import { canWriteStories, getAccountRoleLabel } from '@/lib/ownership';
import { useState, useEffect, useMemo, Suspense } from 'react';
import type { Story } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { auth, db } from '@/lib/firebase';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import DashboardStoryCard from '@/components/shared/DashboardStoryCard';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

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

  if (authLoading || (isLoadingStories && user)) {
    return (
      <div className="flex justify-center items-center h-[calc(100vh-10rem)]">
        <Loader2 className="h-9 w-9 animate-spin text-primary" />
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
          to view your stories.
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
    <div className="w-full min-w-0 pb-32 md:pb-14 animate-in fade-in duration-300 px-3 sm:px-6 lg:px-8 mt-4 sm:mt-6 max-w-6xl lg:max-w-7xl mx-auto">
      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <div className="flex items-center justify-between gap-2.5 sm:gap-4 mb-6 border-b border-border/40 pb-4">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Go back"
            onClick={() => {
              if (typeof window !== 'undefined' && window.history.length > 1) {
                router.back();
              } else {
                router.push('/');
              }
            }}
            className="h-11 w-11 rounded-full border border-border/50 bg-card/70 backdrop-blur-md text-foreground hover:bg-muted/80 shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>

          <TabsList className="bg-muted/50 p-1 rounded-full border border-border/50 flex-1 max-w-[310px] md:max-w-sm h-11">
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

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/settings/profile#support-donations"
              aria-label="Donations and Support Setup"
              title="Set up GCash, Maya, Bank QR & Donations"
              className="inline-flex items-center justify-center gap-1.5 h-11 px-3.5 rounded-full border border-border/60 bg-card/70 hover:bg-muted/80 text-xs font-semibold text-foreground transition-all shrink-0 whitespace-nowrap"
            >
              <HeartHandshake className="h-4 w-4 text-primary shrink-0" />
              <span className="hidden sm:inline">Donations &amp; QR</span>
            </Link>
            <Link
              href="/write/edit-details"
              aria-label="Create new story"
              title="Create new story"
              className="inline-flex items-center justify-center h-11 w-11 rounded-full bg-primary text-primary-foreground shadow-md shadow-primary/20 hover:bg-primary/90 active:scale-95 transition-all shrink-0"
            >
              <Plus className="h-5 w-5" />
            </Link>
          </div>
        </div>

        <TabsContent value="published" className="mt-0 focus-visible:outline-none">
          {publishedStories.length > 0 && (
            <div className="book-card-grid">
              {publishedStories.map((story) => (
                <DashboardStoryCard key={story.id} story={story} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="drafts" className="mt-0 focus-visible:outline-none">
          {draftStories.length > 0 && (
            <div className="book-card-grid">
              {draftStories.map((story) => (
                <DashboardStoryCard key={story.id} story={story} />
              ))}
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
        <div className="flex justify-center items-center h-screen bg-background">
          <Loader2 className="h-9 w-9 animate-spin text-primary" />
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}