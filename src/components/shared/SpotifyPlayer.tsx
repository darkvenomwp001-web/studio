'use client';

import { useState, useRef, useEffect, useId } from 'react';
import NextImage from 'next/image';
import { Music, Play, Pause, Disc3 } from 'lucide-react';
import { Button } from '../ui/button';
import { cn } from '@/lib/utils';
import type { SongMeta } from '@/types';

interface MusicPlayerProps {
  trackUrl?: string | null;
  songMeta?: SongMeta | null;
  fallbackTitle?: string | null;
  variant?: 'card' | 'bubble-sent' | 'bubble-received';
  className?: string;
}

const AUDIO_PLAY_EVENT = 'dvhideout-audio-play';

function parseLegacyTitleAndArtist(raw?: string | null): { title: string; artist: string } {
  const clean = (raw || '').trim();
  if (!clean) return { title: 'Audio Track', artist: 'Music Preview' };

  const dashSplit = clean.split(/\s+[—–-]\s+/);
  if (dashSplit.length >= 2) {
    return {
      title: dashSplit[0].trim() || clean,
      artist: dashSplit.slice(1).join(' - ').trim() || 'Music Preview',
    };
  }

  return { title: clean, artist: 'Music Preview' };
}

export default function SpotifyPlayer({
  trackUrl,
  songMeta,
  fallbackTitle,
  variant = 'card',
  className,
}: MusicPlayerProps) {
  const playerId = useId();
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [hasAudioError, setHasAudioError] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const resolvedUrl = songMeta?.previewUrl || trackUrl || '';

  useEffect(() => {
    const onOtherPlay = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail !== playerId && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    };
    window.addEventListener(AUDIO_PLAY_EVENT, onOtherPlay);
    return () => {
      window.removeEventListener(AUDIO_PLAY_EVENT, onOtherPlay);
    };
  }, [playerId]);

  useEffect(() => {
    setIsPlaying(false);
    setProgress(0);
    setHasAudioError(false);
  }, [resolvedUrl]);

  if (!resolvedUrl) {
    return (
      <div
        className={cn(
          'flex items-center gap-3 rounded-2xl p-3 border',
          variant === 'bubble-sent'
            ? 'bg-black/20 border-white/15 text-white'
            : 'bg-muted/50 border-border/50 text-foreground',
          className
        )}
      >
        <div className="h-12 w-12 rounded-full bg-primary/15 flex items-center justify-center shrink-0">
          <Music className="h-5 w-5 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold truncate">
            {songMeta?.title || fallbackTitle || 'No track attached'}
          </p>
          <p className="text-xs opacity-70 truncate">
            {songMeta?.artist || 'Audio unavailable'}
          </p>
        </div>
      </div>
    );
  }

  const isSpotify = resolvedUrl.includes('spotify.com') && !songMeta?.previewUrl;

  if (isSpotify) {
    const getTrackId = (url: string) => {
      try {
        const urlObj = new URL(url);
        const pathParts = urlObj.pathname.split('/');
        if (pathParts[1] === 'track' && pathParts[2]) return pathParts[2];
        return null;
      } catch {
        return null;
      }
    };
    const trackId = getTrackId(resolvedUrl);
    if (trackId) {
      const embedUrl = `https://open.spotify.com/embed/track/${trackId}?utm_source=generator&theme=0`;
      return (
        <div className={cn('w-full space-y-2', className)}>
          {songMeta?.title && (
            <div className="flex items-center gap-3 px-1">
              <div className="relative h-10 w-10 rounded-full overflow-hidden border border-border/50 bg-muted shrink-0">
                {songMeta.cover ? (
                  <NextImage
                    src={songMeta.cover}
                    alt={songMeta.title}
                    fill
                    className="object-cover"
                  />
                ) : (
                  <div className="h-full w-full flex items-center justify-center bg-primary/15 text-primary">
                    <Disc3 className="h-5 w-5" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold truncate leading-tight">{songMeta.title}</p>
                <p className="text-xs opacity-75 truncate">{songMeta.artist}</p>
              </div>
            </div>
          )}
          <iframe
            style={{ borderRadius: '12px' }}
            src={embedUrl}
            width="100%"
            height="80"
            frameBorder="0"
            allowFullScreen={false}
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
            title={songMeta?.title || 'Spotify Track Player'}
          />
        </div>
      );
    }
  }

  const legacy = parseLegacyTitleAndArtist(fallbackTitle);
  const displayTitle = songMeta?.title?.trim() || legacy.title;
  const displayArtist = songMeta?.artist?.trim() || legacy.artist;
  const albumCover = songMeta?.cover || null;

  const togglePlay = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!audioRef.current || hasAudioError) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      window.dispatchEvent(new CustomEvent(AUDIO_PLAY_EVENT, { detail: playerId }));
      try {
        await audioRef.current.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const containerClasses =
    variant === 'bubble-sent'
      ? 'bg-black/25 border-white/20 text-white shadow-sm'
      : variant === 'bubble-received'
        ? 'bg-background/85 border-border/60 text-foreground shadow-sm'
        : 'bg-card/85 dark:bg-zinc-900/80 border-border/60 text-foreground shadow-md';

  const subtitleClasses =
    variant === 'bubble-sent' ? 'text-white/75' : 'text-muted-foreground';

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border p-3 transition-all select-none',
        containerClasses,
        className
      )}
    >
      {/* Subtle blurred album artwork backdrop */}
      {albumCover && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-15 dark:opacity-25 scale-125 blur-2xl bg-cover bg-center"
          style={{ backgroundImage: `url(${albumCover})` }}
        />
      )}

      <audio
        ref={audioRef}
        src={resolvedUrl}
        preload="metadata"
        onTimeUpdate={() => {
          if (!audioRef.current || !audioRef.current.duration) return;
          setProgress((audioRef.current.currentTime / audioRef.current.duration) * 100);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setProgress(0);
        }}
        onError={() => {
          setHasAudioError(true);
          setIsPlaying(false);
        }}
        className="hidden"
      />

      <div className="relative z-10 flex items-center gap-3 min-w-0">
        {/* Circle Album Cover Icon */}
        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? `Pause ${displayTitle}` : `Play ${displayTitle}`}
          className="relative h-12 w-12 sm:h-13 sm:w-13 rounded-full overflow-hidden shrink-0 border-2 border-white/25 shadow-md group/art focus:outline-none"
        >
          {albumCover ? (
            <NextImage
              src={albumCover}
              alt={`${displayTitle} album cover`}
              fill
              className={cn(
                'object-cover transition-transform duration-500',
                isPlaying ? 'animate-[spin_8s_linear_infinite]' : 'group-hover/art:scale-105'
              )}
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-primary/80 via-primary to-accent flex items-center justify-center text-white">
              <Disc3 className={cn('h-6 w-6', isPlaying && 'animate-spin')} />
            </div>
          )}
          <span
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 group-hover/art:opacity-100 transition-opacity"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 text-white fill-current" />
            ) : (
              <Play className="h-4 w-4 text-white fill-current ml-0.5" />
            )}
          </span>
        </button>

        {/* Song Title & Singer Name Below It */}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold truncate leading-snug">{displayTitle}</p>
          <p className={cn('text-xs truncate leading-tight mt-0.5', subtitleClasses)}>
            {displayArtist}
          </p>

          {/* Compact progress track */}
          <div
            className={cn(
              'mt-2 h-1 w-full rounded-full overflow-hidden',
              variant === 'bubble-sent' ? 'bg-white/20' : 'bg-muted'
            )}
          >
            <div
              className={cn(
                'h-full rounded-full transition-[width] duration-150',
                variant === 'bubble-sent' ? 'bg-white' : 'bg-primary'
              )}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        {/* Play / Pause Button */}
        <Button
          type="button"
          size="icon"
          aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
          disabled={hasAudioError}
          onClick={togglePlay}
          className={cn(
            'rounded-full h-10 w-10 shrink-0 shadow-sm transition-transform active:scale-90',
            variant === 'bubble-sent'
              ? 'bg-white text-zinc-950 hover:bg-white/90'
              : isPlaying
                ? 'bg-primary text-primary-foreground'
                : 'bg-primary/15 text-primary hover:bg-primary hover:text-primary-foreground'
          )}
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="h-4 w-4 fill-current ml-0.5" />
          )}
        </Button>
      </div>
    </div>
  );
}
