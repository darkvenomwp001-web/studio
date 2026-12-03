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
    Zap, 
    Sparkles, 
    Wand2, 
    Layers, 
    Clock, 
    ShieldCheck, 
    Type, 
    Volume2, 
    Sliders,
    Check
} from 'lucide-react';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useTheme } from 'next-themes';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { useState, useEffect } from 'react';
import { useToast } from '@/hooks/use-toast';
import { ScrollArea } from '@/components/ui/scroll-area';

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

export default function AppearanceSettingsPage() {
  const { user, loading, updateUserProfile } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();
  
  const [localSettings, setLocalSettings] = useState(user?.appearanceSettings || {
    accentColor: 'default',
    fontFamily: 'sans',
    density: 'cozy',
    glassmorphism: true,
    oledMode: false,
    motionLevel: 'full',
    vignetteMode: false,
    highContrast: false,
    parchmentMode: false,
    cornerStyle: 'rounded',
    ambientSound: 'none',
    autoNightMode: false,
    quickAudioBar: true,
    immersiveFocus: false,
    fontSizeMultiplier: 'normal',
    hapticFeedback: true
  });

  useEffect(() => {
    if (user?.appearanceSettings) {
      setLocalSettings(user.appearanceSettings);
    }
  }, [user?.appearanceSettings]);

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
    <div className="w-full min-w-0 max-w-4xl mx-auto space-y-8 sm:space-y-10 py-6 sm:py-10 px-3.5 sm:px-6 pb-28 animate-in fade-in duration-700">
      <header className="flex flex-col space-y-2">
        <Button variant="ghost" onClick={() => router.push('/settings')} className="w-fit -ml-2 text-muted-foreground hover:text-foreground">
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Settings Hub
        </Button>
        <h1 className="text-2xl sm:text-3xl md:text-5xl font-headline font-bold text-foreground flex items-center gap-3 sm:gap-4">
            <Palette className="h-8 w-8 sm:h-10 sm:w-10 text-primary shrink-0" /> Appearance & Style Hub
        </h1>
        <p className="text-muted-foreground text-sm font-medium">
          Customize your visual atmosphere, sunset automation, and reading typography. All changes save instantly.
        </p>
      </header>

      <div className="grid md:grid-cols-2 gap-8">
        <div className="space-y-8">
            {/* Master Theme & Auto-Night Mode */}
            <Card className="rounded-[2.5rem] border-border/40 shadow-xl bg-card/60 backdrop-blur-2xl">
                <CardHeader>
                    <CardTitle className="text-lg flex items-center gap-2"><Monitor className="h-5 w-5 text-primary" /> Master Theme & Sunset</CardTitle>
                    <CardDescription>Calibrate light, dark, and location-based night automation.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                    <RadioGroup value={theme} onValueChange={handleThemeChange} className="grid grid-cols-3 gap-3">
                        {['light', 'dark', 'system'].map((t) => (
                            <div key={t}>
                                <RadioGroupItem value={t} id={`theme-${t}`} className="peer sr-only" />
                                <Label htmlFor={`theme-${t}`} className="flex flex-col items-center justify-center rounded-2xl border-2 border-muted bg-background p-4 hover:bg-accent cursor-pointer peer-data-[state=checked]:border-primary peer-data-[state=checked]:bg-primary/5 transition-all">
                                    {t === 'light' ? <Sun className="mb-1 h-5 w-5 text-orange-500" /> : t === 'dark' ? <Moon className="mb-1 h-5 w-5 text-blue-500" /> : <Monitor className="mb-1 h-5 w-5" />}
                                    <span className="capitalize text-[10px] font-bold uppercase">{t}</span>
                                </Label>
                            </div>
                        ))}
                    </RadioGroup>

                    {/* Feature 1: Auto-Night Mode Toggle */}
                    <div className="flex items-center justify-between p-4 rounded-2xl bg-muted/30 border border-border/50">
                        <div className="space-y-0.5 pr-2">
                            <Label htmlFor="auto-night" className="text-sm font-bold flex items-center gap-2">
                                <Clock className="h-4 w-4 text-primary" /> Auto-Night Mode
                            </Label>
                            <p className="text-[10px] text-muted-foreground uppercase tracking-tight">
                                Automatically switches to dark theme at sunset (6:15 PM) and light at sunrise (6:00 AM)
                            </p>
                        </div>
                        <Switch 
                            id="auto-night" 
                            checked={Boolean(localSettings.autoNightMode)} 
                            onCheckedChange={(v) => updateAppearance('autoNightMode', v)} 
                        />
                    </div>
                </CardContent>
            </Card>

            {/* Feature 2: Color Calibration (Accent Themes) */}
            <Card className="rounded-[2.5rem] border-border/40 shadow-xl bg-card/60 backdrop-blur-2xl">
                <CardHeader>
                    <CardTitle className="text-lg flex items-center gap-2"><Layers className="h-5 w-5 text-primary" /> Accent Palette</CardTitle>
                    <CardDescription>Choose your unique signal color across the platform.</CardDescription>
                </CardHeader>
                <CardContent>
                    <ScrollArea className="h-52">
                        <div className="grid grid-cols-3 gap-2.5 pr-4">
                            {accentColors.map((acc) => (
                                <button
                                    key={acc.id}
                                    onClick={() => updateAppearance('accentColor', acc.id)}
                                    className={cn(
                                        "flex flex-col items-center gap-1.5 p-3 rounded-2xl border-2 transition-all text-left",
                                        localSettings.accentColor === acc.id ? "border-primary bg-primary/10 shadow-sm" : "border-transparent bg-muted/30 hover:bg-muted/60"
                                    )}
                                >
                                    <span className="text-2xl">{acc.emoji}</span>
                                    <span className="text-[9px] uppercase font-bold truncate w-full text-center">{acc.name}</span>
                                </button>
                            ))}
                        </div>
                    </ScrollArea>
                </CardContent>
            </Card>
        </div>

        <div className="space-y-8">
            {/* Feature 3, 4, 5: New Advanced Settings & Effects */}
            <Card className="rounded-[2.5rem] border-border/40 shadow-xl bg-card/60 backdrop-blur-2xl">
                <CardHeader>
                    <CardTitle className="text-lg flex items-center gap-2"><Wand2 className="h-5 w-5 text-primary" /> Advanced Visual & UX Features</CardTitle>
                    <CardDescription>5 essential improvements for tailored session comfort.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {/* Feature 1 (New): Quick Audio Bar */}
                    <div className="flex items-center justify-between p-4 rounded-2xl bg-muted/30 border border-border/50">
                        <div className="space-y-0.5 pr-2">
                            <Label htmlFor="quick-audio" className="text-sm font-bold flex items-center gap-2">
                                <Volume2 className="h-4 w-4 text-emerald-500" /> Persistent Reader Audio Bar
                            </Label>
                            <p className="text-[10px] text-muted-foreground uppercase tracking-tight">Show quick play/pause controls in reader header</p>
                        </div>
                        <Switch id="quick-audio" checked={Boolean(localSettings.quickAudioBar)} onCheckedChange={(v) => updateAppearance('quickAudioBar', v)} />
                    </div>

                    {/* Feature 2 (New): Immersive Focus Mode */}
                    <div className="flex items-center justify-between p-4 rounded-2xl bg-muted/30 border border-border/50">
                        <div className="space-y-0.5 pr-2">
                            <Label htmlFor="immersive-focus" className="text-sm font-bold flex items-center gap-2">
                                <ShieldCheck className="h-4 w-4 text-purple-500" /> Immersive Focus Hide
                            </Label>
                            <p className="text-[10px] text-muted-foreground uppercase tracking-tight">Auto-hide non-essential badges and stats when scrolling</p>
                        </div>
                        <Switch id="immersive-focus" checked={Boolean(localSettings.immersiveFocus)} onCheckedChange={(v) => updateAppearance('immersiveFocus', v)} />
                    </div>

                    {/* Feature 3: Dynamic Vignette */}
                    <div className="flex items-center justify-between p-4 rounded-2xl bg-muted/30 border border-border/50">
                        <div className="space-y-0.5 pr-2">
                            <Label htmlFor="vignette" className="text-sm font-bold block">Dynamic Vignette</Label>
                            <p className="text-[10px] text-muted-foreground uppercase tracking-tight">Soft focus edges for deep concentration</p>
                        </div>
                        <Switch id="vignette" checked={Boolean(localSettings.vignetteMode)} onCheckedChange={(v) => updateAppearance('vignetteMode', v)} />
                    </div>

                    {/* Feature 4: High Contrast Text */}
                    <div className="flex items-center justify-between p-4 rounded-2xl bg-muted/30 border border-border/50">
                        <div className="space-y-0.5 pr-2">
                            <Label htmlFor="contrast" className="text-sm font-bold block">High Contrast Mode</Label>
                            <p className="text-[10px] text-muted-foreground uppercase tracking-tight">Sharpen typography and node boundaries</p>
                        </div>
                        <Switch id="contrast" checked={Boolean(localSettings.highContrast)} onCheckedChange={(v) => updateAppearance('highContrast', v)} />
                    </div>

                    {/* Feature 5: Glassmorphism Blur */}
                    <div className="flex items-center justify-between p-4 rounded-2xl bg-muted/30 border border-border/50">
                        <div className="space-y-0.5 pr-2">
                            <Label htmlFor="glass" className="text-sm font-bold block">Glassmorphism Effects</Label>
                            <p className="text-[10px] text-muted-foreground uppercase tracking-tight">Frosted backdrop blurs across menus and overlays</p>
                        </div>
                        <Switch id="glass" checked={Boolean(localSettings.glassmorphism)} onCheckedChange={(v) => updateAppearance('glassmorphism', v)} />
                    </div>
                </CardContent>
            </Card>
        </div>
      </div>
      
      <footer className="pt-10 text-center">
        <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-muted-foreground/40">Visual Atmosphere & Sunset Engine • D4RKV3NOM Core</p>
      </footer>
    </div>
  );
}
