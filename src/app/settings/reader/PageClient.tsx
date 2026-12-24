'use client';

import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Loader2, ArrowLeft, BookMarked, Smartphone, Zap } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useState, useEffect } from 'react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

export default function ReaderSettingsPage() {
  const { user, loading, updateUserProfile, authLoading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  
  const defaultReaderSettings = {
    swipeToNavigate: true,
    navigationStyle: 'horizontal' as 'horizontal' | 'vertical',
    autoNextChapter: false,
    lineFocus: false,
    autoScroll: false,
    hapticFeedback: true,
    showReadingTime: true,
  };

  const [localSettings, setLocalSettings] = useState({
    ...defaultReaderSettings,
    ...(user?.readerSettings || {}),
  });

  useEffect(() => {
    if (user?.readerSettings) {
      setLocalSettings((prev) => ({
        ...prev,
        ...user.readerSettings,
      }));
    }
  }, [user?.readerSettings]);

  const updateReaderSetting = async (key: string, value: any) => {
    const updated = { ...localSettings, [key]: value };
    setLocalSettings(updated);
    
    try {
      await updateUserProfile({ readerSettings: updated });
    } catch (error) {
      toast({ 
        title: "Update Failed", 
        description: "Failed to save reading preferences.", 
        variant: "destructive" 
      });
    }
  };

  if (loading && !user) {
    return (
      <div className="flex justify-center items-center min-h-screen">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-2xl lg:max-w-4xl mx-auto space-y-6 sm:space-y-8 py-5 sm:py-10 px-4 sm:px-6 pb-28 md:pb-14 overflow-x-clip animate-in fade-in duration-500">
      <header className="w-full min-w-0">
        <Button variant="ghost" onClick={() => router.push('/settings')} className="mb-2 -ml-2 text-muted-foreground hover:text-foreground">
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Settings
        </Button>
        <h1 className="text-2xl sm:text-3xl font-headline font-bold text-foreground flex items-center gap-2.5 sm:gap-3 min-w-0 break-words">
            <BookMarked className="h-7 w-7 sm:h-8 sm:w-8 text-primary shrink-0" /> Reader Preferences
        </h1>
        <p className="text-muted-foreground text-sm break-words">Fine-tune your reading comfort and interactions.</p>
      </header>

      <div className="space-y-6 w-full min-w-0">
        <Card className="w-full min-w-0 rounded-3xl sm:rounded-[2rem] border-border/40 shadow-lg bg-card/50 backdrop-blur-sm overflow-hidden">
            <CardHeader className="p-4 sm:p-6">
                <CardTitle className="flex items-center gap-2 text-base sm:text-lg"><Smartphone className="h-5 w-5 text-primary shrink-0" /> Core Controls</CardTitle>
                <CardDescription className="text-xs sm:text-sm break-words">Essential movements for moving through the archives.</CardDescription>
            </CardHeader>
            <CardContent className="p-4 sm:p-6 pt-0 space-y-3 sm:space-y-4 min-w-0">
                <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-muted/20 border border-border/40 w-full min-w-0">
                    <div className="space-y-0.5 flex-1 min-w-0">
                        <Label htmlFor="swipe-toggle" className="text-sm font-bold block break-words">Swipe to Navigate</Label>
                        <p className="text-[11px] text-muted-foreground leading-snug break-words">Turn pages with a simple flick</p>
                    </div>
                    <Switch id="swipe-toggle" className="shrink-0" checked={localSettings.swipeToNavigate} onCheckedChange={(v) => updateReaderSetting('swipeToNavigate', v)} />
                </div>

                <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-muted/20 border border-border/40 w-full min-w-0">
                    <div className="space-y-0.5 flex-1 min-w-0">
                        <Label htmlFor="auto-next" className="text-sm font-bold block break-words">Auto-Next Chapter</Label>
                        <p className="text-[11px] text-muted-foreground leading-snug break-words">Seamlessly load the next part</p>
                    </div>
                    <Switch id="auto-next" className="shrink-0" checked={localSettings.autoNextChapter} onCheckedChange={(v) => updateReaderSetting('autoNextChapter', v)} />
                </div>
            </CardContent>
        </Card>

        <Card className="w-full min-w-0 rounded-3xl sm:rounded-[2rem] border-border/40 shadow-lg bg-card/50 backdrop-blur-sm overflow-hidden">
            <CardHeader className="p-4 sm:p-6">
                <CardTitle className="flex items-center gap-2 text-base sm:text-lg"><Zap className="h-5 w-5 text-yellow-500 shrink-0" /> Immersive Experience</CardTitle>
                <CardDescription className="text-xs sm:text-sm break-words">Real-time features designed for deep reading focus.</CardDescription>
            </CardHeader>
            <CardContent className="p-4 sm:p-6 pt-0 space-y-3 sm:space-y-4 min-w-0">
                <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-muted/20 border border-border/40 w-full min-w-0">
                    <div className="space-y-0.5 flex-1 min-w-0">
                        <Label htmlFor="line-focus" className="text-sm font-bold block break-words">Line-Focus Mode</Label>
                        <p className="text-[11px] text-muted-foreground leading-snug break-words">Highlights only the active line</p>
                    </div>
                    <Switch id="line-focus" className="shrink-0" checked={localSettings.lineFocus} onCheckedChange={(v) => updateReaderSetting('lineFocus', v)} />
                </div>

                <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-muted/20 border border-border/40 w-full min-w-0">
                    <div className="space-y-0.5 flex-1 min-w-0">
                        <Label htmlFor="auto-scroll" className="text-sm font-bold block break-words">Hands-Free Scrolling</Label>
                        <p className="text-[11px] text-muted-foreground leading-snug break-words">Text moves at your preferred speed</p>
                    </div>
                    <Switch id="auto-scroll" className="shrink-0" checked={localSettings.autoScroll} onCheckedChange={(v) => updateReaderSetting('autoScroll', v)} />
                </div>

                <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-muted/20 border border-border/40 w-full min-w-0">
                    <div className="space-y-0.5 flex-1 min-w-0">
                        <Label htmlFor="haptic-fb" className="text-sm font-bold block break-words">Haptic Feedback</Label>
                        <p className="text-[11px] text-muted-foreground leading-snug break-words">Feel the pulse of every page turn</p>
                    </div>
                    <Switch id="haptic-fb" className="shrink-0" checked={localSettings.hapticFeedback} onCheckedChange={(v) => updateReaderSetting('hapticFeedback', v)} />
                </div>

                <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4 rounded-2xl bg-muted/20 border border-border/40 w-full min-w-0">
                    <div className="space-y-0.5 flex-1 min-w-0">
                        <Label htmlFor="read-time" className="text-sm font-bold block break-words">Reading Time</Label>
                        <p className="text-[11px] text-muted-foreground leading-snug break-words">Show estimated time left in chapter</p>
                    </div>
                    <Switch id="read-time" className="shrink-0" checked={localSettings.showReadingTime} onCheckedChange={(v) => updateReaderSetting('showReadingTime', v)} />
                </div>
            </CardContent>
        </Card>
      </div>

      <footer className="pt-8 text-center w-full min-w-0">
        <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-muted-foreground/30 break-words">User Experience • D4RKV3NOM Core</p>
      </footer>
    </div>
  );
}
