'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Download, PlusSquare, Share, Smartphone, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { cn } from '@/lib/utils';

interface PWAInstallButtonProps {
  compact?: boolean;
  showFallbackInfo?: boolean;
  className?: string;
}

export function PWAInstallButton({
  compact = false,
  showFallbackInfo = false,
  className,
}: PWAInstallButtonProps) {
  const { isInstalled, isIOS, isInstalling, canInstallNative, canShowIOSGuide, promptInstall } =
    usePWAInstall();
  const [iosModalOpen, setIosModalOpen] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (canInstallNative) {
    return (
      <Button
        type="button"
        size={compact ? 'sm' : 'default'}
        variant={compact ? 'outline' : 'secondary'}
        disabled={isInstalling}
        onClick={() => {
          void promptInstall();
        }}
        className={cn(
          'rounded-xl font-semibold gap-2 shrink-0 whitespace-nowrap',
          compact ? 'min-h-[40px] px-3.5 text-xs' : 'min-h-[44px] px-4 text-sm',
          className
        )}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>{isInstalling ? 'Installing...' : 'Install Phone App'}</span>
      </Button>
    );
  }

  if (canShowIOSGuide || showFallbackInfo) {
    return (
      <>
        <Button
          type="button"
          size={compact ? 'sm' : 'default'}
          variant="outline"
          onClick={() => setIosModalOpen(true)}
          className={cn(
            'rounded-xl font-semibold gap-2 shrink-0 whitespace-nowrap',
            compact ? 'min-h-[40px] px-3.5 text-xs' : 'min-h-[44px] px-4 text-sm',
            className
          )}
        >
          <Smartphone className="h-4 w-4 shrink-0" />
          <span>{isIOS ? 'Add to Home Screen' : 'Install on Phone'}</span>
        </Button>

        <Dialog open={iosModalOpen} onOpenChange={setIosModalOpen}>
          <DialogContent className="max-w-md rounded-2xl border-border/60 bg-background/95 backdrop-blur-xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 font-headline text-lg">
                <Smartphone className="h-5 w-5 text-primary" />
                {isIOS ? 'Install DVHIDEOUT on iPhone / iPad' : 'Install DVHIDEOUT on Your Phone'}
              </DialogTitle>
              <DialogDescription className="text-xs sm:text-sm">
                {isIOS
                  ? 'Apple requires websites to be added to your Home Screen before phone push notifications can appear.'
                  : 'Install DVHIDEOUT as an app to receive reliable lock-screen notifications and quick launch.'}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2 text-sm">
              {isIOS ? (
                <>
                  <div className="flex items-start gap-3 rounded-xl border border-border/50 bg-muted/40 p-3">
                    <div className="h-8 w-8 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                      <Share className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">1. Tap the Safari Share button</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Open this site in Safari and tap the square Share icon in the browser toolbar.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-xl border border-border/50 bg-muted/40 p-3">
                    <div className="h-8 w-8 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                      <PlusSquare className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">2. Choose &ldquo;Add to Home Screen&rdquo;</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Scroll down the Share sheet, tap Add to Home Screen, then tap Add.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-xl border border-border/50 bg-muted/40 p-3">
                    <div className="h-8 w-8 rounded-lg bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">3. Open from Home Screen &amp; enable alerts</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Launch the new DVHIDEOUT icon and tap Enable Phone Notifications in Settings.
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-border/50 bg-muted/40 p-3">
                    <p className="font-semibold text-foreground">Android Chrome / Edge</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Open the browser menu (three dots) and tap <strong>Install app</strong> or{' '}
                      <strong>Add to Home screen</strong>.
                    </p>
                  </div>
                  <div className="rounded-xl border border-border/50 bg-muted/40 p-3">
                    <p className="font-semibold text-foreground">iPhone / iPad Safari</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Tap the <strong>Share</strong> icon in Safari and choose{' '}
                      <strong>Add to Home Screen</strong>, then launch the installed app.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <Button type="button" onClick={() => setIosModalOpen(false)} className="rounded-xl">
                Got it
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }

  return null;
}
