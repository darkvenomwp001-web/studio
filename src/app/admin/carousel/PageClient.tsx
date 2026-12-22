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
import type { CarouselSlide, Story, HomepageDisplayConfig } from '@/types';
import {
  DEFAULT_HOMEPAGE_DISPLAY_CONFIG,
  WATTPAD_COMPACT_PRESET,
  SLIGHTLY_LARGER_PRESET,
  normalizeHomepageDisplayConfig,
  getAspectRatioCss,
  getBannerAspectClass,
  getCardShadowClass,
} from '@/lib/homepage-display';
import { useToast } from '@/hooks/use-toast';
import Image from 'next/image';
import { Badge } from '@/components/ui/badge';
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
import { isAppOwner } from '@/lib/ownership';

const SAMPLE_PREVIEW_BOOKS = [
  { id: 'prev-1', title: 'Midnight Echoes', author: 'aria', genre: 'Romance', status: 'Ongoing', color: 'from-rose-500/70 to-amber-500/60' },
  { id: 'prev-2', title: 'Glass Horizon', author: 'leo', genre: 'Fantasy', status: 'Completed', color: 'from-indigo-500/70 to-sky-500/60' },
  { id: 'prev-3', title: 'Paper Hearts', author: 'maya', genre: 'Drama', status: 'Ongoing', color: 'from-emerald-500/70 to-teal-500/60' },
];

export default function CarouselAdminPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  const [slides, setSlides] = useState<CarouselSlide[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const [selectedSlide, setSelectedSlide] = useState<Partial<CarouselSlide> | null>(null);
  const [storySearch, setStorySearch] = useState('');
  const [storyResults, setStoryResults] = useState<Story[]>([]);
  const [isSearching, setIsSearching] = useState(false);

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
        description: 'Book cover size, shape, and edges are now updated across Home, Library, Profile, Writer Studio, Search, and Stories.',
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
            s.title?.toLowerCase().includes(term) ||
            s.author?.username?.toLowerCase().includes(term)
        )
        .slice(0, 8);
      setStoryResults(matched);
    } catch {
      toast({ variant: 'destructive', title: 'Search failed' });
    } finally {
      setIsSearching(false);
    }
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

    setIsSaving(true);
    try {
      const slideId = selectedSlide.id || doc(collection(db, 'featuredCarousel')).id;
      const orderVal =
        typeof selectedSlide.order === 'number' ? selectedSlide.order : slides.length;
      await setDoc(
        doc(db, 'featuredCarousel', slideId),
        {
          title: selectedSlide.title || 'Featured Story',
          imageUrl: selectedSlide.imageUrl,
          ctaLink: selectedSlide.ctaLink,
          ctaText: (selectedSlide as any).ctaText || 'Read Now',
          isActive: selectedSlide.isActive !== false,
          order: orderVal,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      toast({ title: 'Slide saved' });
      setSelectedSlide(null);
    } catch {
      toast({ variant: 'destructive', title: 'Could not save slide' });
    } finally {
      setIsSaving(false);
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

  if (authLoading || isLoading) {
    return (
      <div className="flex justify-center items-center min-h-[calc(100vh-12rem)]">
        <Loader2 className="h-9 w-9 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-28 space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="ghost"
          onClick={() => router.push('/settings')}
          className="-ml-2 text-muted-foreground hover:text-foreground font-bold text-xs gap-2"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Settings
        </Button>
        <Badge variant="outline" className="rounded-full text-xs font-bold bg-primary/10 text-primary border-primary/20">
          Updates apply live across the app
        </Badge>
      </div>

      <header className="space-y-1.5">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-primary">
          <LayoutGrid className="h-4 w-4" />
          Carousel Studio
        </div>
        <h1 className="text-2xl sm:text-4xl font-headline font-bold">
          Homepage Banners &amp; Book Card Sizing
        </h1>
        <p className="text-sm text-muted-foreground max-w-2xl">
          Manage featured homepage banners and resize book cover cards, corners, borders, and spacing. Changes automatically apply across the entire app—Home, Library, Profile, Writer Studio, Stories, and Search.
        </p>
      </header>

      <Tabs defaultValue="slides" className="w-full space-y-6">
        <TabsList className="grid grid-cols-2 w-full max-w-md rounded-2xl p-1 h-12 bg-muted/60">
          <TabsTrigger value="slides" className="rounded-xl font-bold text-xs sm:text-sm gap-2">
            <Sparkles className="h-4 w-4" />
            Featured Slides
          </TabsTrigger>
          <TabsTrigger value="cards" className="rounded-xl font-bold text-xs sm:text-sm gap-2">
            <SlidersHorizontal className="h-4 w-4" />
            Book Cards &amp; Banner
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Featured Slides */}
        <TabsContent value="slides" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-5 rounded-3xl border-border/60">
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                <div>
                  <CardTitle className="font-headline text-lg">Slides ({slides.length})</CardTitle>
                  <CardDescription>Reorder or toggle featured banners.</CardDescription>
                </div>
                <Button
                  size="sm"
                  className="rounded-full font-bold text-xs gap-1.5"
                  onClick={() =>
                    setSelectedSlide({
                      title: '',
                      imageUrl: '',
                      ctaLink: '/',
                      ctaText: 'Read Now',
                      isActive: true,
                      order: slides.length,
                    } as Partial<CarouselSlide>)
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Slide
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {slides.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    No slides yet. Click New Slide to feature a story on the homepage.
                  </p>
                ) : (
                  slides.map((slide, idx) => (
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
                          <Image src={slide.imageUrl} alt={slide.title || ''} fill className="object-cover" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-xs sm:text-sm truncate">{slide.title || 'Untitled Slide'}</p>
                        <p className="text-[11px] text-muted-foreground truncate">{slide.ctaLink}</p>
                        <div className="flex items-center gap-1.5 mt-1" onClick={(e) => e.stopPropagation()}>
                          <Switch
                            checked={slide.isActive !== false}
                            onCheckedChange={() => handleToggleSlideActive(slide)}
                          />
                          <span className="text-[10px] font-semibold text-muted-foreground">
                            {slide.isActive !== false ? 'Visible' : 'Hidden'}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 rounded-full"
                          disabled={idx === 0}
                          onClick={() => handleMoveSlide(idx, -1)}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 rounded-full"
                          disabled={idx === slides.length - 1}
                          onClick={() => handleMoveSlide(idx, 1)}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-7 rounded-3xl border-border/60">
              <CardHeader>
                <CardTitle className="font-headline text-lg">
                  {selectedSlide ? (selectedSlide.id ? 'Edit Slide' : 'Create New Slide') : 'Slide Editor'}
                </CardTitle>
                <CardDescription>
                  {selectedSlide
                    ? 'Upload a banner image and pick the story link.'
                    : 'Select a slide on the left or click New Slide to begin.'}
                </CardDescription>
              </CardHeader>
              {selectedSlide && (
                <CardContent className="space-y-5">
                  <div className="relative aspect-[16/9] md:aspect-[3/1] w-full rounded-2xl overflow-hidden bg-muted border border-dashed border-border flex items-center justify-center">
                    {selectedSlide.imageUrl ? (
                      <Image src={selectedSlide.imageUrl} alt="Banner preview" fill className="object-cover" />
                    ) : (
                      <div className="text-center space-y-2 text-muted-foreground p-4">
                        <ImagePlus className="h-8 w-8 mx-auto opacity-50" />
                        <p className="text-xs font-medium">Upload a wide banner image</p>
                      </div>
                    )}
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
                      className="absolute bottom-3 right-3 rounded-full text-xs font-bold gap-1.5 shadow-md"
                    >
                      {isUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5" />}
                      {selectedSlide.imageUrl ? 'Replace Image' : 'Upload Image'}
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Title</Label>
                      <Input
                        value={selectedSlide.title || ''}
                        onChange={(e) => setSelectedSlide({ ...selectedSlide, title: e.target.value })}
                        placeholder="e.g. Summer Featured Story"
                        className="rounded-xl"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Button Label</Label>
                      <Input
                        value={(selectedSlide as any).ctaText || 'Read Now'}
                        onChange={(e) =>
                          setSelectedSlide({ ...selectedSlide, ctaText: e.target.value } as Partial<CarouselSlide>)
                        }
                        placeholder="Read Now"
                        className="rounded-xl"
                      />
                    </div>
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

                  {/* Quick Story Picker */}
                  <div className="space-y-2.5 p-4 rounded-2xl bg-muted/40 border border-border/50">
                    <Label className="text-xs font-bold">Quick Link a Story</Label>
                    <div className="flex gap-2">
                      <Input
                        value={storySearch}
                        onChange={(e) => setStorySearch(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSearchStories()}
                        placeholder="Search by title or author..."
                        className="rounded-xl bg-background"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleSearchStories}
                        disabled={isSearching}
                        className="rounded-xl shrink-0"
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
                                imageUrl: selectedSlide.imageUrl || s.coverImageUrl,
                                ctaLink: `/stories/${s.id}`,
                              })
                            }
                            className="flex items-center gap-2.5 p-2 rounded-xl bg-background border border-border/60 hover:border-primary text-left transition-all"
                          >
                            <BookOpen className="h-4 w-4 text-primary shrink-0" />
                            <span className="text-xs font-bold truncate">{s.title}</span>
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

        {/* Tab 2: Book Cards & Banner Sizing */}
        <TabsContent value="cards" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Controls Column */}
            <Card className="lg:col-span-5 rounded-3xl border-border/60">
              <CardHeader>
                <CardTitle className="font-headline text-lg">Card &amp; Banner Controls</CardTitle>
                <CardDescription>
                  Adjust book cover size, corners, borders, and spacing. Saving updates every book cover card across the entire app instantly.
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
                      <p className="text-[10px] text-muted-foreground">104px · 5/8 · 6px edges</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDisplayConfig({ ...displayConfig, ...SLIGHTLY_LARGER_PRESET })}
                      className="rounded-xl border border-border/60 bg-muted/40 hover:bg-muted hover:border-primary/50 p-2.5 text-left transition-all"
                    >
                      <p className="text-xs font-bold text-foreground">Slightly Larger</p>
                      <p className="text-[10px] text-muted-foreground">118px · 2/3 · 8px edges</p>
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex justify-between text-xs font-bold">
                    <Label>Phone Card Width</Label>
                    <span className="text-primary">{displayConfig.cardWidthMobile}px</span>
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
                    <span className="text-primary">{displayConfig.cardWidthDesktop}px</span>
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
                          'h-9 rounded-xl border text-[11px] font-bold transition-all',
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
                    <span className="text-primary">{displayConfig.cardRadius}px</span>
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
                    <span className="text-primary">{displayConfig.cardGap}px</span>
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
                  <p className="text-xs font-bold text-primary">Homepage Banner</p>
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
                      <span className="text-primary">{displayConfig.bannerRadius}px</span>
                    </div>
                    <Slider
                      value={[displayConfig.bannerRadius]}
                      min={0}
                      max={48}
                      step={2}
                      onValueChange={([v]) => setDisplayConfig({ ...displayConfig, bannerRadius: v })}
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
                  Preview how your banner and full-fit book cover cards look across Home, Library, Profile, Writer Studio, and Search.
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
                    'relative w-full overflow-hidden bg-gradient-to-br from-primary/40 via-zinc-900 to-orange-500/40 border border-border/40',
                    getBannerAspectClass(displayConfig.bannerHeight)
                  )}
                >
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent flex flex-col justify-end p-5">
                    <span className="text-xs font-bold text-white/80 mb-1">Featured Banner Preview</span>
                    <Button size="sm" className="rounded-full w-fit px-6 font-bold pointer-events-none">
                      Read Now
                    </Button>
                  </div>
                </div>

                {/* Book Cards preview */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-headline font-bold text-base">Book Cards (Global)</h3>
                    <span className="text-[11px] font-semibold text-muted-foreground">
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
                            <div className="flex flex-col gap-0.5">
                              <span className="inline-flex w-fit items-center rounded-[4px] bg-muted px-1.5 py-0.5 text-[9px] font-medium text-muted-foreground lowercase leading-none">
                                {book.genre}
                              </span>
                              <span className="text-[9px] text-muted-foreground truncate">@{book.author}</span>
                            </div>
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
    </div>
  );
}