'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Download,
  PlusSquare,
  Share,
  Smartphone,
  CheckCircle2,
  MoreVertical,
} from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { CANONICAL_APP_ORIGIN, CANONICAL_APP_URL } from '@/lib/app-version';
import { cn } from '@/lib/utils';

const HOME_SCREEN_LOGO = '/assets/aistudio/file_00000000f1cc8209a173e1657e0429d8_1435cabf.png';

interface PWAInstallButtonProps {
  compact?: boolean;
  showFallbackInfo?: boolean;
  label?: string;
  className?: string;
}

export function PWAInstallButton({
  compact = false,
  showFallbackInfo = false,
  label,
  className,
}: PWAInstallButtonProps) {
  const { isInstalled, isIOS, isInstalling, canInstallNative, canShowIOSGuide, promptInstall } =
    usePWAInstall();
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [isCanonicalOrigin, setIsCanonicalOrigin] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsCanonicalOrigin(window.location.origin === CANONICAL_APP_ORIGIN);
  }, []);

  if (isInstalled) {
    return null;
  }

  const canTriggerDirectInstall = canInstallNative && isCanonicalOrigin;

  if (canTriggerDirectInstall && !showFallbackInfo) {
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
        <span>{isInstalling ? 'Adding...' : label || 'Add to Homescreen'}</span>
      </Button>
    );
  }

  if (canInstallNative || canShowIOSGuide || showFallbackInfo) {
    return (
      <>
        <Button
          type="button"
          size={compact ? 'sm' : 'default'}
          variant={canTriggerDirectInstall ? 'default' : 'outline'}
          disabled={isInstalling}
          onClick={() => setInstallModalOpen(true)}
          className={cn(
            'rounded-xl font-semibold gap-2 shrink-0 whitespace-nowrap',
            compact ? 'min-h-[40px] px-3.5 text-xs' : 'min-h-[44px] px-4 text-sm',
            className
          )}
        >
          {canTriggerDirectInstall ? (
            <Download className="h-4 w-4 shrink-0" />
          ) : (
            <Smartphone className="h-4 w-4 shrink-0" />
          )}
          <span>{label || 'Add to Homescreen'}</span>
        </Button>

        <Dialog open={installModalOpen} onOpenChange={setInstallModalOpen}>
          <DialogContent className="max-w-md rounded-2xl border-border/60 bg-background/95 backdrop-blur-xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 font-headline text-lg">
                <Smartphone className="h-5 w-5 text-primary" />
                Add DVHIDEOUT to Homescreen
              </DialogTitle>
              <DialogDescription className="text-xs sm:text-sm">
                Add{' '}
                <span className="font-semibold text-foreground">{CANONICAL_APP_URL}</span> to your
                phone Home Screen so every notification opens inside the real DVHIDEOUT app.
              </DialogDescription>
            </DialogHeader>

            {/* Home Screen Icon Preview */}
            <div className="flex items-center gap-3.5 rounded-2xl border border-border/60 bg-muted/40 p-3.5">
              <div className="relative h-14 w-14 rounded-2xl overflow-hidden bg-white border border-border/40 shadow-md shrink-0">
                <Image
                  src={HOME_SCREEN_LOGO}
                  alt="DVHIDEOUT Home Screen Logo"
                  fill
                  className="object-contain p-1"
                  unoptimized
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-foreground truncate">DVHIDEOUT</p>
                <p className="text-xs text-primary font-medium truncate">{CANONICAL_APP_URL}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Home Screen app icon &bull; Standalone phone mode
                </p>
              </div>
            </div>

            {canTriggerDirectInstall ? (
              <Button
                type="button"
                disabled={isInstalling}
                onClick={async () => {
                  const outcome = await promptInstall();
                  if (outcome === 'accepted') {
                    setInstallModalOpen(false);
                  }
                }}
                className="w-full min-h-[44px] rounded-xl font-semibold gap-2"
              >
                <Download className="h-4 w-4 shrink-0" />
                <span>{isInstalling ? 'Adding to Homescreen...' : 'Add to Homescreen'}</span>
              </Button>
            ) : (
              <Button asChild className="w-full min-h-[44px] rounded-xl font-semibold gap-2">
                <a href={CANONICAL_APP_URL} target="_blank" rel="noopener noreferrer">
                  <PlusSquare className="h-4 w-4 shrink-0" />
                  <span>Add to Homescreen</span>
                </a>
              </Button>
            )}

            <div className="space-y-3 py-1 text-sm">
              {isIOS ? (
                <>
                  <div className="flex items-start gap-3 rounded-xl border border-border/50 bg-muted/40 p-3">
                    <div className="h-8 w-8 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                      <Share className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">1. Open {CANONICAL_APP_URL} in Safari</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Tap <strong>Add to Homescreen</strong> above to open the official site, then tap the Share icon.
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
                  <div className="flex items-start gap-3 rounded-xl border border-border/50 bg-muted/40 p-3">
                    <div className="h-8 w-8 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                      <MoreVertical className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">Android Chrome / Edge</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Open <strong>{CANONICAL_APP_URL}</strong> via <strong>Add to Homescreen</strong>, then tap the browser menu (<strong>⋮</strong>) and choose{' '}
                        <strong>Add to Home screen</strong> or <strong>Install app</strong>.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-xl border border-border/50 bg-muted/40 p-3">
                    <div className="h-8 w-8 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                      <Share className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">iPhone / iPad Safari</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Open <strong>{CANONICAL_APP_URL}</strong> in Safari, tap <strong>Share</strong>, choose{' '}
                        <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {canTriggerDirectInstall ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={isInstalling}
                  onClick={async () => {
                    const outcome = await promptInstall();
                    if (outcome === 'accepted') {
                      setInstallModalOpen(false);
                    }
                  }}
                  className="rounded-xl gap-1.5"
                >
                  <PlusSquare className="h-3.5 w-3.5" />
                  <span>{isInstalling ? 'Adding...' : 'Add to Homescreen'}</span>
                </Button>
              ) : (
                <Button asChild size="sm" className="rounded-xl gap-1.5">
                  <a href={CANONICAL_APP_URL} target="_blank" rel="noopener noreferrer">
                    <PlusSquare className="h-3.5 w-3.5" />
                    <span>Add to Homescreen</span>
                  </a>
                </Button>
              )}
              <Button type="button" variant="outline" onClick={() => setInstallModalOpen(false)} className="rounded-xl">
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
