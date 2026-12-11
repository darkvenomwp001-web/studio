'use client';

import { useState, useEffect, useCallback } from 'react';
import { isIOSDevice, isStandalonePWA } from '@/lib/push-client';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

declare global {
  interface Window {
    __dvhideoutInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const updateState = () => {
      setIsInstalled(isStandalonePWA());
      setIsIOS(isIOSDevice());
      if (window.__dvhideoutInstallPrompt) {
        setDeferredPrompt(window.__dvhideoutInstallPrompt);
      }
    };

    updateState();

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleMediaChange = () => updateState();
    mediaQuery.addEventListener?.('change', handleMediaChange);

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEvent;
      window.__dvhideoutInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleAppInstalled = () => {
      window.__dvhideoutInstallPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      mediaQuery.removeEventListener?.('change', handleMediaChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const activePrompt =
      deferredPrompt || (typeof window !== 'undefined' ? window.__dvhideoutInstallPrompt : null);
    if (!activePrompt) return 'unavailable';
    setIsInstalling(true);
    try {
      await activePrompt.prompt();
      const { outcome } = await activePrompt.userChoice;
      if (outcome === 'accepted') {
        if (typeof window !== 'undefined') {
          window.__dvhideoutInstallPrompt = null;
        }
        setDeferredPrompt(null);
        setIsInstalled(true);
      }
      return outcome;
    } catch {
      return 'dismissed';
    } finally {
      setIsInstalling(false);
    }
  }, [deferredPrompt]);

  return {
    isInstalled,
    isIOS,
    isInstalling,
    canInstallNative: Boolean(deferredPrompt) && !isInstalled,
    canShowIOSGuide: isIOS && !isInstalled,
    promptInstall,
  };
}
