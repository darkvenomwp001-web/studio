'use client';

import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { 
    Loader2, 
    ArrowLeft, 
    Palette, 
    Moon, 
    Sun, 
    Monitor, 
    Wand2, 
    Layers, 
    Clock, 
    ShieldCheck, 
    Volume2, 
    Check,
    RotateCcw,
    Home,
    Library,
    Search,
    Mail,
    Bell,
    SlidersHorizontal
} from 'lucide-react';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useTheme } from 'next-themes';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useToast } from '@/hooks/use-toast';
import { ScrollArea } from '@/components/ui/scroll-area';
import LiquidGlassToolbarTrack, { type ToolbarNavItem } from '@/components/layout/LiquidGlassToolbarTrack';
import {
    DEFAULT_TOOLBAR_APPEARANCE,
    TOOLBAR_SURFACE_SWATCHES,
    TOOLBAR_TINT_SWATCHES,
    isLightToolbarStyle,
    loadToolbarAppearance,
    normalizeHexColor,
    sanitizeToolbarPatch,
    saveToolbarAppearance,
    type ToolbarAppearanceConfig,
    type ToolbarGlassIntensity,
    type ToolbarIconStyle,
    type ToolbarLayout,
    type ToolbarStyle,
} from '@/lib/toolbarAppearance';

const accentColors = [
    { id: 'default', name: 'LitVerse Blue', emoji: '🌀' },
    { id: 'strawberry', name: 'Strawberry Silk', emoji: '🍓' },
    { id: 'ube', name: 'Ube Latte', emoji: '☕' },
    { id: 'matcha', name: 'Matcha Latte', emoji: '🍵' },
    { id: 'lavender', name: 'Lavender Haze', emoji: '🔮' },
    { id: 'honey', name: 'Golden Honey', emoji: '🍯' },
    { id: 'ube-overload', name: 'Ube Overload', emoji: '🍦' },
    { id: 'kalamansi-shot', name: 'Kalamansi Shot', emoji: '🍋' },
    { id: 'halo-halo', name: 'Halo-Halo', emoji: '🍧' },
    { id: 'taho-warmth', name: 'Taho Warmth', emoji: '🥤' },
    { id: 'chocnut', name: 'Chocnut', emoji: '🍫' },
];

const toolbarStyles: { id: ToolbarStyle; name: string; subtitle: string; swatchClass: string }[] = [
    {
        id: 'obsidian',
        name: 'Black Liquid Glass',
        subtitle: 'Dark smoked glass with glowing lens',
        swatchClass: 'bg-gradient-to-br from-slate-700 via-slate-900 to-black border-white/25',
    },
    {
        id: 'crystal',
        name: 'White Liquid Glass',
        subtitle: 'Clear frosted white like iOS & HyperOS',
        swatchClass: 'bg-gradient-to-br from-white via-slate-100 to-slate-200 border-slate-300',
    },
    {
        id: 'clear-tint',
        name: 'Clear Smoked Glass',
        subtitle: 'See-through smoked pill with bright rim',
        swatchClass: 'bg-gradient-to-br from-zinc-500/60 via-zinc-700/70 to-zinc-900/80 border-white/40',
    },
    {
        id: 'azure-frost',
        name: 'Porcelain Tint',
        subtitle: 'Milky glass with tinted active capsule',
        swatchClass: 'bg-gradient-to-br from-white via-sky-50 to-blue-100 border-blue-200',
    },
    {
        id: 'aurora-glass',
        name: 'Prism Liquid Glass',
        subtitle: 'Iridescent refractive edge & deep blur',
        swatchClass: 'bg-gradient-to-br from-indigo-500/60 via-slate-900 to-fuchsia-600/50 border-white/35',
    },
    {
        id: 'classic',
        name: 'Classic',
        subtitle: 'Clean original docked navigation bar',
        swatchClass: 'bg-card border-border',
    },
];

const iconStyleOptions: { id: ToolbarIconStyle; label: string }[] = [
    { id: 'solid-glass', label: 'Solid Glass' },
    { id: 'duotone-glass', label: 'Duotone' },
    { id: 'outlined', label: 'Outlined' },
];

const layoutOptions: { id: ToolbarLayout; label: string }[] = [
    { id: 'capsule', label: 'Floating Pill' },
    { id: 'split-search', label: 'Split Search' },
    { id: 'compact-pill', label: 'Compact' },
];

const intensityOptions: { id: ToolbarGlassIntensity; label: string }[] = [
    { id: 'subtle', label: 'Subtle' },
    { id: 'balanced', label: 'Balanced' },
    { id: 'vivid', label: 'Vivid' },
];

export default function AppearanceSettingsPage() {
  const { user, loading, updateUserProfile } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();
  
  type AppearancePrefs = NonNullable<NonNullable<ReturnType<typeof useAuth>['user']>['appearanceSettings']>;

  const [localSettings, setLocalSettings] = useState<AppearancePrefs>(user?.appearanceSettings || {
    accentColor: 'default',
    fontFamily: 'sans',
    density: 'cozy',
    glassmorphism: true,
    oledMode: false,
    motionLevel: 'full',
    autoDim: false,
    vignetteMode: false,
    highContrast: false,
    parchmentMode: false,
    cornerStyle: 'rounded',
    ambientSound: 'none',
    autoNightMode: false,
    quickAudioBar: true,
    immersiveFocus: false,
    fontSizeMultiplier: 'normal',
    hapticFeedback: true,
    toolbarStyle: 'obsidian',
    toolbarTintColor: '',
    toolbarSurfaceColor: '',
    toolbarIconStyle: 'solid-glass',
    toolbarLayout: 'capsule',
    toolbarShowLabels: true,
    toolbarGlassIntensity: 'vivid',
  });

  const [toolbarConfig, setToolbarConfig] = useState<ToolbarAppearanceConfig>(DEFAULT_TOOLBAR_APPEARANCE);
  const [previewActiveIndex, setPreviewActiveIndex] = useState(0);
  const [tintHexDraft, setTintHexDraft] = useState('');
  const [surfaceHexDraft, setSurfaceHexDraft] = useState('');
  const cloudSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const saved = loadToolbarAppearance();
    setToolbarConfig(saved);
    setTintHexDraft(saved.toolbarTintColor);
    setSurfaceHexDraft(saved.toolbarSurfaceColor);
    return () => {
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (user?.appearanceSettings) {
      setLocalSettings(user.appearanceSettings);
      const s = user.appearanceSettings;
      if (
        s.toolbarStyle ||
        s.toolbarTintColor !== undefined ||
        s.toolbarSurfaceColor !== undefined ||
        s.toolbarIconStyle ||
        s.toolbarLayout ||
        s.toolbarShowLabels !== undefined ||
        s.toolbarGlassIntensity
      ) {
        const merged = sanitizeToolbarPatch(
          {
            toolbarStyle: s.toolbarStyle,
            toolbarTintColor: s.toolbarTintColor,
            toolbarSurfaceColor: s.toolbarSurfaceColor,
            toolbarIconStyle: s.toolbarIconStyle,
            toolbarLayout: s.toolbarLayout,
            toolbarShowLabels: s.toolbarShowLabels,
            toolbarGlassIntensity: s.toolbarGlassIntensity,
          },
          toolbarConfig
        );
        setToolbarConfig(merged);
        setTintHexDraft(merged.toolbarTintColor);
        setSurfaceHexDraft(merged.toolbarSurfaceColor);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.appearanceSettings]);

  const previewItems: ToolbarNavItem[] = useMemo(
    () => [
      { id: 'home', href: '#', label: 'Home', icon: Home },
      { id: 'library', href: '#', label: 'Library', icon: Library },
      { id: 'search', href: '#', label: 'Search', icon: Search },
      { id: 'letters', href: '#', label: 'Letters', icon: Mail, badgeCount: 2 },
      { id: 'alerts', href: '#', label: 'Alerts', icon: Bell, badgeCount: 5 },
    ],
    []
  );

  const updateToolbarPreference = (
    patch: Partial<ToolbarAppearanceConfig>,
    showToast = false
  ) => {
    const saved = saveToolbarAppearance(patch, true);
    setToolbarConfig(saved);
    setTintHexDraft(saved.toolbarTintColor);
    setSurfaceHexDraft(saved.toolbarSurfaceColor);

    const updated: AppearancePrefs = {
      ...localSettings,
      toolbarStyle: saved.toolbarStyle,
      toolbarTintColor: saved.toolbarTintColor,
      toolbarSurfaceColor: saved.toolbarSurfaceColor,
      toolbarIconStyle: saved.toolbarIconStyle,
      toolbarLayout: saved.toolbarLayout,
      toolbarShowLabels: saved.toolbarShowLabels,
      toolbarGlassIntensity: saved.toolbarGlassIntensity,
    };
    setLocalSettings(updated);

    if (user) {
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
      }
      cloudSyncTimerRef.current = window.setTimeout(async () => {
        try {
          await updateUserProfile({ appearanceSettings: updated });
          if (showToast) {
            toast({ title: 'Toolbar Updated', description: 'Your bottom toolbar style is saved.' });
          }
        } catch {
          toast({ title: 'Saved locally', description: 'Could not sync toolbar preference to cloud yet.' });
        }
      }, showToast ? 0 : 400);
    } else if (showToast) {
      toast({ title: 'Toolbar Updated', description: 'Saved for this device.' });
    }
  };

  const updateAppearance = async (key: string, value: any) => {
    const updated = { ...localSettings, [key]: value };
    setLocalSettings(updated);
    
    if (key === 'autoNightMode') {
      try {
        localStorage.setItem('dvhideout_auto_night_mode', value ? 'true' : 'false');
      } catch {
        // ignore
      }
    }

    if (!user) {
      toast({ title: 'Sign in to sync', description: 'Bottom toolbar changes work immediately without signing in.' });
      return;
    }

    try {
        await updateUserProfile({
            appearanceSettings: updated
        });
        toast({ title: "Preference Saved", description: "Your visual style has been updated." });
    } catch (error) {
        toast({ title: "Update Failed", variant: "destructive" });
    }
  };

  const handleThemeChange = (newTheme: string) => {
    setTheme(newTheme);
    try {
      localStorage.setItem('dvhideout_manual_dark', newTheme === 'dark' ? 'true' : 'false');
    } catch {
      // ignore
    }
  };

  if (loading && !user) {
    return (
      <div className="flex justify-center items-center h-screen">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-4xl lg:max-w-5xl mx-auto box-border space-y-6 sm:space-y-8 py-5 sm:py-10 px-4 sm:px-6 pb-28 md:pb-14 overflow-x-clip animate-in fade-in duration-500">
      <header className="flex flex-col space-y-2 w-full min-w-0">
        <Button variant="ghost" onClick={() => router.push('/settings')} className="w-fit -ml-2 text-muted-foreground hover:text-foreground">
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Settings Hub
        </Button>
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-headline font-bold text-foreground flex items-center gap-2.5 sm:gap-3 min-w-0 leading-tight break-words">
            <Palette className="h-7 w-7 sm:h-9 sm:w-9 text-primary shrink-0" />
            <span className="min-w-0">Appearance &amp; Style Hub</span>
        </h1>
        <p className="text-muted-foreground text-xs sm:text-sm font-medium break-words">
          Customize your visual atmosphere, bottom toolbar glass style, and reading layout. All changes apply instantly.
        </p>
      </header>

      {/* Bottom Toolbar Customization Studio */}
      <Card className="w-full min-w-0 max-w-full rounded-3xl sm:rounded-[2.25rem] border-border/50 shadow-xl bg-card/70 backdrop-blur-2xl overflow-hidden">
        <CardHeader className="p-4 sm:p-6 pb-3 sm:pb-4 flex flex-row flex-wrap sm:flex-nowrap items-start justify-between gap-3">
          <div className="space-y-1 flex-1 min-w-0">
            <CardTitle className="text-base sm:text-lg flex items-center gap-2">
              <SlidersHorizontal className="h-5 w-5 text-primary shrink-0" />
              <span className="min-w-0">Bottom Toolbar Design</span>
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm break-words">
              Customize glass finishes, definite icon styles, split Search bubble, labels, blur depth, and custom tints.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => updateToolbarPreference(DEFAULT_TOOLBAR_APPEARANCE, true)}
            className="shrink-0 whitespace-nowrap text-muted-foreground hover:text-foreground -mr-2 sm:mr-0"
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset
          </Button>
        </CardHeader>

        <CardContent className="p-4 sm:p-6 pt-0 space-y-5 sm:space-y-6 min-w-0">
          {/* Interactive Preview Stage */}
          <div className="space-y-2.5 w-full min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground min-w-0">
              <span className="min-w-0">Live preview · Drag across buttons to test the liquid glass slide</span>
              <span className="tabular-nums hidden sm:inline shrink-0">
                {previewItems[previewActiveIndex]?.label}
              </span>
            </div>
            <div
              className={cn(
                'relative w-full min-w-0 rounded-2xl p-4 sm:p-7 flex items-center justify-center overflow-hidden border border-border/50',
                isLightToolbarStyle(toolbarConfig.toolbarStyle)
                  ? 'bg-gradient-to-br from-sky-200 via-indigo-100 to-rose-100 dark:from-slate-800 dark:via-indigo-950/80 dark:to-sky-950/70'
                  : 'bg-gradient-to-br from-slate-300 via-sky-200/80 to-indigo-200 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950/70'
              )}
            >
              {/* Crisp background typography/refractors behind preview dock so transparency & blur show clearly */}
              <div aria-hidden="true" className="pointer-events-none absolute -left-8 -top-8 h-32 w-32 rounded-full bg-primary/40 blur-2xl" />
              <div aria-hidden="true" className="pointer-events-none absolute right-6 -bottom-10 h-32 w-40 rounded-full bg-sky-400/35 blur-2xl" />
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-around opacity-25 text-xs font-semibold tracking-widest uppercase text-foreground/60 select-none">
                <span>Chapter</span>
                <span>Stories</span>
                <span>Library</span>
              </div>
              <div
                className={cn(
                  'w-full min-w-0 relative z-10 transition-all duration-200',
                  toolbarConfig.toolbarLayout === 'compact-pill' ? 'max-w-[340px]' : 'max-w-md'
                )}
              >
                <LiquidGlassToolbarTrack
                  items={previewItems}
                  activeIndex={previewActiveIndex}
                  config={toolbarConfig}
                  allowSplitSearch
                  ariaLabel="Interactive bottom toolbar preview"
                  onSelectIndex={(idx) => setPreviewActiveIndex(idx)}
                />
              </div>
            </div>
          </div>

          {/* 6 Glass Style Selector Cards */}
          <div className="space-y-2.5 w-full min-w-0">
            <Label className="text-sm font-semibold">Glass Finish</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3 w-full min-w-0">
              {toolbarStyles.map((option) => {
                const selected = toolbarConfig.toolbarStyle === option.id;
                const lightCardSwatch = isLightToolbarStyle(option.id);
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => updateToolbarPreference({ toolbarStyle: option.id }, true)}
                    className={cn(
                      'group relative flex items-center gap-3 p-3 rounded-2xl border-2 text-left transition-all w-full min-w-0 min-h-[64px] overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                      selected
                        ? 'border-primary bg-primary/8 shadow-sm'
                        : 'border-border/60 bg-background/60 hover:bg-muted/60 hover:border-border'
                    )}
                  >
                    <div
                      aria-hidden="true"
                      className={cn(
                        'h-10 w-10 sm:h-11 sm:w-11 rounded-xl border shrink-0 shadow-inner flex items-center justify-center',
                        option.swatchClass
                      )}
                    >
                      {selected && (
                        <Check
                          className={cn(
                            'h-4 w-4 stroke-[2.5]',
                            lightCardSwatch
                              ? 'text-slate-900'
                              : option.id === 'classic'
                                ? 'text-primary'
                                : 'text-white'
                          )}
                        />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold leading-tight text-foreground break-words">{option.name}</p>
                      <p className="text-xs text-muted-foreground leading-snug mt-0.5 break-words">{option.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Icon Design, Layout & Labels Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 w-full min-w-0">
            <div className="space-y-3 rounded-2xl border border-border/50 bg-muted/25 p-3.5 sm:p-4 min-w-0">
              <div className="space-y-1">
                <Label className="text-sm font-semibold block">Icon Style</Label>
                <p className="text-xs text-muted-foreground">Choose solid glass active silhouettes, frosted duotone, or crisp strokes.</p>
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-background/70 border border-border/50">
                {iconStyleOptions.map((opt) => {
                  const active = toolbarConfig.toolbarIconStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateToolbarPreference({ toolbarIconStyle: opt.id })}
                      className={cn(
                        'min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap truncate',
                        active
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1 pt-1">
                <Label className="text-sm font-semibold block">Glass Refraction</Label>
                <p className="text-xs text-muted-foreground">Adjust backdrop blur &amp; glass edge highlight strength.</p>
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-background/70 border border-border/50">
                {intensityOptions.map((opt) => {
                  const active = toolbarConfig.toolbarGlassIntensity === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateToolbarPreference({ toolbarGlassIntensity: opt.id })}
                      className={cn(
                        'min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap truncate',
                        active
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border border-border/50 bg-muted/25 p-3.5 sm:p-4 min-w-0">
              <div className="space-y-1">
                <Label className="text-sm font-semibold block">Dock Layout</Label>
                <p className="text-xs text-muted-foreground">Try a unified capsule, detached Search orb, or compact bar.</p>
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-background/70 border border-border/50">
                {layoutOptions.map((opt) => {
                  const active = toolbarConfig.toolbarLayout === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateToolbarPreference({ toolbarLayout: opt.id })}
                      className={cn(
                        'min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap truncate',
                        active
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 mt-1 border-t border-border/40">
                <div className="space-y-0.5 flex-1 min-w-0">
                  <Label htmlFor="toolbar-show-labels" className="text-sm font-semibold block">
                    Show Tab Labels
                  </Label>
                  <p className="text-xs text-muted-foreground break-words">
                    Turn off for a minimal icon-only glass pill.
                  </p>
                </div>
                <Switch
                  id="toolbar-show-labels"
                  checked={toolbarConfig.toolbarShowLabels}
                  onCheckedChange={(v) => updateToolbarPreference({ toolbarShowLabels: v })}
                  className="shrink-0"
                />
              </div>
            </div>
          </div>

          {/* Custom Color Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 pt-1 w-full min-w-0">
            {/* Active & Glow Color */}
            <div className="w-full min-w-0 space-y-3 rounded-2xl border border-border/50 bg-muted/25 p-3.5 sm:p-4 overflow-hidden">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex-1 min-w-0">
                  <Label htmlFor="toolbar-tint-hex" className="text-sm font-semibold block">
                    Active &amp; Glow Color
                  </Label>
                  <p className="text-xs text-muted-foreground break-words">Colors the active icon, lens glow, and badges.</p>
                </div>
                {toolbarConfig.toolbarTintColor && (
                  <button
                    type="button"
                    onClick={() => updateToolbarPreference({ toolbarTintColor: '' })}
                    className="text-xs font-medium text-primary hover:underline whitespace-nowrap shrink-0"
                  >
                    Use accent
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full min-w-0">
                {TOOLBAR_TINT_SWATCHES.map((swatch) => {
                  const active = toolbarConfig.toolbarTintColor === swatch.value;
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      title={swatch.label}
                      aria-label={`Set active color to ${swatch.label}`}
                      onClick={() => updateToolbarPreference({ toolbarTintColor: swatch.value })}
                      className={cn(
                        'h-8 w-8 rounded-full border-2 transition-transform hover:scale-105 active:scale-95 flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                        active ? 'border-foreground scale-105 ring-2 ring-primary/30' : 'border-border/70'
                      )}
                      style={
                        swatch.value
                          ? { backgroundColor: swatch.value }
                          : { background: 'conic-gradient(from 0deg, hsl(var(--primary)), #8b5cf6, #ec4899, #f59e0b, hsl(var(--primary)))' }
                      }
                    >
                      {active && (
                        <Check
                          className={cn(
                            'h-3.5 w-3.5 stroke-[2.5]',
                            swatch.id === 'pearl' ? 'text-slate-900' : 'text-white drop-shadow'
                          )}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 pt-1 w-full min-w-0">
                <label
                  htmlFor="toolbar-tint-picker"
                  className="relative h-10 w-11 rounded-xl overflow-hidden border border-border shrink-0 cursor-pointer"
                  title="Pick any custom active color"
                >
                  <input
                    id="toolbar-tint-picker"
                    type="color"
                    value={toolbarConfig.toolbarTintColor || '#3b82f6'}
                    onChange={(e) => updateToolbarPreference({ toolbarTintColor: e.target.value })}
                    className="absolute -inset-2 h-14 w-16 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
                <Input
                  id="toolbar-tint-hex"
                  value={tintHexDraft}
                  placeholder="Theme accent (e.g. #3b82f6)"
                  onChange={(e) => {
                    const val = e.target.value;
                    setTintHexDraft(val);
                    if (val.trim() === '') {
                      updateToolbarPreference({ toolbarTintColor: '' });
                    } else {
                      const normalized = normalizeHexColor(val);
                      if (normalized) updateToolbarPreference({ toolbarTintColor: normalized });
                    }
                  }}
                  className="h-10 min-w-0 flex-1 w-full font-mono text-xs tabular-nums"
                  maxLength={7}
                />
              </div>
            </div>

            {/* Toolbar Background Surface Color */}
            <div className="w-full min-w-0 space-y-3 rounded-2xl border border-border/50 bg-muted/25 p-3.5 sm:p-4 overflow-hidden">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex-1 min-w-0">
                  <Label htmlFor="toolbar-surface-hex" className="text-sm font-semibold block">
                    Toolbar Background Color
                  </Label>
                  <p className="text-xs text-muted-foreground break-words">Tint the glass or classic dock with any color.</p>
                </div>
                {toolbarConfig.toolbarSurfaceColor && (
                  <button
                    type="button"
                    onClick={() => updateToolbarPreference({ toolbarSurfaceColor: '' })}
                    className="text-xs font-medium text-primary hover:underline whitespace-nowrap shrink-0"
                  >
                    Use default
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full min-w-0">
                {TOOLBAR_SURFACE_SWATCHES.map((swatch) => {
                  const active = toolbarConfig.toolbarSurfaceColor === swatch.value;
                  const lightSwatch =
                    swatch.id === 'frost' || swatch.id === 'mist' || swatch.id === 'blush' || swatch.id === 'butter';
                  return (
                    <button
                      key={swatch.id}
                      type="button"
                      title={swatch.label}
                      aria-label={`Set toolbar background to ${swatch.label}`}
                      onClick={() => updateToolbarPreference({ toolbarSurfaceColor: swatch.value })}
                      className={cn(
                        'h-8 w-8 rounded-full border-2 transition-transform hover:scale-105 active:scale-95 flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                        active ? 'border-foreground scale-105 ring-2 ring-primary/30' : 'border-border/70',
                        !swatch.value && 'bg-gradient-to-br from-white via-slate-400 to-slate-900'
                      )}
                      style={swatch.value ? { backgroundColor: swatch.value } : undefined}
                    >
                      {active && (
                        <Check
                          className={cn(
                            'h-3.5 w-3.5 stroke-[2.5]',
                            lightSwatch ? 'text-slate-900' : 'text-white drop-shadow'
                          )}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 pt-1 w-full min-w-0">
                <label
                  htmlFor="toolbar-surface-picker"
                  className="relative h-10 w-11 rounded-xl overflow-hidden border border-border shrink-0 cursor-pointer"
                  title="Pick any custom toolbar background color"
                >
                  <input
                    id="toolbar-surface-picker"
                    type="color"
                    value={toolbarConfig.toolbarSurfaceColor || (isLightToolbarStyle(toolbarConfig.toolbarStyle) ? '#f8fafc' : '#0b0e16')}
                    onChange={(e) => updateToolbarPreference({ toolbarSurfaceColor: e.target.value })}
                    className="absolute -inset-2 h-14 w-16 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
                <Input
                  id="toolbar-surface-hex"
                  value={surfaceHexDraft}
                  placeholder="Style default (e.g. #0f172a)"
                  onChange={(e) => {
                    const val = e.target.value;
                    setSurfaceHexDraft(val);
                    if (val.trim() === '') {
                      updateToolbarPreference({ toolbarSurfaceColor: '' });
                    } else {
                      const normalized = normalizeHexColor(val);
                      if (normalized) updateToolbarPreference({ toolbarSurfaceColor: normalized });
                    }
                  }}
                  className="h-10 min-w-0 flex-1 w-full font-mono text-xs tabular-nums"
                  maxLength={7}
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 w-full min-w-0">
        <div className="space-y-6 sm:space-y-8 w-full min-w-0">
            {/* Master Theme & Auto-Night Mode */}
            <Card className="w-full min-w-0 max-w-full rounded-3xl sm:rounded-[2.5rem] border-border/40 shadow-xl bg-card/60 backdrop-blur-2xl overflow-hidden">
                <CardHeader className="p-4 sm:p-6">
                    <CardTitle className="text-base sm:text-lg flex items-center gap-2"><Monitor className="h-5 w-5 text-primary shrink-0" /> Master Theme &amp; Sunset</CardTitle>
                    <CardDescription className="text-xs sm:text-sm break-words">Calibrate light, dark, and location-based night automation.</CardDescription>
                </CardHeader>
                <CardContent className="p-4 sm:p-6 pt-0 space-y-5 sm:space-y-6 min-w-0">
                    <RadioGroup value={theme} onValueChange={handleThemeChange} className="grid grid-cols-3 gap-2 sm:gap-3 w-full min-w-0">
                        {['light', 'dark', 'system'].map((t) => (
                            <div key={t} className="min-w-0">
                                <RadioGroupItem value={t} id={`theme-${t}`} className="peer sr-only" />
                                <Label htmlFor={`theme-${t}`} className="flex flex-col items-center justify-center rounded-2xl border-2 border-muted bg-background p-3 sm:p-4 hover:bg-accent cursor-pointer peer-data-[state=checked]:border-primary peer-data-[state=checked]:bg-primary/5 transition-all w-full min-w-0">
                                    {t === 'light' ? <Sun className="mb-1 h-5 w-5 text-orange-500 shrink-0" /> : t === 'dark' ? <Moon className="mb-1 h-5 w-5 text-blue-500 shrink-0" /> : <Monitor className="mb-1 h-5 w-5 shrink-0" />}
                                    <span className="capitalize text-[10px] font-bold uppercase whitespace-nowrap">{t}</span>
                                </Label>
                            </div>
                        ))}
                    </RadioGroup>

                    {/* Feature 1: Auto-Night Mode Toggle */}
                    <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-muted/30 border border-border/50 w-full min-w-0">
                        <div className="space-y-0.5 flex-1 min-w-0">
                            <Label htmlFor="auto-night" className="text-sm font-bold flex items-center gap-2">
                                <Clock className="h-4 w-4 text-primary shrink-0" /> Auto-Night Mode
                            </Label>
                            <p className="text-[11px] text-muted-foreground leading-snug break-words">
                                Automatically switches to dark theme at sunset (6:15 PM) and light at sunrise (6:00 AM)
                            </p>
                        </div>
                        <Switch 
                            id="auto-night" 
                            className="shrink-0"
                            checked={Boolean(localSettings.autoNightMode)} 
                            onCheckedChange={(v) => updateAppearance('autoNightMode', v)} 
                        />
                    </div>
                </CardContent>
            </Card>

            {/* Feature 2: Color Calibration (Accent Themes) */}
            <Card className="w-full min-w-0 max-w-full rounded-3xl sm:rounded-[2.5rem] border-border/40 shadow-xl bg-card/60 backdrop-blur-2xl overflow-hidden">
                <CardHeader className="p-4 sm:p-6">
                    <CardTitle className="text-base sm:text-lg flex items-center gap-2"><Layers className="h-5 w-5 text-primary shrink-0" /> Accent Palette</CardTitle>
                    <CardDescription className="text-xs sm:text-sm break-words">Choose your unique signal color across the platform.</CardDescription>
                </CardHeader>
                <CardContent className="p-4 sm:p-6 pt-0 min-w-0">
                    <ScrollArea className="h-52 w-full min-w-0">
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-2.5 pr-3 w-full min-w-0">
                            {accentColors.map((acc) => (
                                <button
                                    key={acc.id}
                                    type="button"
                                    onClick={() => updateAppearance('accentColor', acc.id)}
                                    className={cn(
                                        "flex flex-col items-center gap-1.5 p-2.5 sm:p-3 rounded-2xl border-2 transition-all w-full min-w-0 overflow-hidden",
                                        localSettings.accentColor === acc.id ? "border-primary bg-primary/10 shadow-sm" : "border-transparent bg-muted/30 hover:bg-muted/60"
                                    )}
                                >
                                    <span className="text-xl sm:text-2xl">{acc.emoji}</span>
                                    <span className="text-[10px] uppercase font-bold truncate w-full text-center">{acc.name}</span>
                                </button>
                            ))}
                        </div>
                    </ScrollArea>
                </CardContent>
            </Card>
        </div>

        <div className="space-y-6 sm:space-y-8 w-full min-w-0">
            {/* Feature 3, 4, 5: New Advanced Settings & Effects */}
            <Card className="w-full min-w-0 max-w-full rounded-3xl sm:rounded-[2.5rem] border-border/40 shadow-xl bg-card/60 backdrop-blur-2xl overflow-hidden">
                <CardHeader className="p-4 sm:p-6">
                    <CardTitle className="text-base sm:text-lg flex items-center gap-2"><Wand2 className="h-5 w-5 text-primary shrink-0" /> Advanced Visual &amp; UX Features</CardTitle>
                    <CardDescription className="text-xs sm:text-sm break-words">5 essential improvements for tailored session comfort.</CardDescription>
                </CardHeader>
                <CardContent className="p-4 sm:p-6 pt-0 space-y-3 sm:space-y-4 min-w-0">
                    {/* Feature 1 (New): Quick Audio Bar */}
                    <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-muted/30 border border-border/50 w-full min-w-0">
                        <div className="space-y-0.5 flex-1 min-w-0">
                            <Label htmlFor="quick-audio" className="text-sm font-bold flex items-center gap-2">
                                <Volume2 className="h-4 w-4 text-emerald-500 shrink-0" />
                                <span className="min-w-0 break-words">Persistent Reader Audio Bar</span>
                            </Label>
                            <p className="text-[11px] text-muted-foreground leading-snug break-words">Show quick play/pause controls in reader header</p>
                        </div>
                        <Switch id="quick-audio" className="shrink-0" checked={Boolean(localSettings.quickAudioBar)} onCheckedChange={(v) => updateAppearance('quickAudioBar', v)} />
                    </div>

                    {/* Feature 2 (New): Immersive Focus Mode */}
                    <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-muted/30 border border-border/50 w-full min-w-0">
                        <div className="space-y-0.5 flex-1 min-w-0">
                            <Label htmlFor="immersive-focus" className="text-sm font-bold flex items-center gap-2">
                                <ShieldCheck className="h-4 w-4 text-purple-500 shrink-0" />
                                <span className="min-w-0 break-words">Immersive Focus Hide</span>
                            </Label>
                            <p className="text-[11px] text-muted-foreground leading-snug break-words">Auto-hide non-essential badges and stats when scrolling</p>
                        </div>
                        <Switch id="immersive-focus" className="shrink-0" checked={Boolean(localSettings.immersiveFocus)} onCheckedChange={(v) => updateAppearance('immersiveFocus', v)} />
                    </div>

                    {/* Feature 3: Dynamic Vignette */}
                    <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-muted/30 border border-border/50 w-full min-w-0">
                        <div className="space-y-0.5 flex-1 min-w-0">
                            <Label htmlFor="vignette" className="text-sm font-bold block break-words">Dynamic Vignette</Label>
                            <p className="text-[11px] text-muted-foreground leading-snug break-words">Soft focus edges for deep concentration</p>
                        </div>
                        <Switch id="vignette" className="shrink-0" checked={Boolean(localSettings.vignetteMode)} onCheckedChange={(v) => updateAppearance('vignetteMode', v)} />
                    </div>

                    {/* Feature 4: High Contrast Text */}
                    <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-muted/30 border border-border/50 w-full min-w-0">
                        <div className="space-y-0.5 flex-1 min-w-0">
                            <Label htmlFor="contrast" className="text-sm font-bold block break-words">High Contrast Mode</Label>
                            <p className="text-[11px] text-muted-foreground leading-snug break-words">Sharpen typography and node boundaries</p>
                        </div>
                        <Switch id="contrast" className="shrink-0" checked={Boolean(localSettings.highContrast)} onCheckedChange={(v) => updateAppearance('highContrast', v)} />
                    </div>

                    {/* Feature 5: Glassmorphism Blur */}
                    <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-muted/30 border border-border/50 w-full min-w-0">
                        <div className="space-y-0.5 flex-1 min-w-0">
                            <Label htmlFor="glass" className="text-sm font-bold block break-words">Glassmorphism Effects</Label>
                            <p className="text-[11px] text-muted-foreground leading-snug break-words">Frosted backdrop blurs across menus and overlays</p>
                        </div>
                        <Switch id="glass" className="shrink-0" checked={Boolean(localSettings.glassmorphism)} onCheckedChange={(v) => updateAppearance('glassmorphism', v)} />
                    </div>
                </CardContent>
            </Card>
        </div>
      </div>
      
      <footer className="pt-8 text-center w-full min-w-0">
        <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-muted-foreground/40 break-words">Visual Atmosphere &amp; Sunset Engine • D4RKV3NOM Core</p>
      </footer>
    </div>
  );
}
