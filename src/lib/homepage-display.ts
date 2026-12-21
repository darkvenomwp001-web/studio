import type { HomepageDisplayConfig } from '@/types';

export const DEFAULT_HOMEPAGE_DISPLAY_CONFIG: HomepageDisplayConfig = {
  cardWidthMobile: 128,
  cardWidthDesktop: 160,
  cardAspectRatio: '2/3',
  cardRadius: 10,
  cardGap: 16,
  cardShadow: 'soft',
  cardBorder: true,
  showCardMeta: true,
  bannerRadius: 32,
  bannerHeight: 'standard',
};

export function normalizeHomepageDisplayConfig(
  raw?: Partial<HomepageDisplayConfig> | null
): HomepageDisplayConfig {
  const clamp = (val: unknown, min: number, max: number, fallback: number) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
  };

  const validRatios: HomepageDisplayConfig['cardAspectRatio'][] = ['2/3', '3/4', '4/5', '1/1'];
  const validShadows: HomepageDisplayConfig['cardShadow'][] = ['none', 'soft', 'elevated', 'glow'];
  const validHeights: HomepageDisplayConfig['bannerHeight'][] = ['compact', 'standard', 'tall'];

  return {
    cardWidthMobile: clamp(raw?.cardWidthMobile, 96, 220, DEFAULT_HOMEPAGE_DISPLAY_CONFIG.cardWidthMobile),
    cardWidthDesktop: clamp(raw?.cardWidthDesktop, 120, 280, DEFAULT_HOMEPAGE_DISPLAY_CONFIG.cardWidthDesktop),
    cardAspectRatio:
      raw?.cardAspectRatio && validRatios.includes(raw.cardAspectRatio)
        ? raw.cardAspectRatio
        : DEFAULT_HOMEPAGE_DISPLAY_CONFIG.cardAspectRatio,
    cardRadius: clamp(raw?.cardRadius, 0, 32, DEFAULT_HOMEPAGE_DISPLAY_CONFIG.cardRadius),
    cardGap: clamp(raw?.cardGap, 8, 36, DEFAULT_HOMEPAGE_DISPLAY_CONFIG.cardGap),
    cardShadow:
      raw?.cardShadow && validShadows.includes(raw.cardShadow)
        ? raw.cardShadow
        : DEFAULT_HOMEPAGE_DISPLAY_CONFIG.cardShadow,
    cardBorder:
      typeof raw?.cardBorder === 'boolean'
        ? raw.cardBorder
        : DEFAULT_HOMEPAGE_DISPLAY_CONFIG.cardBorder,
    showCardMeta:
      typeof raw?.showCardMeta === 'boolean'
        ? raw.showCardMeta
        : DEFAULT_HOMEPAGE_DISPLAY_CONFIG.showCardMeta,
    bannerRadius: clamp(raw?.bannerRadius, 0, 48, DEFAULT_HOMEPAGE_DISPLAY_CONFIG.bannerRadius),
    bannerHeight:
      raw?.bannerHeight && validHeights.includes(raw.bannerHeight)
        ? raw.bannerHeight
        : DEFAULT_HOMEPAGE_DISPLAY_CONFIG.bannerHeight,
  };
}

export function getCardShadowClass(shadow: HomepageDisplayConfig['cardShadow']): string {
  switch (shadow) {
    case 'none':
      return 'shadow-none';
    case 'elevated':
      return 'shadow-lg shadow-black/20 dark:shadow-black/50';
    case 'glow':
      return 'shadow-lg shadow-primary/25';
    case 'soft':
    default:
      return 'shadow-sm';
  }
}

export function getAspectRatioCss(ratio: HomepageDisplayConfig['cardAspectRatio']): string {
  switch (ratio) {
    case '3/4':
      return '3 / 4';
    case '4/5':
      return '4 / 5';
    case '1/1':
      return '1 / 1';
    case '2/3':
    default:
      return '2 / 3';
  }
}

export function getBannerAspectClass(height: HomepageDisplayConfig['bannerHeight']): string {
  switch (height) {
    case 'compact':
      return 'aspect-[21/9] md:aspect-[4/1]';
    case 'tall':
      return 'aspect-[4/3] md:aspect-[12/5]';
    case 'standard':
    default:
      return 'aspect-[16/9] md:aspect-[3/1]';
  }
}
