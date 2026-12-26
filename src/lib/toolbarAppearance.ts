import type { CSSProperties } from 'react';

export type ToolbarStyle =
  | 'obsidian'
  | 'crystal'
  | 'clear-tint'
  | 'azure-frost'
  | 'aurora-glass'
  | 'classic';

export type ToolbarIconStyle = 'solid-glass' | 'outlined' | 'duotone-glass';
export type ToolbarLayout = 'capsule' | 'split-search' | 'compact-pill';
export type ToolbarGlassIntensity = 'subtle' | 'balanced' | 'vivid';

export interface ToolbarAppearanceConfig {
  toolbarStyle: ToolbarStyle;
  toolbarTintColor: string;
  toolbarSurfaceColor: string;
  toolbarIconStyle: ToolbarIconStyle;
  toolbarLayout: ToolbarLayout;
  toolbarShowLabels: boolean;
  toolbarGlassIntensity: ToolbarGlassIntensity;
}

export const TOOLBAR_STORAGE_KEY = 'dvhideout_toolbar_appearance';
export const TOOLBAR_EVENT_NAME = 'dvhideout:toolbar-appearance';

export const DEFAULT_TOOLBAR_APPEARANCE: ToolbarAppearanceConfig = {
  toolbarStyle: 'obsidian',
  toolbarTintColor: '',
  toolbarSurfaceColor: '',
  toolbarIconStyle: 'solid-glass',
  toolbarLayout: 'capsule',
  toolbarShowLabels: true,
  toolbarGlassIntensity: 'vivid',
};

const VALID_STYLES: ToolbarStyle[] = [
  'obsidian',
  'crystal',
  'clear-tint',
  'azure-frost',
  'aurora-glass',
  'classic',
];

const VALID_ICON_STYLES: ToolbarIconStyle[] = ['solid-glass', 'outlined', 'duotone-glass'];
const VALID_LAYOUTS: ToolbarLayout[] = ['capsule', 'split-search', 'compact-pill'];
const VALID_INTENSITIES: ToolbarGlassIntensity[] = ['subtle', 'balanced', 'vivid'];

export interface ColorSwatchOption {
  id: string;
  label: string;
  value: string;
}

export const TOOLBAR_TINT_SWATCHES: ColorSwatchOption[] = [
  { id: 'theme', label: 'Accent', value: '' },
  { id: 'azure', label: 'Azure', value: '#3b82f6' },
  { id: 'sky', label: 'Ice Sky', value: '#38bdf8' },
  { id: 'indigo', label: 'Indigo', value: '#6366f1' },
  { id: 'violet', label: 'Violet', value: '#8b5cf6' },
  { id: 'rose', label: 'Rose', value: '#f43f5e' },
  { id: 'coral', label: 'Coral', value: '#fb7185' },
  { id: 'emerald', label: 'Emerald', value: '#10b981' },
  { id: 'amber', label: 'Amber', value: '#f59e0b' },
  { id: 'pearl', label: 'Pearl', value: '#f8fafc' },
];

export const TOOLBAR_SURFACE_SWATCHES: ColorSwatchOption[] = [
  { id: 'default', label: 'Default', value: '' },
  { id: 'obsidian', label: 'Jet', value: '#090b10' },
  { id: 'midnight', label: 'Midnight', value: '#0f172a' },
  { id: 'plum', label: 'Plum', value: '#1e1028' },
  { id: 'forest', label: 'Pine', value: '#0d1f1b' },
  { id: 'wine', label: 'Wine', value: '#261018' },
  { id: 'frost', label: 'Frost', value: '#f8fafc' },
  { id: 'mist', label: 'Mist', value: '#e2e8f0' },
  { id: 'blush', label: 'Blush', value: '#fce7f3' },
  { id: 'butter', label: 'Cream', value: '#fef3c7' },
];

export function isValidHexColor(value?: string | null): value is string {
  if (!value) return false;
  return /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function normalizeHexColor(value?: string | null): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return '';
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return null;
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  };
}

export function getRelativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

export function isLightColor(hex: string): boolean {
  return getRelativeLuminance(hex) > 0.45;
}

export function isLightToolbarStyle(style: ToolbarStyle): boolean {
  return style === 'crystal' || style === 'azure-frost';
}

export function isToolbarConfigEqual(a: ToolbarAppearanceConfig, b: ToolbarAppearanceConfig): boolean {
  return (
    a.toolbarStyle === b.toolbarStyle &&
    a.toolbarTintColor === b.toolbarTintColor &&
    a.toolbarSurfaceColor === b.toolbarSurfaceColor &&
    a.toolbarIconStyle === b.toolbarIconStyle &&
    a.toolbarLayout === b.toolbarLayout &&
    a.toolbarShowLabels === b.toolbarShowLabels &&
    a.toolbarGlassIntensity === b.toolbarGlassIntensity
  );
}

export function sanitizeToolbarPatch(
  raw: Partial<ToolbarAppearanceConfig>,
  fallback: ToolbarAppearanceConfig = DEFAULT_TOOLBAR_APPEARANCE
): ToolbarAppearanceConfig {
  const toolbarStyle: ToolbarStyle =
    raw.toolbarStyle && VALID_STYLES.includes(raw.toolbarStyle)
      ? raw.toolbarStyle
      : fallback.toolbarStyle;

  const toolbarIconStyle: ToolbarIconStyle =
    raw.toolbarIconStyle && VALID_ICON_STYLES.includes(raw.toolbarIconStyle)
      ? raw.toolbarIconStyle
      : fallback.toolbarIconStyle;

  const toolbarLayout: ToolbarLayout =
    raw.toolbarLayout && VALID_LAYOUTS.includes(raw.toolbarLayout)
      ? raw.toolbarLayout
      : fallback.toolbarLayout;

  const toolbarGlassIntensity: ToolbarGlassIntensity =
    raw.toolbarGlassIntensity && VALID_INTENSITIES.includes(raw.toolbarGlassIntensity)
      ? raw.toolbarGlassIntensity
      : fallback.toolbarGlassIntensity;

  const toolbarShowLabels =
    typeof raw.toolbarShowLabels === 'boolean'
      ? raw.toolbarShowLabels
      : fallback.toolbarShowLabels;

  return {
    toolbarStyle,
    toolbarTintColor:
      raw.toolbarTintColor !== undefined
        ? normalizeHexColor(raw.toolbarTintColor)
        : fallback.toolbarTintColor,
    toolbarSurfaceColor:
      raw.toolbarSurfaceColor !== undefined
        ? normalizeHexColor(raw.toolbarSurfaceColor)
        : fallback.toolbarSurfaceColor,
    toolbarIconStyle,
    toolbarLayout,
    toolbarShowLabels,
    toolbarGlassIntensity,
  };
}

export function loadToolbarAppearance(): ToolbarAppearanceConfig {
  if (typeof window === 'undefined') return DEFAULT_TOOLBAR_APPEARANCE;
  try {
    const raw = window.localStorage.getItem(TOOLBAR_STORAGE_KEY);
    if (!raw) return DEFAULT_TOOLBAR_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<ToolbarAppearanceConfig>;
    return sanitizeToolbarPatch(parsed, DEFAULT_TOOLBAR_APPEARANCE);
  } catch {
    return DEFAULT_TOOLBAR_APPEARANCE;
  }
}

export function applyToolbarDomAttributes(config: ToolbarAppearanceConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-toolbar-style', config.toolbarStyle);
  root.setAttribute('data-toolbar-icons', config.toolbarIconStyle);
  root.setAttribute('data-toolbar-layout', config.toolbarLayout);
}

export function saveToolbarAppearance(
  next: Partial<ToolbarAppearanceConfig>,
  broadcast = true
): ToolbarAppearanceConfig {
  const current = loadToolbarAppearance();
  const merged = sanitizeToolbarPatch(next, current);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TOOLBAR_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // ignore storage errors
    }
    applyToolbarDomAttributes(merged);
    if (broadcast) {
      window.dispatchEvent(new CustomEvent(TOOLBAR_EVENT_NAME, { detail: merged }));
    }
  }

  return merged;
}

export function getToolbarInlineStyle(config: ToolbarAppearanceConfig): CSSProperties {
  const style: CSSProperties = {};
  const cssVars = style as Record<string, string>;

  const blurMap: Record<ToolbarGlassIntensity, string> = {
    subtle: '16px',
    balanced: '28px',
    vivid: '40px',
  };
  const satMap: Record<ToolbarGlassIntensity, string> = {
    subtle: '140%',
    balanced: '185%',
    vivid: '220%',
  };
  const rimMap: Record<ToolbarGlassIntensity, string> = {
    subtle: '0.65',
    balanced: '0.9',
    vivid: '1',
  };

  cssVars['--tb-blur'] = blurMap[config.toolbarGlassIntensity];
  cssVars['--tb-sat'] = satMap[config.toolbarGlassIntensity];
  cssVars['--tb-rim-strength'] = rimMap[config.toolbarGlassIntensity];

  const tintRgb = config.toolbarTintColor ? hexToRgb(config.toolbarTintColor) : null;
  if (tintRgb) {
    cssVars['--tb-tint'] = config.toolbarTintColor;
    cssVars['--tb-tint-rgb'] = `${tintRgb.r} ${tintRgb.g} ${tintRgb.b}`;
    cssVars['--tb-badge-fg'] = isLightColor(config.toolbarTintColor) ? '#0f172a' : '#ffffff';
  }

  const surfaceRgb = config.toolbarSurfaceColor ? hexToRgb(config.toolbarSurfaceColor) : null;
  if (surfaceRgb) {
    const light = isLightColor(config.toolbarSurfaceColor);
    cssVars['--tb-surface-rgb'] = `${surfaceRgb.r} ${surfaceRgb.g} ${surfaceRgb.b}`;
    cssVars['--tb-ink'] = light ? '#0f172a' : '#f8fafc';
    cssVars['--tb-ink-muted'] = light ? 'rgba(15, 23, 42, 0.58)' : 'rgba(248, 250, 252, 0.66)';
    cssVars['--tb-border-custom'] = light ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.24)';
  }

  return style;
}
