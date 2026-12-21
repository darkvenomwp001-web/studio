'use client';

import {
  useRef,
  useState,
  useEffect,
  useCallback,
  type ComponentType,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import {
  type ToolbarAppearanceConfig,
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
  className?: string;
  hapticsEnabled?: boolean;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export default function LiquidGlassToolbarTrack({
  items,
  activeIndex,
  config,
  ariaLabel = 'Primary mobile navigation',
  onSelectIndex,
  useLinks = false,
  className,
  hapticsEnabled = true,
}: LiquidGlassToolbarTrackProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  const causticRef = useRef<HTMLDivElement>(null);
  const auroraRef = useRef<HTMLDivElement>(null);

  const safeActive = activeIndex >= 0 && activeIndex < items.length ? activeIndex : 0;
  const [visualSlot, setVisualSlot] = useState<number>(safeActive);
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
    localPointerFrac: 0.5,
  });

  const itemCount = Math.max(1, items.length);
  const isClassic = config.toolbarStyle === 'classic';
  const hasCustomSurface = Boolean(config.toolbarSurfaceColor);
  const hasCustomTint = Boolean(config.toolbarTintColor);
  const inlineVars = getToolbarInlineStyle(config);

  const applyFrameTransforms = useCallback(
    (pos: number, vel: number, pressed: boolean, dragging: boolean) => {
      const clampedForStretch = Math.min(Math.abs(vel), 18);
      const stretchX = isClassic ? 1 : 1 + clampedForStretch * 0.014 + (dragging ? 0.035 : 0);
      const squashY = isClassic
        ? 1
        : pressed && !dragging
          ? 0.93
          : Math.max(0.92, 1 - clampedForStretch * 0.008 + (dragging ? 0.025 : 0));

      if (lensRef.current) {
        const scaleX = pressed && !dragging ? 0.95 : stretchX;
        const scaleY = pressed && !dragging ? 0.92 : squashY;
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

      // Snappy yet fluid spring: slightly tighter under direct finger drag, elastic settle on release
      const stiffness = p.dragging ? 440 : isClassic ? 340 : 275;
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
      setVisualSlot(safeActive);
      startLoop();
    }
  }, [safeActive, startLoop]);

  useEffect(() => {
    applyFrameTransforms(physicsRef.current.pos, 0, false, false);
    return () => stopLoop();
  }, [applyFrameTransforms, stopLoop, itemCount]);

  const computeNormalizedPos = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return { raw: safeActive, clampedSlot: safeActive };
    const unitWidth = rect.width / itemCount;
    const centerRelative = (clientX - rect.left) / unitWidth - 0.5;
    // Soft rubber-band resistance past the first and last button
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
    p.target = items[clampedSlot]?.disabled ? safeActive : raw;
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
          if (!items[clampedSlot]?.disabled) {
            setVisualSlot(clampedSlot);
            triggerTickHaptic();
          }
        }
        startLoop();
        return;
      }
    }

    // Smooth hover tracking for desktop pointers (without stealing drag state)
    if (e.pointerType === 'mouse' && !p.dragging) {
      const targetItem = items[clampedSlot];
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
      // Prevent accidental duplicate Link click after a drag-slide gesture
      p.suppressNextClick = true;
      window.setTimeout(() => {
        physicsRef.current.suppressNextClick = false;
      }, 120);

      const destItem = items[destSlot];
      if (!cancelled && destItem && !destItem.disabled) {
        p.target = destSlot;
        setVisualSlot(destSlot);
        if (destSlot !== activeIndex || !useLinks) {
          onSelectIndex?.(destSlot, destItem, true);
        }
      } else {
        p.target = safeActive;
        setVisualSlot(safeActive);
      }
      startLoop();
      return;
    }

    p.target = items[destSlot]?.disabled ? safeActive : destSlot;
    startLoop();
  };

  const handlePointerLeave = (e: ReactPointerEvent<HTMLElement>) => {
    if (physicsRef.current.dragging) return;
    if (e.pointerType === 'mouse') {
      physicsRef.current.pressed = false;
      physicsRef.current.target = safeActive;
      setVisualSlot(safeActive);
      startLoop();
    }
  };

  const handleItemClick = (
    e: ReactMouseEvent<HTMLElement>,
    idx: number,
    item: ToolbarNavItem
  ) => {
    if (physicsRef.current.suppressNextClick || item.disabled) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    physicsRef.current.target = idx;
    setVisualSlot(idx);
    startLoop();
    onSelectIndex?.(idx, item, false);
  };

  const dockVariantClass =
    config.toolbarStyle === 'crystal'
      ? 'liquid-glass-dock--crystal'
      : config.toolbarStyle === 'classic'
        ? 'liquid-glass-dock--classic'
        : 'liquid-glass-dock--obsidian';

  return (
    <nav
      aria-label={ariaLabel}
      data-toolbar-style={config.toolbarStyle}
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
        isClassic
          ? 'h-[62px] rounded-2xl p-1'
          : 'h-[66px] rounded-[2.1rem] p-1.5',
        dockVariantClass,
        className
      )}
    >
      {/* Inner optical specular layer & gliding ambient aurora */}
      {!isClassic && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2.1rem]"
        >
          <div className="liquid-glass-top-edge absolute inset-x-7 top-0 h-px" />
          <div className="liquid-glass-bottom-edge absolute inset-x-10 bottom-0 h-px" />
          <div
            ref={auroraRef}
            className="liquid-glass-aurora-wrap will-change-transform absolute -top-5 bottom-0 left-0 flex items-center justify-center"
            style={{ width: `${100 / itemCount}%` }}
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
            isClassic ? 'rounded-xl' : 'rounded-[1.65rem]'
          )}
          style={{
            width: `${100 / itemCount}%`,
            transform: `translate3d(${safeActive * 100}%, 0, 0)`,
            opacity: activeIndex >= 0 || isDraggingUI || visualSlot !== safeActive ? 1 : 0,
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

        {items.map((item, idx) => {
          const isActive = idx === activeIndex;
          const isUnderLens = idx === visualSlot;
          const Icon = item.icon;
          const count = item.badgeCount ?? 0;

          const itemContent = (
            <div
              className={cn(
                'liquid-glass-item relative z-10 flex flex-col items-center justify-center gap-0.5 w-full h-full min-h-[46px] text-center select-none transform-gpu transition-transform duration-200 ease-out',
                isClassic ? 'rounded-xl' : 'rounded-[1.65rem]',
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
                <Icon
                  className={cn(
                    'liquid-glass-icon relative h-[21px] w-[21px] transition-transform duration-200 ease-out',
                    isUnderLens
                      ? 'scale-[1.12] -translate-y-[1px] stroke-[2.25px]'
                      : isActive
                        ? 'scale-[1.06] -translate-y-[0.5px] stroke-[2.15px]'
                        : 'scale-100 stroke-[1.75px]'
                  )}
                />
                {count > 0 && !item.disabled && (
                  <span className="liquid-glass-badge absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 text-[9px] font-bold rounded-full flex items-center justify-center tabular-nums">
                    {count > 99 ? '99+' : count}
                  </span>
                )}
              </div>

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
                  isClassic ? 'rounded-xl' : 'rounded-[1.65rem]'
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
                isClassic ? 'rounded-xl' : 'rounded-[1.65rem]'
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
}
