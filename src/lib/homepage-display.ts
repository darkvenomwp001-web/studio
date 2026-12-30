import type {
  CarouselFocalPoint,
  CarouselOverlayStrength,
  CarouselSlide,
  HomepageDisplayConfig,
} from '@/types';

export const DEFAULT_HOMEPAGE_DISPLAY_CONFIG: HomepageDisplayConfig = {
  cardWidthMobile: 104,
  cardWidthDesktop: 136,
  cardAspectRatio: '2/3',
  cardRadius: 6,
  cardGap: 10,
  cardShadow: 'soft',
  cardBorder: false,
  showCardMeta: true,
  bannerRadius: 24,
  bannerHeight: 'standard',
  carouselAutoplay: true,
  carouselAutoplayMs: 4500,
  showCarouselDots: true,
};

export const WATTPAD_COMPACT_PRESET: HomepageDisplayConfig = {
  cardWidthMobile: 104,
  cardWidthDesktop: 136,
  cardAspectRatio: '5/8',
  cardRadius: 6,
  cardGap: 10,
  cardShadow: 'soft',
  cardBorder: false,
  showCardMeta: true,
  bannerRadius: 24,
  bannerHeight: 'standard',
  carouselAutoplay: true,
  carouselAutoplayMs: 4500,
  showCarouselDots: true,
};

export const SLIGHTLY_LARGER_PRESET: HomepageDisplayConfig = {
  cardWidthMobile: 118,
  cardWidthDesktop: 152,
  cardAspectRatio: '2/3',
  cardRadius: 8,
  cardGap: 12,
  cardShadow: 'soft',
  cardBorder: false,
  showCardMeta: true,
  bannerRadius: 24,
  bannerHeight: 'standard',
  carouselAutoplay: true,
  carouselAutoplayMs: 4500,
  showCarouselDots: true,
};

export function normalizeHomepageDisplayConfig(
  raw?: Partial<HomepageDisplayConfig> | null
): HomepageDisplayConfig {
  const clamp = (val: unknown, min: number, max: number, fallback: number) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
  };

  const validRatios: HomepageDisplayConfig['cardAspectRatio'][] = ['5/8', '2/3', '3/4', '4/5', '1/1'];
  const validShadows: HomepageDisplayConfig['cardShadow'][] = ['none', 'soft', 'elevated', 'glow'];
  const validHeights: HomepageDisplayConfig['bannerHeight'][] = ['compact', 'standard', 'tall'];

  return {
    cardWidthMobile: clamp(raw?.cardWidthMobile, 88, 156, DEFAULT_HOMEPAGE_DISPLAY_CONFIG.cardWidthMobile),
    cardWidthDesktop: clamp(raw?.cardWidthDesktop, 112, 200, DEFAULT_HOMEPAGE_DISPLAY_CONFIG.cardWidthDesktop),
    cardAspectRatio:
      raw?.cardAspectRatio && validRatios.includes(raw.cardAspectRatio)
        ? raw.cardAspectRatio
        : DEFAULT_HOMEPAGE_DISPLAY_CONFIG.cardAspectRatio,
    cardRadius: clamp(raw?.cardRadius, 0, 20, DEFAULT_HOMEPAGE_DISPLAY_CONFIG.cardRadius),
    cardGap: clamp(raw?.cardGap, 6, 24, DEFAULT_HOMEPAGE_DISPLAY_CONFIG.cardGap),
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
    carouselAutoplay:
      typeof raw?.carouselAutoplay === 'boolean'
        ? raw.carouselAutoplay
        : DEFAULT_HOMEPAGE_DISPLAY_CONFIG.carouselAutoplay,
    carouselAutoplayMs: clamp(
      raw?.carouselAutoplayMs,
      2500,
      10000,
      DEFAULT_HOMEPAGE_DISPLAY_CONFIG.carouselAutoplayMs ?? 4500
    ),
    showCarouselDots:
      typeof raw?.showCarouselDots === 'boolean'
        ? raw.showCarouselDots
        : DEFAULT_HOMEPAGE_DISPLAY_CONFIG.showCarouselDots,
  };
}

export function getCardShadowClass(shadow: HomepageDisplayConfig['cardShadow']): string {
  switch (shadow) {
    case 'none':
      return 'shadow-none';
    case 'elevated':
      return 'shadow-md shadow-black/20 dark:shadow-black/50';
    case 'glow':
      return 'shadow-md shadow-primary/25';
    case 'soft':
    default:
      return 'shadow-sm shadow-black/10 dark:shadow-black/40';
  }
}

export function getAspectRatioCss(ratio: HomepageDisplayConfig['cardAspectRatio']): string {
  switch (ratio) {
    case '5/8':
      return '5 / 8';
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
      return 'aspect-[21/9] md:aspect-[4/1] lg:max-h-[340px] xl:max-h-[380px]';
    case 'tall':
      return 'aspect-[4/3] md:aspect-[12/5] lg:max-h-[460px] xl:max-h-[520px]';
    case 'standard':
    default:
      return 'aspect-[16/9] md:aspect-[3/1] lg:max-h-[390px] xl:max-h-[440px]';
  }
}

export function getCarouselObjectPositionClass(focalPoint?: CarouselFocalPoint): string {
  switch (focalPoint) {
    case 'top':
      return 'object-top';
    case 'bottom':
      return 'object-bottom';
    case 'left':
      return 'object-left';
    case 'right':
      return 'object-right';
    case 'center':
    default:
      return 'object-center';
  }
}

export function getCarouselOverlayClass(strength?: CarouselOverlayStrength): string {
  switch (strength) {
    case 'light':
      return 'bg-gradient-to-t from-black/70 via-black/25 to-transparent';
    case 'deep':
      return 'bg-gradient-to-t from-black/90 via-black/55 to-black/15';
    case 'balanced':
    default:
      return 'bg-gradient-to-t from-black/82 via-black/40 to-transparent';
  }
}

export function getCarouselSlideScheduleState(
  slide: Partial<CarouselSlide>,
  nowMs = Date.now()
): 'live' | 'scheduled' | 'expired' | 'hidden' {
  if (slide.isActive === false) return 'hidden';
  if (slide.startAt) {
    const startMs = Date.parse(slide.startAt);
    if (Number.isFinite(startMs) && nowMs < startMs) return 'scheduled';
  }
  if (slide.endAt) {
    const endMs = Date.parse(slide.endAt);
    if (Number.isFinite(endMs) && nowMs > endMs) return 'expired';
  }
  return 'live';
}
