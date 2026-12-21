import type { CSSProperties } from 'react';

export type ToolbarStyle = 'obsidian' | 'crystal' | 'classic';

export interface ToolbarAppearanceConfig {
  toolbarStyle: ToolbarStyle;
  toolbarTintColor: string;
  toolbarSurfaceColor: string;
}

export const TOOLBAR_STORAGE_KEY = 'dvhideout_toolbar_appearance';
export const TOOLBAR_EVENT_NAME = 'dvhideout:toolbar-appearance';

export const DEFAULT_TOOLBAR_APPEARANCE: ToolbarAppearanceConfig = {
  toolbarStyle: 'obsidian',
  toolbarTintColor: '',
  toolbarSurfaceColor: '',
};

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

export function loadToolbarAppearance(): ToolbarAppearanceConfig {
  if (typeof window === 'undefined') return DEFAULT_TOOLBAR_APPEARANCE;
  try {
    const raw = window.localStorage.getItem(TOOLBAR_STORAGE_KEY);
    if (!raw) return DEFAULT_TOOLBAR_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<ToolbarAppearanceConfig>;
    const validStyle: ToolbarStyle =
      parsed.toolbarStyle === 'obsidian' ||
      parsed.toolbarStyle === 'crystal' ||
      parsed.toolbarStyle === 'classic'
        ? parsed.toolbarStyle
        : DEFAULT_TOOLBAR_APPEARANCE.toolbarStyle;
    return {
      toolbarStyle: validStyle,
      toolbarTintColor: normalizeHexColor(parsed.toolbarTintColor),
      toolbarSurfaceColor: normalizeHexColor(parsed.toolbarSurfaceColor),
    };
  } catch {
    return DEFAULT_TOOLBAR_APPEARANCE;
  }
}

export function applyToolbarDomAttributes(config: ToolbarAppearanceConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-toolbar-style', config.toolbarStyle);
}

export function saveToolbarAppearance(
  next: Partial<ToolbarAppearanceConfig>,
  broadcast = true
): ToolbarAppearanceConfig {
  const current = loadToolbarAppearance();
  const validStyle: ToolbarStyle =
    next.toolbarStyle === 'obsidian' ||
    next.toolbarStyle === 'crystal' ||
    next.toolbarStyle === 'classic'
      ? next.toolbarStyle
      : current.toolbarStyle;

  const merged: ToolbarAppearanceConfig = {
    toolbarStyle: validStyle,
    toolbarTintColor:
      next.toolbarTintColor !== undefined
        ? normalizeHexColor(next.toolbarTintColor)
        : current.toolbarTintColor,
    toolbarSurfaceColor:
      next.toolbarSurfaceColor !== undefined
        ? normalizeHexColor(next.toolbarSurfaceColor)
        : current.toolbarSurfaceColor,
  };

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
    cssVars['--tb-ink-muted'] = light ? 'rgba(15, 23, 42, 0.58)' : 'rgba(248, 250, 252, 0.62)';
    cssVars['--tb-border-custom'] = light ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.2)';
  }

  return style;
}
