'use client';

import { useState, useEffect, useRef, ChangeEvent } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useRouter } from 'next/navigation';
import {
  Loader2,
  Plus,
  Trash2,
  Save,
  ArrowLeft,
  ImagePlus,
  Search,
  LayoutGrid,
  Sparkles,
  UploadCloud,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  SlidersHorizontal,
  BookOpen,
  Copy,
  CalendarClock,
  Monitor,
  Smartphone,
  Wand2,
  AlignLeft,
  AlignCenter,
  Eye,
  EyeOff,
  Clock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { auth, db } from '@/lib/firebase';
import { uploadToCloudinary as uploadCloudinaryAsset } from '@/lib/cloudinary';
import {
  collection,
  query,
  orderBy,
  onSnapshot,
  doc,
  setDoc,
  deleteDoc,
  updateDoc,
  serverTimestamp,
  getDocs,
  where,
  limit,
  writeBatch,
} from 'firebase/firestore';
import type {
  CarouselFocalPoint,
  CarouselOverlayStrength,
  CarouselSlide,
  Story,
  HomepageDisplayConfig,
} from '@/types';
import {
  DEFAULT_HOMEPAGE_DISPLAY_CONFIG,
  WATTPAD_COMPACT_PRESET,
  SLIGHTLY_LARGER_PRESET,
  normalizeHomepageDisplayConfig,
  getAspectRatioCss,
  getBannerAspectClass,
  getCardShadowClass,
  getCarouselObjectPositionClass,
  getCarouselOverlayClass,
  getCarouselSlideScheduleState,
} from '@/lib/homepage-display';
import { useToast } from '@/hooks/use-toast';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { isAppOwner } from '@/lib/ownership';

const SAMPLE_PREVIEW_BOOKS = [
  { id: 'prev-1', title: 'Midnight Echoes', author: 'aria', genre: 'Romance', status: 'Ongoing', color: 'from-rose-500/70 to-amber-500/60' },
  { id: 'prev-2', title: 'Glass Horizon', author: 'leo', genre: 'Fantasy', status: 'Completed', color: 'from-indigo-500/70 to-sky-500/60' },
  { id: 'prev-3', title: 'Paper Hearts', author: 'maya', genre: 'Drama', status: 'Ongoing', color: 'from-emerald-500/70 to-teal-500/60' },
];

const FOCAL_OPTIONS: { value: CarouselFocalPoint; label: string }[] = [
  { value: 'top', label: 'Top' },
  { value: 'center', label: 'Center' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
];

const OVERLAY_OPTIONS: { value: CarouselOverlayStrength; label: string }[] = [
  { value: 'light', label: 'Light Scrim' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'deep', label: 'Deep Contrast' },
];

function toLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalDateTimeInput(val: string): string | null {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export default function CarouselAdminPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  const [slides, setSlides] = useState<CarouselSlide[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const [selectedSlide, setSelectedSlide] = useState<Partial<CarouselSlide> | null>(null);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [storySearch, setStorySearch] = useState('');
  const [storyResults, setStoryResults] = useState<Story[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const [isCurateOpen, setIsCurateOpen] = useState(false);
  const [curatedStories, setCuratedStories] = useState<Story[]>([]);
  const [isCurating, setIsCurating] = useState(false);

  const [displayConfig, setDisplayConfig] = useState<HomepageDisplayConfig>(DEFAULT_HOMEPAGE_DISPLAY_CONFIG);
  const [savingDisplay, setSavingDisplay] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const userId = user?.id;
  const userIsOwner = isAppOwner(user);

  useEffect(() => {
    if (authLoading) return;
    if (!userId || !userIsOwner) {
      router.push('/');
      return;
    }
    if (!db || !auth?.currentUser) {
      setIsLoading(false);
      return;
    }

    const q = query(collection(db, 'featuredCarousel'), orderBy('order', 'asc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setSlides(snap.docs.map((d) => ({ id: d.id, ...d.data() } as CarouselSlide)));
        setIsLoading(false);
      },
      () => {
        setIsLoading(false);
      }
    );

    const unsubDisplay = onSnapshot(
      doc(db, 'platformConfig', 'homepageDisplay'),
      (snap) => {
        if (snap.exists()) {
          setDisplayConfig(normalizeHomepageDisplayConfig(snap.data() as Partial<HomepageDisplayConfig>));
        }
      },
      () => {}
    );

    return () => {
      unsub();
      unsubDisplay();
    };
  }, [userId, userIsOwner, authLoading, router]);

  const handleSaveDisplayConfig = async (configToSave: HomepageDisplayConfig = displayConfig) => {
    if (!db) return;
    setSavingDisplay(true);
    try {
      const normalized = normalizeHomepageDisplayConfig(configToSave);
      await setDoc(
        doc(db, 'platformConfig', 'homepageDisplay'),
        {
          ...normalized,
          updatedAt: serverTimestamp(),
          updatedBy: user?.id || 'owner',
        },
        { merge: true }
      );
      setDisplayConfig(normalized);
      toast({
        title: 'Applied live across the entire app',
        description: 'Carousel playback, banner geometry, and book cover sizing are now synced.',
      });
    } catch {
      toast({
        variant: 'destructive',
        title: 'Could not save layout settings',
        description: 'Please check your permissions and try again.',
      });
    } finally {
      setSavingDisplay(false);
    }
  };

  const handleResetDisplayDefaults = async () => {
    setDisplayConfig(DEFAULT_HOMEPAGE_DISPLAY_CONFIG);
    await handleSaveDisplayConfig(DEFAULT_HOMEPAGE_DISPLAY_CONFIG);
  };

  const handleSearchStories = async () => {
    if (!db || !storySearch.trim()) return;
    setIsSearching(true);
    try {
      const q = query(
        collection(db, 'stories'),
        where('visibility', '==', 'Public'),
        limit(40)
      );
      const snap = await getDocs(q);
      const term = storySearch.toLowerCase();
      const matched = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Story))
        .filter(
          (s) =>
            s.status !== 'Draft' &&
            (s.title?.toLowerCase().includes(term) ||
              s.author?.username?.toLowerCase().includes(term) ||
              s.genre?.toLowerCase().includes(term))
        )
        .slice(0, 8);
      setStoryResults(matched);
    } catch {
      toast({ variant: 'destructive', title: 'Search failed' });
    } finally {
      setIsSearching(false);
    }
  };

  const handleOpenAutoCurate = async () => {
    setIsCurateOpen(true);
    if (!db) return;
    setIsCurating(true);
    try {
      const q = query(
        collection(db, 'stories'),
        where('visibility', '==', 'Public'),
        orderBy('lastUpdated', 'desc'),
        limit(30)
      );
      const snap = await getDocs(q);
      const ranked = snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as Story))
        .filter((s) => s.status !== 'Draft' && Boolean(s.title))
        .sort(
          (a, b) =>
            (b.views || 0) + (b.rating || 0) * 100 - ((a.views || 0) + (a.rating || 0) * 100)
        )
        .slice(0, 12);
      setCuratedStories(ranked);
    } catch {
      toast({ variant: 'destructive', title: 'Could not load trending stories' });
    } finally {
      setIsCurating(false);
    }
  };

  const handleStageStoryAsSlide = (story: Story) => {
    const snippet = story.summary?.trim()
      ? story.summary.trim().slice(0, 120)
      : `Written by @${story.author?.username || 'creator'}`;
    setSelectedSlide({
      title: story.title,
      subtitle: snippet,
      kicker: story.genre ? `Featured · ${story.genre}` : 'Featured Story',
      imageUrl: story.coverImageUrl || '',
      ctaLink: `/stories/${story.id}`,
      ctaText: 'Read Now',
      focalPoint: 'center',
      textAlign: 'left',
      overlayOpacity: 'balanced',
      storyId: story.id,
      isActive: true,
      order: slides.length,
    });
    setIsCurateOpen(false);
    toast({
      title: 'Slide staged from story',
      description: 'Review focal crop or upload a custom wide banner before saving.',
    });
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedSlide) return;
    setIsUploading(true);
    try {
      const url = await uploadCloudinaryAsset(file, 'image');
      setSelectedSlide((prev) => (prev ? { ...prev, imageUrl: url } : null));
      toast({ title: 'Banner image uploaded' });
    } catch {
      toast({ variant: 'destructive', title: 'Upload failed' });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveSlide = async () => {
    if (!db || !selectedSlide) return;
    if (!selectedSlide.imageUrl || !selectedSlide.ctaLink) {
      toast({
        variant: 'destructive',
        title: 'Missing details',
        description: 'Please add both a banner image and a destination link.',
      });
      return;
    }

    if (selectedSlide.startAt && selectedSlide.endAt) {
      const sMs = Date.parse(selectedSlide.startAt);
      const eMs = Date.parse(selectedSlide.endAt);
      if (Number.isFinite(sMs) && Number.isFinite(eMs) && eMs <= sMs) {
        toast({
          variant: 'destructive',
          title: 'Invalid schedule window',
          description: 'End time must be after the go-live start time.',
        });
        return;
      }
    }

    setIsSaving(true);
    try {
      const isNew = !selectedSlide.id;
      const slideId = selectedSlide.id || doc(collection(db, 'featuredCarousel')).id;
      const orderVal =
        typeof selectedSlide.order === 'number' ? selectedSlide.order : slides.length;
      await setDoc(
        doc(db, 'featuredCarousel', slideId),
        {
          title: (selectedSlide.title || '').trim() || 'Featured Story',
          subtitle: (selectedSlide.subtitle || '').trim(),
          kicker: (selectedSlide.kicker || '').trim(),
          imageUrl: selectedSlide.imageUrl.trim(),
          ctaLink: selectedSlide.ctaLink.trim(),
          ctaText: (selectedSlide.ctaText || '').trim() || 'Read Now',
          focalPoint: selectedSlide.focalPoint || 'center',
          textAlign: selectedSlide.textAlign || 'left',
          overlayOpacity: selectedSlide.overlayOpacity || 'balanced',
          startAt: selectedSlide.startAt || null,
          endAt: selectedSlide.endAt || null,
          storyId: selectedSlide.storyId || '',
          isActive: selectedSlide.isActive !== false,
          order: orderVal,
          ...(isNew ? { createdAt: serverTimestamp() } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      toast({ title: isNew ? 'Slide published to studio' : 'Slide updated' });
      setSelectedSlide(null);
    } catch {
      toast({ variant: 'destructive', title: 'Could not save slide' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDuplicateSlide = async (slide: CarouselSlide) => {
    if (!db) return;
    try {
      const newId = doc(collection(db, 'featuredCarousel')).id;
      await setDoc(doc(db, 'featuredCarousel', newId), {
        title: `${slide.title || 'Featured Story'} (Copy)`,
        subtitle: slide.subtitle || '',
        kicker: slide.kicker || '',
        imageUrl: slide.imageUrl,
        ctaLink: slide.ctaLink,
        ctaText: slide.ctaText || 'Read Now',
        focalPoint: slide.focalPoint || 'center',
        textAlign: slide.textAlign || 'left',
        overlayOpacity: slide.overlayOpacity || 'balanced',
        startAt: slide.startAt || null,
        endAt: slide.endAt || null,
        storyId: slide.storyId || '',
        isActive: false,
        order: slides.length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      toast({
        title: 'Slide duplicated as hidden draft',
        description: 'Adjust schedule or banner art and toggle Visible when ready.',
      });
    } catch {
      toast({ variant: 'destructive', title: 'Could not duplicate slide' });
    }
  };

  const handleDeleteSlide = async (id: string) => {
    if (!db) return;
    try {
      await deleteDoc(doc(db, 'featuredCarousel', id));
      if (selectedSlide?.id === id) setSelectedSlide(null);
      toast({ title: 'Slide removed' });
    } catch {
      toast({ variant: 'destructive', title: 'Could not delete slide' });
    }
  };

  const handleMoveSlide = async (index: number, direction: -1 | 1) => {
    if (!db) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= slides.length) return;
    const updated = [...slides];
    const temp = updated[index];
    updated[index] = updated[targetIdx];
    updated[targetIdx] = temp;

    try {
      const batch = writeBatch(db);
      updated.forEach((slide, i) => {
        batch.update(doc(db, 'featuredCarousel', slide.id), { order: i });
      });
      await batch.commit();
    } catch {
      toast({ variant: 'destructive', title: 'Could not reorder slides' });
    }
  };

  const handleToggleSlideActive = async (slide: CarouselSlide) => {
    if (!db) return;
    try {
      await updateDoc(doc(db, 'featuredCarousel', slide.id), {
        isActive: !slide.isActive,
      });
    } catch {
      toast({ variant: 'destructive', title: 'Could not update slide' });
    }
  };

  const applySchedulePreset = (preset: 'clear' | '48h' | '7d') => {
    if (!selectedSlide) return;
    if (preset === 'clear') {
      setSelectedSlide({ ...selectedSlide, startAt: null, endAt: null });
      return;
    }
    const now = new Date();
    const hours = preset === '48h' ? 48 : 24 * 7;
    const end = new Date(now.getTime() + hours * 60 * 60 * 1000);
    setSelectedSlide({
      ...selectedSlide,
      startAt: now.toISOString(),
      endAt: end.toISOString(),
    });
  };

  if (authLoading || isLoading) {
    return (
      <div className="flex justify-center items-center min-h-[calc(100vh-12rem)]">
        <Loader2 className="h-9 w-9 animate-spin text-primary" />
      </div>
    );
  }

  const liveSlidesCount = slides.filter((s) => getCarouselSlideScheduleState(s) === 'live').length;
  const scheduledSlidesCount = slides.filter((s) => getCarouselSlideScheduleState(s) === 'scheduled').length;

  return (
    <div className="w-full min-w-0 max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-28 space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="ghost"
          onClick={() => router.push('/settings')}
          className="-ml-2 text-muted-foreground hover:text-foreground font-bold text-xs gap-2 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Settings
        </Button>
        <div className="flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
          <span className="font-semibold text-foreground">{liveSlidesCount} live</span>
          <span aria-hidden="true">·</span>
          <span>{scheduledSlidesCount} scheduled</span>
          <span aria-hidden="true">·</span>
          <span>{slides.length} total</span>
        </div>
      </div>

      <header className="space-y-1.5">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-primary">
          <LayoutGrid className="h-4 w-4" />
          Carousel Studio
        </div>
        <h1 className="text-2xl sm:text-4xl font-headline font-bold text-balance">
          Homepage Banners &amp; Book Card Sizing
        </h1>
        <p className="text-sm text-muted-foreground max-w-2xl">
          Schedule editorial slides, preview desktop and phone framing, curate trending stories, and tune homepage carousel playback and book card styling live across the app.
        </p>
      </header>

      <Tabs defaultValue="slides" className="w-full space-y-6">
        <TabsList className="grid grid-cols-2 w-full max-w-md rounded-2xl p-1 h-12 bg-muted/60">
          <TabsTrigger value="slides" className="rounded-xl font-bold text-xs sm:text-sm gap-2 whitespace-nowrap shrink-0">
            <Sparkles className="h-4 w-4" />
            Featured Slides
          </TabsTrigger>
          <TabsTrigger value="cards" className="rounded-xl font-bold text-xs sm:text-sm gap-2 whitespace-nowrap shrink-0">
            <SlidersHorizontal className="h-4 w-4" />
            Cards, Banner &amp; Playback
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Featured Slides */}
        <TabsContent value="slides" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <Card className="lg:col-span-5 rounded-3xl border-border/60">
              <CardHeader className="flex flex-col gap-3 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="font-headline text-lg tabular-nums">
                      Slides ({slides.length})
                    </CardTitle>
                    <CardDescription>Reorder, schedule, duplicate, or toggle visibility.</CardDescription>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    className="rounded-full font-bold text-xs gap-1.5 whitespace-nowrap shrink-0"
                    onClick={() =>
                      setSelectedSlide({
                        title: '',
                        subtitle: '',
                        kicker: '',
                        imageUrl: '',
                        ctaLink: '/',
                        ctaText: 'Read Now',
                        focalPoint: 'center',
                        textAlign: 'left',
                        overlayOpacity: 'balanced',
                        startAt: null,
                        endAt: null,
                        isActive: true,
                        order: slides.length,
                      })
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Slide
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-full font-bold text-xs gap-1.5 whitespace-nowrap shrink-0"
                    onClick={handleOpenAutoCurate}
                  >
                    <Wand2 className="h-3.5 w-3.5 text-primary" />
                    Auto-Curate Top Stories
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {slides.length === 0 ? (
                  <div className="text-center py-8 space-y-3">
                    <p className="text-sm text-muted-foreground">
                      No slides yet. Create one manually or auto-curate from trending stories.
                    </p>
                  </div>
                ) : (
                  slides.map((slide, idx) => {
                    const schedState = getCarouselSlideScheduleState(slide);
                    return (
                      <div
                        key={slide.id}
                        className={cn(
                          'flex items-center gap-3 p-2.5 rounded-2xl border transition-all cursor-pointer',
                          selectedSlide?.id === slide.id
                            ? 'border-primary bg-primary/5'
                            : 'border-border/60 hover:bg-muted/40'
                        )}
                        onClick={() => setSelectedSlide(slide)}
                      >
                        <div className="relative h-14 w-24 rounded-xl overflow-hidden bg-muted shrink-0">
                          {slide.imageUrl && (
                            <Image
                              src={slide.imageUrl}
                              alt={slide.title || ''}
                              fill
                              referrerPolicy="no-referrer"
                              className={cn(
                                'object-cover',
                                getCarouselObjectPositionClass(slide.focalPoint)
                              )}
                            />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-xs sm:text-sm truncate">
                            {slide.title || 'Untitled Slide'}
                          </p>
                          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground truncate tabular-nums">
                            <span
                              className={cn(
                                'font-semibold inline-flex items-center gap-1',
                                schedState === 'live'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : schedState === 'scheduled'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : schedState === 'expired'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-muted-foreground'
                              )}
                            >
                              {schedState === 'live' && <Eye className="h-3 w-3" />}
                              {schedState === 'scheduled' && <Clock className="h-3 w-3" />}
                              {schedState === 'hidden' && <EyeOff className="h-3 w-3" />}
                              {schedState === 'live'
                                ? 'Live'
                                : schedState === 'scheduled'
                                ? 'Scheduled'
                                : schedState === 'expired'
                                ? 'Expired'
                                : 'Hidden'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{slide.ctaLink}</span>
                          </div>
                          <div
                            className="flex items-center gap-2 mt-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Switch
                              checked={slide.isActive !== false}
                              onCheckedChange={() => handleToggleSlideActive(slide)}
                            />
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDuplicateSlide(slide)}
                              title="Duplicate slide layout"
                              className="h-6 px-2 text-[10px] font-semibold text-muted-foreground hover:text-foreground gap-1 rounded-md"
                            >
                              <Copy className="h-3 w-3" />
                              Duplicate
                            </Button>
                          </div>
                        </div>
                        <div className="flex flex-col gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 rounded-full"
                            disabled={idx === 0}
                            onClick={() => handleMoveSlide(idx, -1)}
                            aria-label="Move slide up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 rounded-full"
                            disabled={idx === slides.length - 1}
                            onClick={() => handleMoveSlide(idx, 1)}
                            aria-label="Move slide down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-7 rounded-3xl border-border/60">
              <CardHeader className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <CardTitle className="font-headline text-lg">
                    {selectedSlide ? (selectedSlide.id ? 'Edit Slide' : 'Create New Slide') : 'Slide Editor'}
                  </CardTitle>
                  <CardDescription>
                    {selectedSlide
                      ? 'Preview desktop and mobile framing, tune readability scrims, and optionally schedule launch/expiry.'
                      : 'Select a slide on the left, click New Slide, or auto-curate a trending story.'}
                  </CardDescription>
                </div>
                {selectedSlide && (
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-muted/70 border border-border/50 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewViewport('desktop')}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                        previewViewport === 'desktop'
                          ? 'bg-background text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Monitor className="h-3.5 w-3.5" />
                      Desktop
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewViewport('mobile')}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                        previewViewport === 'mobile'
                          ? 'bg-background text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      Phone
                    </button>
                  </div>
                )}
              </CardHeader>

              {selectedSlide && (
                <CardContent className="space-y-5">
                  {/* Live Simulator Preview */}
                  <div className="space-y-2">
                    <div
                      className={cn(
                        'relative mx-auto overflow-hidden bg-zinc-950 border border-border/60 rounded-2xl transition-all duration-200',
                        previewViewport === 'mobile' ? 'max-w-[360px] aspect-[16/9]' : 'w-full aspect-[3/1]'
                      )}
                    >
                      {selectedSlide.imageUrl ? (
                        <Image
                          src={selectedSlide.imageUrl}
                          alt="Banner preview"
                          fill
                          referrerPolicy="no-referrer"
                          className={cn(
                            'object-cover',
                            getCarouselObjectPositionClass(selectedSlide.focalPoint)
                          )}
                        />
                      ) : (
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground p-4 gap-1.5">
                          <ImagePlus className="h-8 w-8 opacity-50" />
                          <p className="text-xs font-medium">Upload a wide banner image</p>
                        </div>
                      )}

                      <div
                        className={cn(
                          'absolute inset-0 flex flex-col justify-end p-4 sm:p-6',
                          getCarouselOverlayClass(selectedSlide.overlayOpacity),
                          selectedSlide.textAlign === 'center' ? 'items-center text-center' : 'items-start text-left'
                        )}
                      >
                        <div
                          className={cn(
                            'max-w-lg space-y-1',
                            selectedSlide.textAlign === 'center' && 'flex flex-col items-center'
                          )}
                        >
                          {selectedSlide.kicker && (
                            <p className="text-[10px] font-semibold tracking-wider text-white/85 uppercase">
                              {selectedSlide.kicker}
                            </p>
                          )}
                          {selectedSlide.title && (
                            <h3 className="font-headline text-base sm:text-xl font-bold text-white leading-tight line-clamp-1">
                              {selectedSlide.title}
                            </h3>
                          )}
                          {selectedSlide.subtitle && (
                            <p className="text-[11px] text-white/85 line-clamp-1">
                              {selectedSlide.subtitle}
                            </p>
                          )}
                          <div className="pt-1">
                            <span className="inline-flex items-center rounded-full bg-primary text-primary-foreground px-4 py-1 text-[11px] font-bold shadow">
                              {selectedSlide.ctaText || 'Read Now'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleFileUpload}
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isUploading}
                        onClick={() => fileInputRef.current?.click()}
                        className="absolute top-3 right-3 rounded-full text-xs font-bold gap-1.5 shadow-md whitespace-nowrap shrink-0"
                      >
                        {isUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5" />}
                        {selectedSlide.imageUrl ? 'Replace Art' : 'Upload Art'}
                      </Button>
                    </div>
                    <p className="text-[11px] text-muted-foreground text-center">
                      {previewViewport === 'desktop'
                        ? 'Desktop 3:1 aspect simulation'
                        : 'Mobile 16:9 crop & text safe-zone simulation'}
                    </p>
                  </div>

                  {/* Editorial Content */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Headline Title</Label>
                      <Input
                        value={selectedSlide.title || ''}
                        onChange={(e) => setSelectedSlide({ ...selectedSlide, title: e.target.value })}
                        placeholder="e.g. Midnight Echoes"
                        className="rounded-xl"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Editorial Kicker (Optional)</Label>
                      <Input
                        value={selectedSlide.kicker || ''}
                        onChange={(e) => setSelectedSlide({ ...selectedSlide, kicker: e.target.value })}
                        placeholder="e.g. Staff Pick · Fantasy"
                        className="rounded-xl"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Subtitle / Tagline (Optional)</Label>
                    <Input
                      value={selectedSlide.subtitle || ''}
                      onChange={(e) => setSelectedSlide({ ...selectedSlide, subtitle: e.target.value })}
                      placeholder="Short hook or @author credit shown below the title"
                      className="rounded-xl"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Button Label</Label>
                      <Input
                        value={selectedSlide.ctaText || 'Read Now'}
                        onChange={(e) =>
                          setSelectedSlide({ ...selectedSlide, ctaText: e.target.value })
                        }
                        placeholder="Read Now"
                        className="rounded-xl"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Destination Link</Label>
                      <Input
                        value={selectedSlide.ctaLink || ''}
                        onChange={(e) => setSelectedSlide({ ...selectedSlide, ctaLink: e.target.value })}
                        placeholder="/stories/story-id"
                        className="rounded-xl"
                      />
                    </div>
                  </div>

                  {/* Framing, Alignment & Contrast Scrim */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 border-t border-border/50">
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label className="text-xs font-bold">Image Focal Point</Label>
                      <div className="grid grid-cols-5 gap-1.5">
                        {FOCAL_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setSelectedSlide({ ...selectedSlide, focalPoint: opt.value })}
                            className={cn(
                              'h-8 rounded-lg border text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0',
                              (selectedSlide.focalPoint || 'center') === opt.value
                                ? 'bg-primary text-primary-foreground border-primary'
                                : 'bg-muted/40 border-border/50 hover:bg-muted'
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Text Alignment</Label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedSlide({ ...selectedSlide, textAlign: 'left' })}
                          className={cn(
                            'h-8 rounded-lg border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors',
                            (selectedSlide.textAlign || 'left') === 'left'
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-muted/40 border-border/50 hover:bg-muted'
                          )}
                        >
                          <AlignLeft className="h-3.5 w-3.5" />
                          Left
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedSlide({ ...selectedSlide, textAlign: 'center' })}
                          className={cn(
                            'h-8 rounded-lg border text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors',
                            selectedSlide.textAlign === 'center'
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-muted/40 border-border/50 hover:bg-muted'
                          )}
                        >
                          <AlignCenter className="h-3.5 w-3.5" />
                          Center
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Gradient Scrim Readability</Label>
                    <div className="grid grid-cols-3 gap-2">
                      {OVERLAY_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setSelectedSlide({ ...selectedSlide, overlayOpacity: opt.value })}
                          className={cn(
                            'h-8 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0',
                            (selectedSlide.overlayOpacity || 'balanced') === opt.value
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-muted/40 border-border/50 hover:bg-muted'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Special Owner Feature: Campaign Scheduling Window */}
                  <div className="space-y-3 p-4 rounded-2xl bg-muted/35 border border-border/50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CalendarClock className="h-4 w-4 text-primary" />
                        <Label className="text-xs font-bold">Schedule Window (Optional)</Label>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => applySchedulePreset('48h')}
                          className="h-7 px-2.5 text-[11px] font-semibold rounded-lg"
                        >
                          48h Spotlight
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => applySchedulePreset('7d')}
                          className="h-7 px-2.5 text-[11px] font-semibold rounded-lg"
                        >
                          7 Days
                        </Button>
                        {(selectedSlide.startAt || selectedSlide.endAt) && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => applySchedulePreset('clear')}
                            className="h-7 px-2 text-[11px] font-semibold text-muted-foreground rounded-lg"
                          >
                            Always On
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Go Live At</Label>
                        <Input
                          type="datetime-local"
                          value={toLocalDateTimeInput(selectedSlide.startAt)}
                          onChange={(e) =>
                            setSelectedSlide({
                              ...selectedSlide,
                              startAt: fromLocalDateTimeInput(e.target.value),
                            })
                          }
                          className="rounded-xl bg-background text-xs tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Auto Expire At</Label>
                        <Input
                          type="datetime-local"
                          value={toLocalDateTimeInput(selectedSlide.endAt)}
                          onChange={(e) =>
                            setSelectedSlide({
                              ...selectedSlide,
                              endAt: fromLocalDateTimeInput(e.target.value),
                            })
                          }
                          className="rounded-xl bg-background text-xs tabular-nums"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Quick Story Picker */}
                  <div className="space-y-2.5 p-4 rounded-2xl bg-muted/40 border border-border/50">
                    <Label className="text-xs font-bold">Quick Link a Story</Label>
                    <div className="flex gap-2">
                      <Input
                        value={storySearch}
                        onChange={(e) => setStorySearch(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSearchStories()}
                        placeholder="Search by title, genre, or @author..."
                        className="rounded-xl bg-background"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleSearchStories}
                        disabled={isSearching}
                        className="rounded-xl shrink-0"
                        aria-label="Search public stories"
                      >
                        {isSearching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                      </Button>
                    </div>
                    {storyResults.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        {storyResults.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() =>
                              setSelectedSlide({
                                ...selectedSlide,
                                title: selectedSlide.title || s.title,
                                kicker: selectedSlide.kicker || (s.genre ? `Featured · ${s.genre}` : ''),
                                subtitle: selectedSlide.subtitle || `by @${s.author?.username || 'creator'}`,
                                imageUrl: selectedSlide.imageUrl || s.coverImageUrl,
                                ctaLink: `/stories/${s.id}`,
                                storyId: s.id,
                              })
                            }
                            className="flex items-center gap-2.5 p-2 rounded-xl bg-background border border-border/60 hover:border-primary text-left transition-all"
                          >
                            <div className="relative h-10 w-7 rounded overflow-hidden bg-muted shrink-0 flex items-center justify-center">
                              {s.coverImageUrl ? (
                                <Image src={s.coverImageUrl} alt={s.title} fill className="object-cover" />
                              ) : (
                                <BookOpen className="h-3.5 w-3.5 text-primary" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold truncate">{s.title}</p>
                              <p className="text-[10px] text-muted-foreground truncate">
                                @{s.author?.username || 'writer'} · {s.genre}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    {selectedSlide.id ? (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" className="text-destructive hover:bg-destructive/10 rounded-full text-xs font-bold gap-1.5">
                            <Trash2 className="h-4 w-4" />
                            Delete Slide
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent className="rounded-3xl">
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete this slide?</AlertDialogTitle>
                            <AlertDialogDescription>
                              This banner will be removed from the homepage immediately.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => handleDeleteSlide(selectedSlide.id!)}
                              className="rounded-full bg-destructive hover:bg-destructive/90"
                            >
                              Delete
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    ) : (
                      <span />
                    )}

                    <div className="flex items-center gap-2">
                      <Button variant="outline" className="rounded-full text-xs font-bold" onClick={() => setSelectedSlide(null)}>
                        Cancel
                      </Button>
                      <Button onClick={handleSaveSlide} disabled={isSaving} className="rounded-full px-6 text-xs font-bold gap-1.5">
                        {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                        Save Slide
                      </Button>
                    </div>
                  </div>
                </CardContent>
              )}
            </Card>
          </div>
        </TabsContent>

        {/* Tab 2: Book Cards, Banner & Carousel Playback */}
        <TabsContent value="cards" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Controls Column */}
            <Card className="lg:col-span-5 rounded-3xl border-border/60">
              <CardHeader>
                <CardTitle className="font-headline text-lg">Card, Banner &amp; Playback Controls</CardTitle>
                <CardDescription>
                  Adjust book cover size, corners, borders, spacing, and homepage banner playback.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <Label className="text-xs font-bold">Quick Size Presets</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDisplayConfig({ ...displayConfig, ...WATTPAD_COMPACT_PRESET })}
                      className="rounded-xl border border-border/60 bg-muted/40 hover:bg-muted hover:border-primary/50 p-2.5 text-left transition-all"
                    >
                      <p className="text-xs font-bold text-foreground">Compact (Wattpad)</p>
                      <p className="text-[10px] text-muted-foreground tabular-nums">104px · 5/8 · 6px edges</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDisplayConfig({ ...displayConfig, ...SLIGHTLY_LARGER_PRESET })}
                      className="rounded-xl border border-border/60 bg-muted/40 hover:bg-muted hover:border-primary/50 p-2.5 text-left transition-all"
                    >
                      <p className="text-xs font-bold text-foreground">Slightly Larger</p>
                      <p className="text-[10px] text-muted-foreground tabular-nums">118px · 2/3 · 8px edges</p>
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex justify-between text-xs font-bold">
                    <Label>Phone Card Width</Label>
                    <span className="text-primary tabular-nums">{displayConfig.cardWidthMobile}px</span>
                  </div>
                  <Slider
                    value={[displayConfig.cardWidthMobile]}
                    min={88}
                    max={156}
                    step={2}
                    onValueChange={([v]) => setDisplayConfig({ ...displayConfig, cardWidthMobile: v })}
                  />
                </div>

                <div className="space-y-2.5">
                  <div className="flex justify-between text-xs font-bold">
                    <Label>Desktop Card Width</Label>
                    <span className="text-primary tabular-nums">{displayConfig.cardWidthDesktop}px</span>
                  </div>
                  <Slider
                    value={[displayConfig.cardWidthDesktop]}
                    min={112}
                    max={200}
                    step={4}
                    onValueChange={([v]) => setDisplayConfig({ ...displayConfig, cardWidthDesktop: v })}
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-bold">Cover Shape (Aspect Ratio)</Label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {(['5/8', '2/3', '3/4', '4/5', '1/1'] as const).map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => setDisplayConfig({ ...displayConfig, cardAspectRatio: ratio })}
                        className={cn(
                          'h-9 rounded-xl border text-[11px] font-bold transition-all tabular-nums',
                          displayConfig.cardAspectRatio === ratio
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-muted/40 border-border/50 hover:bg-muted'
                        )}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    5/8 and 2/3 match standard book covers so all 4 edges fit cleanly with no cropping.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <div className="flex justify-between text-xs font-bold">
                    <Label>Card Corner Roundness (Edges)</Label>
                    <span className="text-primary tabular-nums">{displayConfig.cardRadius}px</span>
                  </div>
                  <Slider
                    value={[displayConfig.cardRadius]}
                    min={0}
                    max={20}
                    step={1}
                    onValueChange={([v]) => setDisplayConfig({ ...displayConfig, cardRadius: v })}
                  />
                </div>

                <div className="space-y-2.5">
                  <div className="flex justify-between text-xs font-bold">
                    <Label>Space Between Cards</Label>
                    <span className="text-primary tabular-nums">{displayConfig.cardGap}px</span>
                  </div>
                  <Slider
                    value={[displayConfig.cardGap]}
                    min={6}
                    max={24}
                    step={1}
                    onValueChange={([v]) => setDisplayConfig({ ...displayConfig, cardGap: v })}
                  />
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-bold">Card Shadow Style</Label>
                  <div className="grid grid-cols-4 gap-2">
                    {(['none', 'soft', 'elevated', 'glow'] as const).map((shadow) => (
                      <button
                        key={shadow}
                        type="button"
                        onClick={() => setDisplayConfig({ ...displayConfig, cardShadow: shadow })}
                        className={cn(
                          'h-9 rounded-xl border text-xs font-bold capitalize transition-all',
                          displayConfig.cardShadow === shadow
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-muted/40 border-border/50 hover:bg-muted'
                        )}
                      >
                        {shadow}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 pt-1">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold">Show Card Border</Label>
                    <Switch
                      checked={displayConfig.cardBorder}
                      onCheckedChange={(checked) => setDisplayConfig({ ...displayConfig, cardBorder: checked })}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold">Show Author, Genre &amp; Status</Label>
                    <Switch
                      checked={displayConfig.showCardMeta}
                      onCheckedChange={(checked) => setDisplayConfig({ ...displayConfig, showCardMeta: checked })}
                    />
                  </div>
                </div>

                <div className="border-t border-border/50 pt-5 space-y-4">
                  <p className="text-xs font-bold text-primary">Homepage Banner &amp; Autoplay</p>
                  <div className="space-y-2">
                    <Label className="text-xs font-bold">Banner Height</Label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['compact', 'standard', 'tall'] as const).map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setDisplayConfig({ ...displayConfig, bannerHeight: h })}
                          className={cn(
                            'h-9 rounded-xl border text-xs font-bold capitalize transition-all',
                            displayConfig.bannerHeight === h
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-muted/40 border-border/50 hover:bg-muted'
                          )}
                        >
                          {h}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2.5">
                    <div className="flex justify-between text-xs font-bold">
                      <Label>Banner Corner Roundness</Label>
                      <span className="text-primary tabular-nums">{displayConfig.bannerRadius}px</span>
                    </div>
                    <Slider
                      value={[displayConfig.bannerRadius]}
                      min={0}
                      max={48}
                      step={2}
                      onValueChange={([v]) => setDisplayConfig({ ...displayConfig, bannerRadius: v })}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold">Automatic Slide Rotation</Label>
                    <Switch
                      checked={displayConfig.carouselAutoplay !== false}
                      onCheckedChange={(checked) =>
                        setDisplayConfig({ ...displayConfig, carouselAutoplay: checked })
                      }
                    />
                  </div>

                  {displayConfig.carouselAutoplay !== false && (
                    <div className="space-y-2.5">
                      <div className="flex justify-between text-xs font-bold">
                        <Label>Rotation Speed</Label>
                        <span className="text-primary tabular-nums">
                          {((displayConfig.carouselAutoplayMs ?? 4500) / 1000).toFixed(1)}s
                        </span>
                      </div>
                      <Slider
                        value={[displayConfig.carouselAutoplayMs ?? 4500]}
                        min={2500}
                        max={10000}
                        step={500}
                        onValueChange={([v]) =>
                          setDisplayConfig({ ...displayConfig, carouselAutoplayMs: v })
                        }
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold">Show Slide Pagination Dots</Label>
                    <Switch
                      checked={displayConfig.showCarouselDots !== false}
                      onCheckedChange={(checked) =>
                        setDisplayConfig({ ...displayConfig, showCarouselDots: checked })
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleResetDisplayDefaults}
                    disabled={savingDisplay}
                    className="rounded-full text-xs font-bold gap-1.5"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Defaults
                  </Button>
                  <Button
                    type="button"
                    onClick={() => handleSaveDisplayConfig()}
                    disabled={savingDisplay}
                    className="flex-1 rounded-full text-xs font-bold gap-1.5"
                  >
                    {savingDisplay ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    Save &amp; Apply Live
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Live Preview Column */}
            <Card className="lg:col-span-7 rounded-3xl border-border/60 overflow-hidden">
              <CardHeader>
                <CardTitle className="font-headline text-lg">Live App Preview</CardTitle>
                <CardDescription>
                  Preview how your landscape banner and full-fit book cover cards look across the app.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Banner preview */}
                <div
                  style={{
                    borderBottomLeftRadius: `${displayConfig.bannerRadius}px`,
                    borderBottomRightRadius: `${displayConfig.bannerRadius}px`,
                  }}
                  className={cn(
                    'relative w-full overflow-hidden bg-gradient-to-br from-primary/40 via-zinc-900 to-orange-500/40 border border-border/40 md:rounded-t-[20px]',
                    getBannerAspectClass(displayConfig.bannerHeight)
                  )}
                >
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex flex-col justify-end p-5 pb-7">
                    <p className="text-[11px] font-semibold tracking-wider text-white/80 uppercase">
                      Staff Pick · Fantasy
                    </p>
                    <h3 className="font-headline text-xl font-bold text-white leading-tight mt-0.5">
                      Featured Banner Preview
                    </h3>
                    <p className="text-xs text-white/80 mt-0.5">
                      {displayConfig.carouselAutoplay !== false
                        ? `Auto-rotates every ${((displayConfig.carouselAutoplayMs ?? 4500) / 1000).toFixed(1)}s`
                        : 'Manual rotation only'}
                    </p>
                    <div className="pt-2.5">
                      <Button size="sm" className="rounded-full w-fit px-6 font-bold pointer-events-none">
                        Read Now
                      </Button>
                    </div>
                  </div>
                  {displayConfig.showCarouselDots !== false && (
                    <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/35">
                      <span className="h-1.5 w-6 rounded-full bg-white" />
                      <span className="h-1.5 w-1.5 rounded-full bg-white/45" />
                      <span className="h-1.5 w-1.5 rounded-full bg-white/45" />
                    </div>
                  )}
                </div>

                {/* Book Cards preview */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-headline font-bold text-base">Book Cards (Global)</h3>
                    <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">
                      {displayConfig.cardWidthDesktop}px desktop / {displayConfig.cardWidthMobile}px phone · Full cover visible
                    </span>
                  </div>
                  <div
                    className="flex overflow-x-auto pb-4 scrollbar-hide"
                    style={{ gap: `${displayConfig.cardGap}px` }}
                  >
                    {SAMPLE_PREVIEW_BOOKS.map((book) => (
                      <div
                        key={book.id}
                        style={{ width: `${displayConfig.cardWidthMobile}px` }}
                        className="flex-shrink-0 flex flex-col space-y-1.5 transition-all duration-200"
                      >
                        <div
                          style={{
                            aspectRatio: getAspectRatioCss(displayConfig.cardAspectRatio),
                            borderRadius: `${displayConfig.cardRadius}px`,
                          }}
                          className={cn(
                            'relative w-full overflow-hidden bg-gradient-to-br p-2 flex flex-col justify-between text-white transition-all duration-200',
                            book.color,
                            getCardShadowClass(displayConfig.cardShadow),
                            displayConfig.cardBorder && 'border border-border/50'
                          )}
                        >
                          <p className="font-headline font-bold text-[10px] leading-tight drop-shadow text-center pt-1.5">{book.title}</p>
                          <p className="text-[7px] font-semibold uppercase tracking-wide text-white/90 text-center pb-0.5 drop-shadow">
                            Written by @{book.author}
                          </p>
                        </div>
                        <div className="space-y-1 px-0.5">
                          <h4 className="font-headline font-semibold text-[11px] leading-snug truncate">{book.title}</h4>
                          {displayConfig.showCardMeta && (
                            <p className="text-[10px] text-muted-foreground truncate">
                              {book.genre} · @{book.author}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* Special Owner Feature: Auto-Curate Top Stories Dialog */}
      <Dialog open={isCurateOpen} onOpenChange={setIsCurateOpen}>
        <DialogContent className="max-w-2xl rounded-3xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="font-headline flex items-center gap-2">
              <Wand2 className="h-5 w-5 text-primary" />
              Auto-Curate Top Stories
            </DialogTitle>
            <DialogDescription>
              Pick any high-performing story to stage a ready-to-publish carousel slide with title, genre kicker, author credit, and link.
            </DialogDescription>
          </DialogHeader>

          <div className="overflow-y-auto pr-1 space-y-2.5 flex-1">
            {isCurating ? (
              <div className="flex justify-center py-12">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
              </div>
            ) : curatedStories.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-10">
                No published public stories found yet.
              </p>
            ) : (
              curatedStories.map((story, idx) => (
                <div
                  key={story.id}
                  className="flex items-center gap-3 p-3 rounded-2xl border border-border/60 hover:border-primary/50 bg-card transition-colors"
                >
                  <span className="text-xs font-bold text-muted-foreground w-5 text-center tabular-nums">
                    {idx + 1}
                  </span>
                  <div className="relative h-14 w-10 rounded-lg overflow-hidden bg-muted shrink-0 flex items-center justify-center">
                    {story.coverImageUrl ? (
                      <Image src={story.coverImageUrl} alt={story.title} fill className="object-cover" />
                    ) : (
                      <BookOpen className="h-4 w-4 text-muted-foreground" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-headline font-bold text-sm truncate">{story.title}</p>
                    <p className="text-xs text-muted-foreground truncate tabular-nums">
                      @{story.author?.username || 'writer'} · {story.genre || 'Story'} · {(story.views || 0).toLocaleString()} views
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleStageStoryAsSlide(story)}
                    className="rounded-full text-xs font-bold whitespace-nowrap shrink-0"
                  >
                    Stage Slide
                  </Button>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}