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
  Palette,
  Pause,
  Play,
  BookOpen,
} from 'lucide-react';
import StoryCard from '@/components/shared/StoryCard';
import CompactStoryCard from '@/components/shared/CompactStoryCard';
import StorySpotlightOverlay, { type SpotlightStory } from '@/components/shared/StorySpotlightOverlay';
import { useAuth } from '@/hooks/useAuth';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import Image from 'next/image';
import type { Story, CarouselSlide } from '@/types';
import {
  getBannerAspectClass,
  getCarouselObjectPositionClass,
  getCarouselOverlayClass,
  getCarouselSlideScheduleState,
} from '@/lib/homepage-display';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import { useEffect, useMemo, useRef, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, query, where, orderBy, limit as firestoreLimit, doc, getDoc } from 'firebase/firestore';
import { AnimatedTabs, Tabs, TabsContent, ScrollBar } from '@/components/ui/tabs';
import Header from '@/components/layout/Header';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';
import StatusFeature from '@/components/status/StatusFeature';
import PromptCard from '@/components/shared/PromptCard';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious, type CarouselApi } from '@/components/ui/carousel';
import Autoplay from "embla-carousel-autoplay";
import AnnotationFeed from '@/components/annotations/AnnotationFeed';
import ThreadsFeed from '@/components/threads/ThreadsFeed';
import BroadcastFeed from '@/components/broadcast/BroadcastFeed';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';

function ForYouTabContent() {
  const { user } = useAuth();
  const isOnline = useOnlineStatus();
  const { config: displayConfig } = useHomepageDisplay();
  const [allStories, setAllStories] = useState<Story[]>([]);
  const [carouselSlides, setCarouselSlides] = useState<CarouselSlide[]>([]);
  const [isDataLoading, setIsDataLoading] = useState(true);
  const [activeReadingList, setActiveReadingList] = useState<any[]>([]);
  const [spotlightState, setSpotlightState] = useState<{ stories: SpotlightStory[]; index: number } | null>(null);
  const [carouselApi, setCarouselApi] = useState<CarouselApi>();
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [isUserPaused, setIsUserPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [failedSlideImages, setFailedSlideImages] = useState<Record<string, boolean>>({});

  const autoplayDelayMs = displayConfig.carouselAutoplayMs ?? 4500;
  const isAutoplayConfigured = displayConfig.carouselAutoplay !== false;
  const autoplayPlugins = useMemo(() => {
    if (!isAutoplayConfigured || prefersReducedMotion) return [];
    return [Autoplay({ delay: autoplayDelayMs, stopOnInteraction: false, stopOnMouseEnter: true })];
  }, [autoplayDelayMs, isAutoplayConfigured, prefersReducedMotion]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (!carouselApi) return;
    const handleSelect = () => {
      setActiveSlideIndex(carouselApi.selectedScrollSnap());
    };
    handleSelect();
    carouselApi.on('select', handleSelect);
    carouselApi.on('reInit', handleSelect);
    return () => {
      carouselApi.off('select', handleSelect);
      carouselApi.off('reInit', handleSelect);
    };
  }, [carouselApi]);

  useEffect(() => {
    const autoplayPlugin = carouselApi?.plugins()?.autoplay as
      | { play?: (jump?: boolean) => void; stop?: () => void }
      | undefined;
    if (!autoplayPlugin) return;

    const syncPlayback = () => {
      const hidden = typeof document !== 'undefined' && document.hidden;
      if (isUserPaused || hidden || !isOnline || prefersReducedMotion || !isAutoplayConfigured) {
        autoplayPlugin.stop?.();
      } else {
        autoplayPlugin.play?.();
      }
    };

    syncPlayback();
    document.addEventListener('visibilitychange', syncPlayback);
    return () => {
      document.removeEventListener('visibilitychange', syncPlayback);
    };
  }, [carouselApi, isUserPaused, isOnline, prefersReducedMotion, isAutoplayConfigured]);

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
      firestoreLimit(30)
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

  const nowMs = Date.now();
  const validSlides = carouselSlides.filter(
    (s) => s && !!s.imageUrl && !!s.ctaLink && getCarouselSlideScheduleState(s, nowMs) === 'live'
  );
  const trendingStories = [...allStories].filter(s => !!s).sort((a,b) => ((b.views || 0) + ((b as any).rating || 0) * 100) - ((a.views || 0) + ((a as any).rating || 0) * 100)).slice(0, 12);

  if (isDataLoading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-primary" /></div>;

  return (
    <div className="space-y-4 animate-in fade-in duration-700">
      {validSlides.length > 0 && (
        <div className="w-full max-w-[1440px] mx-auto md:px-6 lg:px-8">
          <Carousel
            setApi={setCarouselApi}
            plugins={autoplayPlugins}
            opts={{ loop: validSlides.length > 1 }}
            className="w-full relative group"
          >
            <CarouselContent className="-ml-0">
              {validSlides.map((slide, idx) => {
                const isCentered = slide.textAlign === 'center';
                const imageFailed = Boolean(failedSlideImages[slide.id]);
                return (
                  <CarouselItem key={slide.id} className="pl-0 basis-full">
                    <Link
                      href={slide.ctaLink || '/'}
                      style={{
                        borderBottomLeftRadius: `${displayConfig.bannerRadius}px`,
                        borderBottomRightRadius: `${displayConfig.bannerRadius}px`,
                      }}
                      className={cn(
                        'block relative overflow-hidden bg-zinc-950 md:rounded-t-[24px]',
                        getBannerAspectClass(displayConfig.bannerHeight)
                      )}
                    >
                      {!imageFailed ? (
                        <Image
                          src={slide.imageUrl}
                          alt={slide.title || 'Featured story banner'}
                          fill
                          priority={idx === 0}
                          sizes="(max-width: 768px) 100vw, 1440px"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedSlideImages((prev) => ({ ...prev, [slide.id]: true }))
                          }
                          className={cn(
                            'object-cover transition-transform duration-700 ease-out group-hover:scale-[1.02]',
                            getCarouselObjectPositionClass(slide.focalPoint)
                          )}
                        />
                      ) : (
                        <div className="absolute inset-0 bg-gradient-to-br from-zinc-900 via-zinc-800 to-stone-900 flex items-center justify-center">
                          <BookOpen className="h-12 w-12 text-white/20" />
                        </div>
                      )}

                      <div
                        className={cn(
                          'absolute inset-0 flex flex-col justify-end p-5 sm:p-8 lg:p-11',
                          getCarouselOverlayClass(slide.overlayOpacity),
                          isCentered ? 'items-center text-center' : 'items-start text-left'
                        )}
                      >
                        <div
                          className={cn(
                            'max-w-2xl space-y-1.5 sm:space-y-2.5 pb-5 sm:pb-3',
                            isCentered && 'flex flex-col items-center'
                          )}
                        >
                          {slide.kicker && (
                            <p className="text-[11px] sm:text-xs font-semibold tracking-wider text-white/85 uppercase">
                              {slide.kicker}
                            </p>
                          )}
                          {slide.title && (
                            <h2 className="font-headline text-xl sm:text-3xl lg:text-4xl font-bold leading-tight text-white text-balance drop-shadow-sm">
                              {slide.title}
                            </h2>
                          )}
                          {slide.subtitle && (
                            <p className="text-xs sm:text-sm text-white/85 line-clamp-2 max-w-xl leading-relaxed">
                              {slide.subtitle}
                            </p>
                          )}
                          <div className="pt-1.5 sm:pt-2">
                            <Button
                              size="sm"
                              className="rounded-full w-fit px-6 sm:px-9 h-9 sm:h-11 text-xs sm:text-sm font-bold shadow-xl"
                            >
                              {slide.ctaText || 'Read Now'}
                            </Button>
                          </div>
                        </div>
                      </div>
                    </Link>
                  </CarouselItem>
                );
              })}
            </CarouselContent>

            {validSlides.length > 1 && (
              <>
                <CarouselPrevious className="hidden md:flex left-4 h-10 w-10 bg-background/75 hover:bg-background/95 backdrop-blur-md border-border/50 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity" />
                <CarouselNext className="hidden md:flex right-4 h-10 w-10 bg-background/75 hover:bg-background/95 backdrop-blur-md border-border/50 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity" />

                {isAutoplayConfigured && !prefersReducedMotion && (
                  <button
                    type="button"
                    onClick={() => setIsUserPaused((p) => !p)}
                    aria-label={isUserPaused ? 'Resume slideshow autoplay' : 'Pause slideshow autoplay'}
                    className="hidden sm:inline-flex items-center justify-center absolute top-3.5 right-3.5 z-10 h-9 w-9 rounded-full bg-black/45 hover:bg-black/70 text-white backdrop-blur-md border border-white/15 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                  >
                    {isUserPaused ? <Play className="h-3.5 w-3.5 fill-current" /> : <Pause className="h-3.5 w-3.5" />}
                  </button>
                )}

                {displayConfig.showCarouselDots !== false && (
                  <div
                    className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/35 backdrop-blur-sm"
                    role="tablist"
                    aria-label="Featured banner slides"
                  >
                    {validSlides.map((slide, idx) => {
                      const isCurrent = idx === activeSlideIndex;
                      return (
                        <button
                          key={slide.id}
                          type="button"
                          role="tab"
                          aria-selected={isCurrent}
                          aria-label={`Go to slide ${idx + 1}: ${slide.title || 'Featured'}`}
                          onClick={() => carouselApi?.scrollTo(idx)}
                          className={cn(
                            'h-1.5 rounded-full transition-all duration-300',
                            isCurrent
                              ? 'w-6 bg-white'
                              : 'w-1.5 bg-white/45 hover:bg-white/75'
                          )}
                        />
                      );
                    })}
                  </div>
                )}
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
