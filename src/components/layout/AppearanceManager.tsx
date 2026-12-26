'use client';

import { useEffect, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  applyToolbarDomAttributes,
  loadToolbarAppearance,
  saveToolbarAppearance,
} from '@/lib/toolbarAppearance';

/**
 * AppearanceManager handles global visual styles, account switching,
 * environment sounds, and touch settings for long-press gestures.
 */
export default function AppearanceManager() {
  const { user } = useAuth();
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    // Apply saved bottom toolbar style immediately on first paint (works for guests too)
    applyToolbarDomAttributes(loadToolbarAppearance());

    // Global Touch Settings
    // This prevents browser-native context menus from appearing when the user 
    // performs a long-press across the entire application.
    const handleGlobalContextMenu = (e: MouseEvent) => {
        e.preventDefault();
    };

    document.addEventListener('contextmenu', handleGlobalContextMenu);
    
    return () => {
        document.removeEventListener('contextmenu', handleGlobalContextMenu);
    };
  }, []);

  useEffect(() => {
    if (!user?.appearanceSettings) return;

    const settings = user.appearanceSettings;
    const root = document.documentElement;
    const body = document.body;

    // Sync Bottom Toolbar customization if present on profile
    if (
      settings.toolbarStyle ||
      settings.toolbarTintColor !== undefined ||
      settings.toolbarSurfaceColor !== undefined ||
      settings.toolbarIconStyle ||
      settings.toolbarLayout ||
      settings.toolbarShowLabels !== undefined ||
      settings.toolbarGlassIntensity
    ) {
      saveToolbarAppearance(
        {
          ...(settings.toolbarStyle ? { toolbarStyle: settings.toolbarStyle } : {}),
          ...(settings.toolbarTintColor !== undefined
            ? { toolbarTintColor: settings.toolbarTintColor }
            : {}),
          ...(settings.toolbarSurfaceColor !== undefined
            ? { toolbarSurfaceColor: settings.toolbarSurfaceColor }
            : {}),
          ...(settings.toolbarIconStyle ? { toolbarIconStyle: settings.toolbarIconStyle } : {}),
          ...(settings.toolbarLayout ? { toolbarLayout: settings.toolbarLayout } : {}),
          ...(settings.toolbarShowLabels !== undefined
            ? { toolbarShowLabels: settings.toolbarShowLabels }
            : {}),
          ...(settings.toolbarGlassIntensity
            ? { toolbarGlassIntensity: settings.toolbarGlassIntensity }
            : {}),
        },
        true
      );
    }

    // Apply Accent Color
    root.setAttribute('data-accent', settings.accentColor || 'default');

    // Apply Corner Style
    root.setAttribute('data-radius', settings.cornerStyle || 'rounded');

    // Apply Parchment Mode
    if (settings.parchmentMode) {
      body.classList.add('parchment-mode');
    } else {
      body.classList.remove('parchment-mode');
    }

    // Apply OLED Mode
    if (settings.oledMode) {
      body.classList.add('oled-mode');
    } else {
      body.classList.remove('oled-mode');
    }

    // Apply Glassmorphism
    if (settings.glassmorphism) {
      body.classList.add('glass-enabled');
    } else {
      body.classList.remove('glass-enabled');
    }

    // Apply Typography
    if (settings.fontFamily === 'serif') {
      body.classList.add('font-serif-pref');
      body.classList.remove('font-sans-pref');
    } else {
      body.classList.add('font-sans-pref');
      body.classList.remove('font-serif-pref');
    }

    // Apply Density
    if (settings.density === 'compact') {
      body.classList.add('ui-compact');
    } else {
      body.classList.remove('ui-compact');
    }

    // Apply Environment Sound System
    const playSound = async (type: string) => {
        if (!audioRef.current) {
            audioRef.current = new Audio();
            audioRef.current.loop = true;
            audioRef.current.volume = 0.2;
        }

        if (type === 'none' || (typeof navigator !== 'undefined' && !navigator.onLine)) {
            audioRef.current.pause();
            return;
        }

        const source = type === 'lofi' 
            ? 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3' 
            : 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3';

        if (audioRef.current.src !== source) {
            audioRef.current.src = source;
        }
        
        try {
            await audioRef.current.play();
        } catch (e) {
            console.warn("Autoplay blocked. Sound will start on user interaction.");
        }
    };

    playSound(settings.ambientSound || 'none');

    return () => {
        if (audioRef.current) {
            audioRef.current.pause();
        }
    };

  }, [user?.appearanceSettings]);

  return null;
}
