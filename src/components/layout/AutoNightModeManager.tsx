'use client';

import { useTheme } from 'next-themes';
import { useEffect } from 'react';

export default function AutoNightModeManager() {
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    // Check if auto night mode is enabled in localStorage or user profile
    const checkAutoNight = () => {
      try {
        const stored = localStorage.getItem('dvhideout_auto_night_mode');
        if (stored !== 'true') return;

        // Simple geolocation fallback or approximate sunset/sunrise based on local hour
        // Local night: before 6:00 AM or after 6:18 PM (18:18)
        const now = new Date();
        const hour = now.getHours();
        const minute = now.getMinutes();
        const timeVal = hour + minute / 60;

        // Sunset approx 18:15 (6:15 PM), Sunrise approx 06:00 (6:00 AM)
        const isNightTime = timeVal < 6.0 || timeVal > 18.25;

        if (isNightTime && theme !== 'dark') {
          setTheme('dark');
        } else if (!isNightTime && theme === 'dark') {
          // Only switch to light if user hasn't manually forced dark
          const manualDark = localStorage.getItem('dvhideout_manual_dark');
          if (manualDark !== 'true') {
            setTheme('light');
          }
        }
      } catch {
        // ignore
      }
    };

    checkAutoNight();
    const interval = setInterval(checkAutoNight, 60000); // Check every minute
    return () => clearInterval(interval);
  }, [theme, setTheme]);

  return null;
}
