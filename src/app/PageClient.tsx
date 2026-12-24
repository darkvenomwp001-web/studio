'use client'; 

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { 
  Loader2, 
  Sparkles, 
  ChevronRight,
  Flame,
  LayoutGrid,
  Quote,
  Radio,
  RefreshCw,
  AlertCircle,
  Palette
} from 'lucide-react';
import StoryCard from '@/components/shared/StoryCard';
import CompactStoryCard from '@/components/shared/CompactStoryCard';
import StorySpotlightOverlay, { type SpotlightStory } from '@/components/shared/StorySpotlightOverlay';
import { useAuth } from '@/hooks/useAuth';
import Image from 'next/image';
import type { Story, CarouselSlide } from '@/types';
import { getBannerAspectClass } from '@/lib/homepage-display';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import { useEffect, useRef, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, query, where, orderBy, limit as firestoreLimit, doc, getDoc } from 'firebase/firestore';
import { AnimatedTabs, Tabs, TabsContent, ScrollBar } from '@/components/ui/tabs';
import Header from '@/components/layout/Header';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';
import StatusFeature from '@/components/status/StatusFeature';
import PromptCard from '@/components/shared/PromptCard';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from '@/components/ui/carousel';
import Autoplay from "embla-carousel-autoplay";
import AnnotationFeed from '@/components/annotations/AnnotationFeed';
import ThreadsFeed from '@/components/threads/ThreadsFeed';
import BroadcastFeed from '@/components/broadcast/BroadcastFeed';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';

function ForYouTabContent() {
  const { user } = useAuth();
  const { config: displayConfig } = useHomepageDisplay();
  const [allStories, setAllStories] = useState<Story[]>([]);
  const [carouselSlides, setCarouselSlides] = useState<CarouselSlide[]>([]);
  const [isDataLoading, setIsDataLoading] = useState(true);
  const [activeReadingList, setActiveReadingList] = useState<any[]>([]);
  const [spotlightState, setSpotlightState] = useState<{ stories: SpotlightStory[]; index: number } | null>(null);
  const autoplayPlugin = useRef(
    Autoplay({ delay: 3000, stopOnInteraction: false, stopOnMouseEnter: true })
  );

  useEffect(() => {
    if (!db) {
      setIsDataLoading(false);
      return;
    }
    setIsDataLoading(true);

    const carouselQuery = query(
        collection(db, 'featuredCarousel'),
        where('isActive', '==', true),
        orderBy('order', 'asc')
    );
    const unsubCarousel = onSnapshot(carouselQuery, (snapshot) => {
        setCarouselSlides(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as CarouselSlide)));
    }, () => {
        setCarouselSlides([]);
    });

    const storiesQuery = query(
      collection(db, 'stories'),
      where('visibility', '==', 'Public'),
      orderBy('lastUpdated', 'desc'),
      firestoreLimit(50)
    );
    
    const unsubscribeStories = onSnapshot(storiesQuery, (snapshot) => {
      const fetchedStories = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Story));
      setAllStories(fetchedStories.filter(s => s && s.status !== 'Draft' && s.title));
      setIsDataLoading(false);
    }, () => {
        setIsDataLoading(false);
    });

    return () => {
      unsubCarousel();
      unsubscribeStories();
    };
  }, []);

  useEffect(() => {
    if (!db || !user?.readingList || user.readingList.length === 0) {
        setActiveReadingList((prev) => (prev.length === 0 ? prev : []));
        return;
    }

    let cancelled = false;
    const verifyReadingList = async () => {
        const ids = Array.from(
            new Set(
                user.readingList!
                    .filter((s) => s && s.id)
                    .map((s) => String(s.id).trim())
                    .filter(Boolean)
            )
        ).slice(0, 30);

        if (ids.length === 0) {
            if (!cancelled) setActiveReadingList([]);
            return;
        }

        try {
            const firestoreDb = db;
            if (!firestoreDb) return;
            const settled = await Promise.allSettled(
                ids.map((id) => getDoc(doc(firestoreDb, 'stories', id)))
            );
            if (cancelled) return;

            const existingIds = new Set<string>();
            settled.forEach((res) => {
                if (res.status === 'fulfilled' && res.value.exists()) {
                    existingIds.add(res.value.id);
                }
            });

            const uniqueMap = new Map<string, any>();
            for (const s of user.readingList!) {
              const cleanId = s?.id ? String(s.id).trim() : '';
              if (cleanId && existingIds.has(cleanId) && !uniqueMap.has(cleanId)) {
                uniqueMap.set(cleanId, { ...s, id: cleanId });
              }
            }
            setActiveReadingList(Array.from(uniqueMap.values()));
        } catch {
            if (!cancelled) setActiveReadingList([]);
        }
    };

    verifyReadingList();
    return () => {
        cancelled = true;
    };
  }, [user?.readingList]);

  const validSlides = carouselSlides.filter(s => s && !!s.imageUrl && !!s.ctaLink);
  const trendingStories = [...allStories].filter(s => !!s).sort((a,b) => ((b.views || 0) + ((b as any).rating || 0) * 100) - ((a.views || 0) + ((a as any).rating || 0) * 100)).slice(0, 12);

  if (isDataLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" /></div>;

  return (
    <div className="space-y-4 animate-in fade-in duration-700">
      {validSlides.length > 0 && (
        <div className="w-full max-w-[1440px] mx-auto md:px-6 lg:px-8">
          <Carousel plugins={[autoplayPlugin.current]} opts={{ loop: true }} className="w-full relative group">
              <CarouselContent className="-ml-0">
                  {validSlides.map(slide => (
                      <CarouselItem key={slide.id} className="pl-0 basis-full">
                          <Link
                            href={slide.ctaLink || '/'}
                            style={{
                              borderBottomLeftRadius: `${displayConfig.bannerRadius}px`,
                              borderBottomRightRadius: `${displayConfig.bannerRadius}px`,
                            }}
                            className={cn(
                              'block relative overflow-hidden bg-muted md:rounded-t-[24px]',
                              getBannerAspectClass(displayConfig.bannerHeight)
                            )}
                          >
                              <Image src={slide.imageUrl} alt={slide.title || ''} fill className="object-cover" />
                              <div className="absolute inset-0 bg-gradient-to-t from-background/80 to-transparent flex flex-col justify-end p-4 sm:p-8 lg:p-10">
                                  <Button size="sm" className="rounded-full w-fit px-5 sm:px-10 sm:h-11 sm:text-base font-bold shadow-xl">{(slide as any).ctaText || 'Read Now'}</Button>
                              </div>
                          </Link>
                      </CarouselItem>
                  ))}
              </CarouselContent>
              {validSlides.length > 1 && (
                <>
                  <CarouselPrevious className="hidden md:flex left-4 h-10 w-10 bg-background/75 hover:bg-background/95 backdrop-blur-md border-border/50 opacity-80 group-hover:opacity-100 transition-opacity" />
                  <CarouselNext className="hidden md:flex right-4 h-10 w-10 bg-background/75 hover:bg-background/95 backdrop-blur-md border-border/50 opacity-80 group-hover:opacity-100 transition-opacity" />
                </>
              )}
          </Carousel>
        </div>
      )}

      <div className="w-full min-w-0 max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 space-y-10 sm:space-y-12 pb-20 md:pb-6">
        {activeReadingList.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-headline font-bold">Continue Reading</h2>
              <Link href="/library" className="text-xs font-bold text-primary uppercase">View All</Link>
            </div>
            <div
              className="flex overflow-x-auto pb-4 scrollbar-hide"
              style={{ gap: `${displayConfig.cardGap}px` }}
            >
              {activeReadingList.slice(0, 10).map((story, idx) =>
                story && (
                  <CompactStoryCard
                    key={story.id}
                    story={story}
                    displayConfig={displayConfig}
                    onLongPress={() =>
                      setSpotlightState({
                        stories: activeReadingList.slice(0, 10),
                        index: idx,
                      })
                    }
                  />
                )
              )}
            </div>
          </section>
        )}

        {trendingStories.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-headline font-bold">Trending Now</h2>
              <Link href="/stories" className="text-xs font-bold text-primary uppercase">Explore All</Link>
            </div>
            <div
              className="flex overflow-x-auto pb-4 scrollbar-hide"
              style={{ gap: `${displayConfig.cardGap}px` }}
            >
              {trendingStories.map((story, idx) =>
                story && (
                  <StoryCard
                    key={story.id}
                    story={story}
                    displayConfig={displayConfig}
                    onLongPress={() =>
                      setSpotlightState({
                        stories: trendingStories,
                        index: idx,
                      })
                    }
                  />
                )
              )}
            </div>
          </section>
        )}
      </div>

      <StorySpotlightOverlay
        isOpen={Boolean(spotlightState)}
        stories={spotlightState?.stories || []}
        initialIndex={spotlightState?.index || 0}
        onClose={() => setSpotlightState(null)}
      />
    </div>
  );
}

const HOME_TABS = [
  { value: 'for-you', label: 'For You', icon: <Sparkles className="h-4 w-4" /> },
  { value: 'feed', label: 'Feed', icon: <LayoutGrid className="h-4 w-4" /> },
  { value: 'annotations', label: 'Highlights', icon: <Quote className="h-4 w-4" /> },
  { value: 'broadcast', label: 'Updates', icon: <Radio className="h-4 w-4" /> },
];

function HomeContent() {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState('for-you');

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const postParam = searchParams.get('postId');
    if (postParam) {
      setActiveTab('feed');
    } else if (tabParam && ['for-you', 'feed', 'annotations', 'broadcast'].includes(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  return (
    <>
      <Header />
      <main className="w-full min-w-0 pb-24 md:pb-12 pt-3 sm:pt-4">
        <div className="w-full min-w-0 max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8"><StatusFeature /></div>
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full min-w-0">
            <div className="w-full min-w-0 flex justify-center border-b border-border/40 pb-2 mb-4 px-2 sm:px-4"><AnimatedTabs tabs={HOME_TABS} activeTab={activeTab} /></div>
            <TabsContent value="for-you" className="mt-0 w-full min-w-0"><ForYouTabContent /></TabsContent>
            <TabsContent value="feed" className="w-full min-w-0 max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 mt-6 sm:mt-8"><ThreadsFeed /></TabsContent>
            <TabsContent value="annotations" className="w-full min-w-0 max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 mt-6 sm:mt-8"><AnnotationFeed /></TabsContent>
            <TabsContent value="broadcast" className="w-full min-w-0 max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 mt-6 sm:mt-8"><BroadcastFeed /></TabsContent>
        </Tabs>
      </main>
      <BottomNavigationBar />
    </>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" /></div>}>
      <HomeContent />
    </Suspense>
  );
}
