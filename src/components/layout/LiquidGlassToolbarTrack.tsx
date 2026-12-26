'use client';

import {
  useRef,
  useState,
  useEffect,
  useCallback,
  useMemo,
  type ComponentType,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import {
  type ToolbarAppearanceConfig,
  type ToolbarIconStyle,
  type ToolbarStyle,
  getToolbarInlineStyle,
} from '@/lib/toolbarAppearance';

export interface ToolbarNavItem {
  id: string;
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  badgeCount?: number;
  disabled?: boolean;
}

interface LiquidGlassToolbarTrackProps {
  items: ToolbarNavItem[];
  activeIndex: number;
  config: ToolbarAppearanceConfig;
  ariaLabel?: string;
  onSelectIndex?: (index: number, item: ToolbarNavItem, viaDrag: boolean) => void;
  useLinks?: boolean;
  allowSplitSearch?: boolean;
  className?: string;
  hapticsEnabled?: boolean;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function getDockVariantClass(style: ToolbarStyle): string {
  switch (style) {
    case 'crystal':
      return 'liquid-glass-dock--crystal';
    case 'clear-tint':
      return 'liquid-glass-dock--clear';
    case 'azure-frost':
      return 'liquid-glass-dock--azure';
    case 'aurora-glass':
      return 'liquid-glass-dock--aurora';
    case 'classic':
      return 'liquid-glass-dock--classic';
    case 'obsidian':
    default:
      return 'liquid-glass-dock--obsidian';
  }
}

/**
 * Definite liquid glass glyphs: filled crisp silhouettes with negative cutouts
 * when active/focused in 'solid-glass' mode, frosted tinted fills in 'duotone-glass',
 * and crisp strokes in 'outlined' or inactive states.
 */
function ToolbarGlyph({
  id,
  fallbackIcon: FallbackIcon,
  iconStyle,
  active,
  focused,
  className,
}: {
  id: string;
  fallbackIcon: ComponentType<{ className?: string }>;
  iconStyle: ToolbarIconStyle;
  active: boolean;
  focused: boolean;
  className?: string;
}) {
  const emphasized = active || focused;
  const isSolid = iconStyle === 'solid-glass' && emphasized;
  const isDuotone = iconStyle === 'duotone-glass';
  const strokeW = emphasized ? 2.2 : 1.75;

  if (id === 'home') {
    if (isSolid) {
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            fill="currentColor"
            fillRule="evenodd"
            clipRule="evenodd"
            d="M11.35 3.1a1.1 1.1 0 0 1 1.3 0l7.5 5.65A2 2 0 0 1 21 10.35V19a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 19v-8.65a2 2 0 0 1 .85-1.6l7.5-5.65ZM9.75 21.25v-5.5a2.25 2.25 0 0 1 4.5 0v5.5h-4.5Z"
          />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        {isDuotone && (
          <path
            d="M3.75 10.2 12 3.75l8.25 6.45V19a2 2 0 0 1-2 2H5.75a2 2 0 0 1-2-2v-8.8Z"
            fill="currentColor"
            fillOpacity={emphasized ? 0.34 : 0.16}
          />
        )}
        <path
          d="M3.75 10.35a1.5 1.5 0 0 1 .58-1.18l7.06-5.44a1 1 0 0 1 1.22 0l7.06 5.44a1.5 1.5 0 0 1 .58 1.18V19a2 2 0 0 1-2 2H5.75a2 2 0 0 1-2-2v-8.65Z"
          stroke="currentColor"
          strokeWidth={strokeW}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M9.75 21v-5.25a2.25 2.25 0 0 1 4.5 0V21"
          stroke="currentColor"
          strokeWidth={strokeW}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (id === 'library') {
    if (isSolid) {
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            d="M7.5 3.75h9a.9.9 0 0 1 0 1.8h-9a.9.9 0 0 1 0-1.8Zm-2 3.1h13a.9.9 0 0 1 0 1.8h-13a.9.9 0 0 1 0-1.8Z"
            fill="currentColor"
          />
          <path
            fill="currentColor"
            fillRule="evenodd"
            clipRule="evenodd"
            d="M4 11.75A2.25 2.25 0 0 1 6.25 9.5h11.5A2.25 2.25 0 0 1 20 11.75v7.5A2.25 2.25 0 0 1 17.75 21.5H6.25A2.25 2.25 0 0 1 4 19.25v-7.5Zm4.5 2a.85.85 0 0 0 0 1.7h7a.85.85 0 0 0 0-1.7h-7Zm0 3.25a.85.85 0 0 0 0 1.7h4.5a.85.85 0 0 0 0-1.7h-4.5Z"
          />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        {isDuotone && (
          <rect
            x="4.25"
            y="9.75"
            width="15.5"
            height="11.25"
            rx="2.25"
            fill="currentColor"
            fillOpacity={emphasized ? 0.34 : 0.16}
          />
        )}
        <path
          d="M7.5 4h9M5.5 6.85h13"
          stroke="currentColor"
          strokeWidth={strokeW}
          strokeLinecap="round"
        />
        <rect
          x="4.25"
          y="9.75"
          width="15.5"
          height="11.25"
          rx="2.25"
          stroke="currentColor"
          strokeWidth={strokeW}
        />
        <path
          d="M8.5 14h7M8.5 17.1h4.25"
          stroke="currentColor"
          strokeWidth={strokeW}
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (id === 'search') {
    const lensFillOpacity = isSolid ? 0.28 : isDuotone ? (emphasized ? 0.32 : 0.15) : 0;
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <circle
          cx="10.75"
          cy="10.75"
          r="6.75"
          fill={lensFillOpacity > 0 ? 'currentColor' : 'none'}
          fillOpacity={lensFillOpacity}
          stroke="currentColor"
          strokeWidth={isSolid ? 2.45 : strokeW}
        />
        <path
          d="M15.75 15.75 20.25 20.25"
          stroke="currentColor"
          strokeWidth={isSolid ? 2.6 : strokeW}
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (id === 'letters') {
    if (isSolid) {
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            fill="currentColor"
            fillRule="evenodd"
            clipRule="evenodd"
            d="M4.5 5A2.5 2.5 0 0 0 2 7.5v9A2.5 2.5 0 0 0 4.5 19h15a2.5 2.5 0 0 0 2.5-2.5v-9A2.5 2.5 0 0 0 19.5 5h-15Zm.88 2.4a.85.85 0 0 0-.96 1.4l6.53 4.5a1.85 1.85 0 0 0 2.1 0l6.53-4.5a.85.85 0 1 0-.96-1.4L12 11.96 5.38 7.4Z"
          />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        {isDuotone && (
          <rect
            x="2.75"
            y="5.25"
            width="18.5"
            height="13.5"
            rx="2.5"
            fill="currentColor"
            fillOpacity={emphasized ? 0.34 : 0.16}
          />
        )}
        <rect
          x="2.75"
          y="5.25"
          width="18.5"
          height="13.5"
          rx="2.5"
          stroke="currentColor"
          strokeWidth={strokeW}
        />
        <path
          d="m4.5 7.75 6.45 4.45a1.85 1.85 0 0 0 2.1 0l6.45-4.45"
          stroke="currentColor"
          strokeWidth={strokeW}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (id === 'alerts') {
    if (isSolid) {
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 2.75a1 1 0 0 1 1 1v.36a6.25 6.25 0 0 1 5.25 6.17v3.67l1.36 2.15a1.25 1.25 0 0 1-1.06 1.9H5.45a1.25 1.25 0 0 1-1.06-1.9l1.36-2.15v-3.67A6.25 6.25 0 0 1 11 4.11v-.36a1 1 0 0 1 1-1Zm-2.55 16.5h5.1a2.6 2.6 0 0 1-5.1 0Z"
          />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        {isDuotone && (
          <path
            d="M6 10.25a6 6 0 1 1 12 0v3.85l1.3 2.05a1 1 0 0 1-.84 1.55H5.54a1 1 0 0 1-.84-1.55L6 14.1v-3.85Z"
            fill="currentColor"
            fillOpacity={emphasized ? 0.34 : 0.16}
          />
        )}
        <path
          d="M6 10.25a6 6 0 1 1 12 0v3.85l1.3 2.05a1 1 0 0 1-.84 1.55H5.54a1 1 0 0 1-.84-1.55L6 14.1v-3.85Z"
          stroke="currentColor"
          strokeWidth={strokeW}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M9.75 18a2.25 2.25 0 0 0 4.5 0"
          stroke="currentColor"
          strokeWidth={strokeW}
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <FallbackIcon
      className={cn(
        className,
        isSolid && '[&_path]:fill-current/20 [&_rect]:fill-current/20 [&_circle]:fill-current/20',
        isDuotone && '[&_path]:fill-current/15 [&_rect]:fill-current/15'
      )}
    />
  );
}

export default function LiquidGlassToolbarTrack({
  items,
  activeIndex,
  config,
  ariaLabel = 'Primary mobile navigation',
  onSelectIndex,
  useLinks = false,
  allowSplitSearch = false,
  className,
  hapticsEnabled = true,
}: LiquidGlassToolbarTrackProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  const causticRef = useRef<HTMLDivElement>(null);
  const auroraRef = useRef<HTMLDivElement>(null);

  const shouldSplitSearch = useMemo(
    () =>
      allowSplitSearch &&
      config.toolbarLayout === 'split-search' &&
      items.length >= 3 &&
      items.some((i) => i.id === 'search'),
    [allowSplitSearch, config.toolbarLayout, items]
  );

  const searchItem = useMemo(
    () => (shouldSplitSearch ? items.find((i) => i.id === 'search') || null : null),
    [shouldSplitSearch, items]
  );
  const searchOriginalIndex = useMemo(
    () => (searchItem ? items.findIndex((i) => i.id === searchItem.id) : -1),
    [items, searchItem]
  );
  const mainItems = useMemo(
    () => (shouldSplitSearch ? items.filter((i) => i.id !== 'search') : items),
    [shouldSplitSearch, items]
  );

  const activeItemObj = activeIndex >= 0 && activeIndex < items.length ? items[activeIndex] : null;
  const mainActiveIndex = useMemo(() => {
    if (!activeItemObj) return -1;
    if (shouldSplitSearch && activeItemObj.id === 'search') return -1;
    return mainItems.findIndex((i) => i.id === activeItemObj.id);
  }, [activeItemObj, shouldSplitSearch, mainItems]);

  const isSearchActive = shouldSplitSearch && activeIndex >= 0 && activeIndex === searchOriginalIndex;

  const safeActive =
    mainActiveIndex >= 0 && mainActiveIndex < mainItems.length ? mainActiveIndex : 0;
  const [visualSlot, setVisualSlot] = useState<number>(mainActiveIndex >= 0 ? safeActive : -1);
  const [isDraggingUI, setIsDraggingUI] = useState(false);

  const physicsRef = useRef({
    pos: safeActive,
    vel: 0,
    target: safeActive,
    pressed: false,
    dragging: false,
    pointerId: null as number | null,
    startX: 0,
    lastSlot: safeActive,
    rafId: null as number | null,
    lastTime: 0,
    reducedMotion: false,
    suppressNextClick: false,
  });

  const itemCount = Math.max(1, mainItems.length);
  const isClassic = config.toolbarStyle === 'classic';
  const isCompact = config.toolbarLayout === 'compact-pill';
  const showLabels = config.toolbarShowLabels;
  const hasCustomSurface = Boolean(config.toolbarSurfaceColor);
  const hasCustomTint = Boolean(config.toolbarTintColor);
  const inlineVars = getToolbarInlineStyle(config);

  const applyFrameTransforms = useCallback(
    (pos: number, vel: number, pressed: boolean, dragging: boolean) => {
      const clampedForStretch = Math.min(Math.abs(vel), 18);
      const stretchX = isClassic ? 1 : 1 + clampedForStretch * 0.015 + (dragging ? 0.04 : 0);
      const squashY = isClassic
        ? 1
        : pressed && !dragging
          ? 0.92
          : Math.max(0.91, 1 - clampedForStretch * 0.008 + (dragging ? 0.025 : 0));

      if (lensRef.current) {
        const scaleX = pressed && !dragging ? 0.94 : stretchX;
        const scaleY = pressed && !dragging ? 0.91 : squashY;
        lensRef.current.style.transform = `translate3d(${pos * 100}%, 0, 0) scale3d(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)}, 1)`;
      }

      if (auroraRef.current) {
        const auroraScale = 1 + clampedForStretch * 0.025;
        auroraRef.current.style.transform = `translate3d(${pos * 100}%, 0, 0) scaleX(${auroraScale.toFixed(4)})`;
      }

      if (causticRef.current && !isClassic) {
        const drift = clamp(-vel * 2.2, -18, 18);
        const tilt = clamp(vel * 0.7, -8, 8);
        causticRef.current.style.transform = `translate3d(${drift.toFixed(2)}px, 0, 0) skewX(${tilt.toFixed(2)}deg)`;
      }
    },
    [isClassic]
  );

  const stopLoop = useCallback(() => {
    if (physicsRef.current.rafId !== null) {
      cancelAnimationFrame(physicsRef.current.rafId);
      physicsRef.current.rafId = null;
    }
  }, []);

  const startLoop = useCallback(() => {
    if (physicsRef.current.rafId !== null) return;
    physicsRef.current.lastTime = performance.now();

    const step = (now: number) => {
      const p = physicsRef.current;
      const rawDt = (now - p.lastTime) / 1000;
      p.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.032);

      if (p.reducedMotion) {
        p.pos = p.target;
        p.vel = 0;
        applyFrameTransforms(p.pos, 0, p.pressed, p.dragging);
        p.rafId = null;
        return;
      }

      const stiffness = p.dragging ? 440 : isClassic ? 340 : 280;
      const damping = p.dragging ? 34 : isClassic ? 30 : 22.5;

      const displacement = p.target - p.pos;
      const springForce = displacement * stiffness;
      const dampingForce = -p.vel * damping;
      p.vel += (springForce + dampingForce) * dt;
      p.pos += p.vel * dt;

      applyFrameTransforms(p.pos, p.vel, p.pressed, p.dragging);

      const settled = Math.abs(displacement) < 0.0012 && Math.abs(p.vel) < 0.008;
      if (settled && !p.dragging) {
        p.pos = p.target;
        p.vel = 0;
        applyFrameTransforms(p.pos, 0, p.pressed, false);
        p.rafId = null;
        return;
      }

      p.rafId = requestAnimationFrame(step);
    };

    physicsRef.current.rafId = requestAnimationFrame(step);
  }, [applyFrameTransforms, isClassic]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      physicsRef.current.reducedMotion = mq.matches;
    };
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  useEffect(() => {
    const p = physicsRef.current;
    if (!p.dragging) {
      p.target = safeActive;
      p.lastSlot = safeActive;
      setVisualSlot(mainActiveIndex >= 0 ? safeActive : -1);
      startLoop();
    }
  }, [safeActive, mainActiveIndex, startLoop]);

  useEffect(() => {
    applyFrameTransforms(physicsRef.current.pos, 0, false, false);
    return () => stopLoop();
  }, [applyFrameTransforms, stopLoop, itemCount]);

  const computeNormalizedPos = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return { raw: safeActive, clampedSlot: safeActive };
    const unitWidth = rect.width / itemCount;
    const centerRelative = (clientX - rect.left) / unitWidth - 0.5;
    let raw = centerRelative;
    if (raw < 0) raw = raw * 0.24;
    if (raw > itemCount - 1) raw = itemCount - 1 + (raw - (itemCount - 1)) * 0.24;
    raw = clamp(raw, -0.18, itemCount - 0.82);
    const clampedSlot = clamp(Math.round(centerRelative), 0, itemCount - 1);
    return { raw, clampedSlot };
  };

  const triggerTickHaptic = () => {
    if (!hapticsEnabled || typeof navigator === 'undefined') return;
    try {
      navigator.vibrate?.(5);
    } catch {
      // ignore unsupported devices
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const { raw, clampedSlot } = computeNormalizedPos(e.clientX);
    const p = physicsRef.current;
    p.pointerId = e.pointerId;
    p.startX = e.clientX;
    p.pressed = true;
    p.dragging = false;
    p.suppressNextClick = false;
    p.lastSlot = clampedSlot;
    p.target = mainItems[clampedSlot]?.disabled ? safeActive : raw;
    startLoop();
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const p = physicsRef.current;
    const { raw, clampedSlot } = computeNormalizedPos(e.clientX);

    if (p.pressed && p.pointerId === e.pointerId) {
      if (!p.dragging && Math.abs(e.clientX - p.startX) > 6) {
        p.dragging = true;
        setIsDraggingUI(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore pointer capture issues
        }
      }

      if (p.dragging) {
        p.target = raw;
        if (clampedSlot !== p.lastSlot) {
          p.lastSlot = clampedSlot;
          if (!mainItems[clampedSlot]?.disabled) {
            setVisualSlot(clampedSlot);
            triggerTickHaptic();
          }
        }
        startLoop();
        return;
      }
    }

    if (e.pointerType === 'mouse' && !p.dragging) {
      const targetItem = mainItems[clampedSlot];
      if (!targetItem?.disabled) {
        p.target = clampedSlot;
        if (clampedSlot !== visualSlot) {
          setVisualSlot(clampedSlot);
        }
        startLoop();
      }
    }
  };

  const finishPointerInteraction = (e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const p = physicsRef.current;
    if (p.pointerId !== e.pointerId && !p.dragging) {
      p.pressed = false;
      startLoop();
      return;
    }

    const wasDragging = p.dragging;
    const destSlot = clamp(Math.round(p.target), 0, itemCount - 1);

    p.pressed = false;
    p.dragging = false;
    p.pointerId = null;
    setIsDraggingUI(false);

    if (wasDragging) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore release failures
      }
      p.suppressNextClick = true;
      window.setTimeout(() => {
        physicsRef.current.suppressNextClick = false;
      }, 120);

      const destItem = mainItems[destSlot];
      const originalIdx = destItem ? items.findIndex((i) => i.id === destItem.id) : -1;
      if (!cancelled && destItem && !destItem.disabled && originalIdx >= 0) {
        p.target = destSlot;
        setVisualSlot(destSlot);
        if (originalIdx !== activeIndex || !useLinks) {
          onSelectIndex?.(originalIdx, destItem, true);
        }
      } else {
        p.target = safeActive;
        setVisualSlot(mainActiveIndex >= 0 ? safeActive : -1);
      }
      startLoop();
      return;
    }

    p.target = mainItems[destSlot]?.disabled ? safeActive : destSlot;
    startLoop();
  };

  const handlePointerLeave = (e: ReactPointerEvent<HTMLElement>) => {
    if (physicsRef.current.dragging) return;
    if (e.pointerType === 'mouse') {
      physicsRef.current.pressed = false;
      physicsRef.current.target = safeActive;
      setVisualSlot(mainActiveIndex >= 0 ? safeActive : -1);
      startLoop();
    }
  };

  const handleItemClick = (
    e: ReactMouseEvent<HTMLElement>,
    mainIdx: number,
    item: ToolbarNavItem
  ) => {
    if (physicsRef.current.suppressNextClick || item.disabled) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const originalIdx = items.findIndex((i) => i.id === item.id);
    if (mainIdx >= 0) {
      physicsRef.current.target = mainIdx;
      setVisualSlot(mainIdx);
      startLoop();
    }
    onSelectIndex?.(originalIdx >= 0 ? originalIdx : 0, item, false);
  };

  const dockVariantClass = getDockVariantClass(config.toolbarStyle);
  const dockHeightClass = isClassic
    ? showLabels
      ? 'h-[62px] rounded-2xl p-1'
      : 'h-[54px] rounded-2xl p-1'
    : showLabels
      ? isCompact
        ? 'h-[58px] rounded-full p-1'
        : 'h-[66px] rounded-full p-1.5'
      : isCompact
        ? 'h-[50px] rounded-full p-1'
        : 'h-[56px] rounded-full p-1.5';

  const orbSizeClass = showLabels ? 'h-[66px] w-[66px]' : 'h-[56px] w-[56px]';

  const mainNavElement = (
    <nav
      aria-label={ariaLabel}
      data-toolbar-style={config.toolbarStyle}
      data-toolbar-icons={config.toolbarIconStyle}
      data-toolbar-intensity={config.toolbarGlassIntensity}
      data-has-custom-surface={hasCustomSurface ? 'true' : 'false'}
      data-has-custom-tint={hasCustomTint ? 'true' : 'false'}
      data-dragging={isDraggingUI ? 'true' : 'false'}
      style={inlineVars}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointerInteraction(e, false)}
      onPointerCancel={(e) => finishPointerInteraction(e, true)}
      onPointerLeave={handlePointerLeave}
      onDragStart={(e) => e.preventDefault()}
      className={cn(
        'liquid-glass-dock relative w-full select-none pointer-events-auto touch-none',
        shouldSplitSearch && 'flex-1 min-w-0',
        dockHeightClass,
        dockVariantClass,
        className
      )}
    >
      {/* Inner optical specular rim & gliding ambient aurora */}
      {!isClassic && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
        >
          <div className="liquid-glass-top-edge absolute inset-x-7 top-0 h-px" />
          <div className="liquid-glass-bottom-edge absolute inset-x-10 bottom-0 h-px" />
          <div
            ref={auroraRef}
            className="liquid-glass-aurora-wrap will-change-transform absolute -top-5 bottom-0 left-0 flex items-center justify-center transition-opacity duration-200"
            style={{
              width: `${100 / itemCount}%`,
              opacity: mainActiveIndex >= 0 || isDraggingUI || visualSlot >= 0 ? 1 : 0,
            }}
          >
            <div className="liquid-glass-aurora h-14 w-16 rounded-full blur-xl" />
          </div>
        </div>
      )}

      {/* Interactive Slot Track */}
      <div ref={trackRef} className="relative h-full w-full flex items-center">
        {/* Physics-driven sliding droplet / classic active highlight */}
        <div
          ref={lensRef}
          aria-hidden="true"
          className={cn(
            'liquid-glass-lens will-change-transform pointer-events-none absolute inset-y-0 left-0 overflow-hidden',
            isClassic ? 'rounded-xl' : 'rounded-full'
          )}
          style={{
            width: `${100 / itemCount}%`,
            transform: `translate3d(${safeActive * 100}%, 0, 0)`,
            opacity:
              mainActiveIndex >= 0 || isDraggingUI || (visualSlot >= 0 && visualSlot !== safeActive)
                ? 1
                : 0,
          }}
        >
          {!isClassic && (
            <>
              <div
                ref={causticRef}
                className="liquid-glass-caustic will-change-transform pointer-events-none absolute -inset-y-2 inset-x-[-20%]"
              />
              <div className="liquid-glass-lens-rim-top absolute inset-x-3 top-[1px] h-[1.5px] rounded-full" />
              <div className="liquid-glass-lens-glow-bottom absolute inset-x-4 bottom-[3px] h-[2.5px] rounded-full blur-[2.5px]" />
            </>
          )}
        </div>

        {mainItems.map((item, idx) => {
          const isActive = idx === mainActiveIndex;
          const isUnderLens = idx === visualSlot;
          const count = item.badgeCount ?? 0;

          const itemContent = (
            <div
              className={cn(
                'liquid-glass-item relative z-10 flex flex-col items-center justify-center w-full h-full min-h-[44px] text-center select-none transform-gpu transition-transform duration-200 ease-out',
                showLabels ? 'gap-0.5' : 'gap-0',
                isClassic ? 'rounded-xl' : 'rounded-full',
                isActive && 'is-active',
                isUnderLens && 'is-focused',
                item.disabled && 'opacity-35 cursor-not-allowed'
              )}
            >
              <div className="relative flex items-center justify-center">
                {!isClassic && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'liquid-glass-icon-bloom absolute inset-0 -m-2.5 rounded-full blur-md transition-all duration-200',
                      isUnderLens
                        ? 'opacity-100 scale-110'
                        : isActive
                          ? 'opacity-70 scale-95'
                          : 'opacity-0 scale-75'
                    )}
                  />
                )}
                <ToolbarGlyph
                  id={item.id}
                  fallbackIcon={item.icon}
                  iconStyle={config.toolbarIconStyle}
                  active={isActive}
                  focused={isUnderLens}
                  className={cn(
                    'liquid-glass-icon relative transition-transform duration-200 ease-out',
                    showLabels ? 'h-[21px] w-[21px]' : 'h-[23px] w-[23px]',
                    isUnderLens
                      ? 'scale-[1.1] -translate-y-[0.5px]'
                      : isActive
                        ? 'scale-[1.06]'
                        : 'scale-100'
                  )}
                />
                {count > 0 && !item.disabled && (
                  <span className="liquid-glass-badge absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 text-[9px] font-bold rounded-full flex items-center justify-center tabular-nums">
                    {count > 99 ? '99+' : count}
                  </span>
                )}
              </div>

              {showLabels && (
                <span
                  className={cn(
                    'liquid-glass-label text-[10px] leading-none font-semibold tracking-tight whitespace-nowrap transition-all duration-200',
                    isUnderLens
                      ? 'opacity-100 translate-y-0'
                      : isActive
                        ? 'opacity-95 translate-y-0'
                        : 'opacity-75 translate-y-[0.5px]'
                  )}
                >
                  {item.label}
                </span>
              )}
            </div>
          );

          if (useLinks && !item.disabled) {
            return (
              <Link
                key={item.id}
                href={item.href}
                prefetch={true}
                draggable={false}
                onClick={(e) => handleItemClick(e, idx, item)}
                className={cn(
                  'flex-1 h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  isClassic ? 'rounded-xl' : 'rounded-full'
                )}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
              >
                {itemContent}
              </Link>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              disabled={item.disabled}
              onClick={(e) => handleItemClick(e, idx, item)}
              title={item.disabled ? 'Unavailable offline' : item.label}
              className={cn(
                'flex-1 h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary bg-transparent border-0 p-0 cursor-pointer disabled:cursor-not-allowed',
                isClassic ? 'rounded-xl' : 'rounded-full'
              )}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
            >
              {itemContent}
            </button>
          );
        })}
      </div>
    </nav>
  );

  if (!shouldSplitSearch || !searchItem) {
    return mainNavElement;
  }

  const orbInner = (
    <div
      className={cn(
        'liquid-glass-item relative z-10 flex flex-col items-center justify-center w-full h-full rounded-full select-none transition-transform duration-200 active:scale-95',
        isSearchActive && 'is-active is-focused'
      )}
    >
      {isSearchActive && !isClassic && (
        <span
          aria-hidden="true"
          className="liquid-glass-lens pointer-events-none absolute inset-0 rounded-full"
        />
      )}
      <div className="relative z-10 flex flex-col items-center justify-center gap-0.5">
        <ToolbarGlyph
          id={searchItem.id}
          fallbackIcon={searchItem.icon}
          iconStyle={config.toolbarIconStyle}
          active={isSearchActive}
          focused={isSearchActive}
          className={cn(
            'liquid-glass-icon transition-transform duration-200',
            showLabels ? 'h-[20px] w-[20px]' : 'h-[22px] w-[22px]',
            isSearchActive ? 'scale-110' : 'scale-100'
          )}
        />
        {showLabels && (
          <span
            className={cn(
              'liquid-glass-label text-[9.5px] leading-none font-semibold tracking-tight whitespace-nowrap',
              isSearchActive ? 'opacity-100' : 'opacity-75'
            )}
          >
            {searchItem.label}
          </span>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex items-center gap-2.5 w-full pointer-events-none">
      {mainNavElement}
      <div
        data-toolbar-style={config.toolbarStyle}
        data-toolbar-icons={config.toolbarIconStyle}
        data-toolbar-intensity={config.toolbarGlassIntensity}
        data-has-custom-surface={hasCustomSurface ? 'true' : 'false'}
        data-has-custom-tint={hasCustomTint ? 'true' : 'false'}
        style={inlineVars}
        className={cn(
          'liquid-glass-dock liquid-glass-orb relative shrink-0 pointer-events-auto p-1',
          isClassic ? 'rounded-2xl h-[62px] w-[62px]' : cn('rounded-full', orbSizeClass),
          dockVariantClass
        )}
      >
        {!isClassic && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
            <div className="liquid-glass-top-edge absolute inset-x-3 top-0 h-px" />
            <div className="liquid-glass-bottom-edge absolute inset-x-4 bottom-0 h-px" />
          </div>
        )}
        {useLinks && !searchItem.disabled ? (
          <Link
            href={searchItem.href}
            prefetch={true}
            onClick={(e) => handleItemClick(e, -1, searchItem)}
            aria-label={searchItem.label}
            aria-current={isSearchActive ? 'page' : undefined}
            className="block w-full h-full rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {orbInner}
          </Link>
        ) : (
          <button
            type="button"
            disabled={searchItem.disabled}
            onClick={(e) => handleItemClick(e, -1, searchItem)}
            aria-label={searchItem.label}
            aria-current={isSearchActive ? 'page' : undefined}
            className="block w-full h-full rounded-full bg-transparent border-0 p-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {orbInner}
          </button>
        )}
      </div>
    </div>
  );
}
