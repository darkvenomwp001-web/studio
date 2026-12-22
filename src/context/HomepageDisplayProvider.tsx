'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { HomepageDisplayConfig } from '@/types';
import {
  DEFAULT_HOMEPAGE_DISPLAY_CONFIG,
  normalizeHomepageDisplayConfig,
  getAspectRatioCss,
  getCardShadowClass,
  getBannerAspectClass,
} from '@/lib/homepage-display';

interface HomepageDisplayContextValue {
  config: HomepageDisplayConfig;
  aspectRatioCss: string;
  shadowClass: string;
  bannerAspectClass: string;
}

const HomepageDisplayContext = createContext<HomepageDisplayContextValue>({
  config: DEFAULT_HOMEPAGE_DISPLAY_CONFIG,
  aspectRatioCss: getAspectRatioCss(DEFAULT_HOMEPAGE_DISPLAY_CONFIG.cardAspectRatio),
  shadowClass: getCardShadowClass(DEFAULT_HOMEPAGE_DISPLAY_CONFIG.cardShadow),
  bannerAspectClass: getBannerAspectClass(DEFAULT_HOMEPAGE_DISPLAY_CONFIG.bannerHeight),
});

function applyDisplayCssVars(cfg: HomepageDisplayConfig) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--book-card-w-mobile', `${cfg.cardWidthMobile}px`);
  root.style.setProperty('--book-card-w-desktop', `${cfg.cardWidthDesktop}px`);
  root.style.setProperty('--book-card-gap', `${cfg.cardGap}px`);
  root.style.setProperty('--book-card-radius', `${cfg.cardRadius}px`);
  root.style.setProperty('--book-card-aspect', getAspectRatioCss(cfg.cardAspectRatio));
  root.style.setProperty('--homepage-banner-radius', `${cfg.bannerRadius}px`);
}

export function HomepageDisplayProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<HomepageDisplayConfig>(DEFAULT_HOMEPAGE_DISPLAY_CONFIG);

  useEffect(() => {
    applyDisplayCssVars(config);
  }, [config]);

  useEffect(() => {
    if (!db) return;
    const unsub = onSnapshot(
      doc(db, 'platformConfig', 'homepageDisplay'),
      (snap) => {
        if (snap.exists()) {
          setConfig(normalizeHomepageDisplayConfig(snap.data() as Partial<HomepageDisplayConfig>));
        } else {
          setConfig(DEFAULT_HOMEPAGE_DISPLAY_CONFIG);
        }
      },
      () => {
        // Keep current/default styling silently if offline or unreachable
      }
    );
    return () => unsub();
  }, []);

  const value = useMemo<HomepageDisplayContextValue>(
    () => ({
      config,
      aspectRatioCss: getAspectRatioCss(config.cardAspectRatio),
      shadowClass: getCardShadowClass(config.cardShadow),
      bannerAspectClass: getBannerAspectClass(config.bannerHeight),
    }),
    [config]
  );

  return (
    <HomepageDisplayContext.Provider value={value}>
      {children}
    </HomepageDisplayContext.Provider>
  );
}

export function useHomepageDisplay() {
  return useContext(HomepageDisplayContext);
}
