'use client';

import { useState, useRef, useEffect, useId, useMemo } from 'react';
import NextImage from 'next/image';
import { Music, Play, Pause, Disc3, ListMusic, ChevronUp, RotateCcw, Loader2 } from 'lucide-react';
import { Button } from '../ui/button';
import { cn } from '@/lib/utils';
import type { SongMeta } from '@/types';
import {
  estimatePreviewStartOffset,
  findChorusStartSec,
  getLyricsBundleForTrack,
  isPlaceholderLyrics,
  resolveTrackMetadataAndPreview,
  type ResolvedTrackFallback,
  type SyncedLyricLine,
} from '@/lib/music-search';

interface MusicPlayerProps {
  trackUrl?: string | null;
  songMeta?: SongMeta | null;
  fallbackTitle?: string | null;
  variant?: 'card' | 'bubble-sent' | 'bubble-received';
  className?: string;
  onLyricsOffsetChange?: (offsetSec: number, updatedLyrics?: SyncedLyricLine[]) => void;
  onPlaybackTimeChange?: (currentTimeSec: number) => void;
  onFullAudioResolved?: (info: { youtubeVideoId?: string | null; durationSec?: number }) => void;
  externalSeekRequest?: { time: number; seq: number } | null;
  readOnly?: boolean;
}

const AUDIO_PLAY_EVENT = 'dvhideout-audio-play';

let ytIframeApiPromise: Promise<any> | null = null;
function loadYouTubeIframeApi(): Promise<any> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  const w = window as any;
  if (w.YT?.Player) return Promise.resolve(w.YT);
  if (ytIframeApiPromise) return ytIframeApiPromise;

  ytIframeApiPromise = new Promise((resolve) => {
    const prevReady = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {}
      }
      resolve(w.YT || null);
    };
    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => resolve(null);
      document.head.appendChild(tag);
    }
    window.setTimeout(() => resolve(w.YT?.Player ? w.YT : null), 7500);
  });
  return ytIframeApiPromise;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function parseLegacyTitleAndArtist(raw?: string | null): { title: string; artist: string } {
  const clean = (raw || '').trim();
  if (!clean || clean.includes('http://') || clean.includes('https://')) {
    return { title: 'Audio Track', artist: 'Music Preview' };
  }

  const dashSplit = clean.split(/\s+[—–-]\s+/);
  if (dashSplit.length >= 2) {
    return {
      title: dashSplit[0].trim() || clean,
      artist: dashSplit.slice(1).join(' - ').trim() || 'Music Preview',
    };
  }

  return { title: clean, artist: 'Music Preview' };
}

function getActiveLyricIndex(lines: SyncedLyricLine[], songTime: number): number {
  if (!lines.length) return -1;
  if (songTime + 0.25 < lines[0].time) return -1;
  let active = 0;
  for (let i = 0; i < lines.length; i++) {
    if (songTime + 0.25 >= lines[i].time) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export default function SpotifyPlayer({
  trackUrl,
  songMeta,
  fallbackTitle,
  variant = 'card',
  className,
  onLyricsOffsetChange,
  onPlaybackTimeChange,
  onFullAudioResolved,
  externalSeekRequest,
  readOnly = false,
}: MusicPlayerProps) {
  const playerId = useId();
  const SNIPPET_SECONDS = 30;
  const isSnippetLoopMode = variant === 'card' && readOnly;

  const initialClipStart =
    typeof songMeta?.clipStartSec === 'number' && songMeta.clipStartSec > 0
      ? songMeta.clipStartSec
      : 0;
  const initialDuration =
    typeof songMeta?.durationSec === 'number' && songMeta.durationSec > 30
      ? songMeta.durationSec
      : 30;

  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(() =>
    initialDuration > 0 && initialClipStart > 0
      ? Math.min(100, (initialClipStart / initialDuration) * 100)
      : 0
  );
  const [currentTime, setCurrentTime] = useState(initialClipStart);
  const [duration, setDuration] = useState(initialDuration);
  const [hasAudioError, setHasAudioError] = useState(false);
  const [isSimulatedPlay, setIsSimulatedPlay] = useState(false);
  const [resolvedFallback, setResolvedFallback] = useState<ResolvedTrackFallback | null>(null);
  const [fetchedLyrics, setFetchedLyrics] = useState<SyncedLyricLine[]>([]);
  const [suggestedOffset, setSuggestedOffset] = useState(0);
  const [localOffsetOverride, setLocalOffsetOverride] = useState<number | null>(null);
  const [isResyncPickMode, setIsResyncPickMode] = useState(false);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const [showFullLyrics, setShowFullLyrics] = useState(false);
  const [ytReady, setYtReady] = useState(false);
  const [ytFailed, setYtFailed] = useState(false);
  const [isYtBuffering, setIsYtBuffering] = useState(false);
  const [isNearViewport, setIsNearViewport] = useState(false);

  const cardRootRef = useRef<HTMLDivElement | null>(null);
  const ytMountRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const simStartRef = useRef<number>(0);
  const pendingSeekRef = useRef<number | null>(null);
  const pendingPlayRef = useRef<boolean>(false);
  const lastManualSeekRef = useRef<{ time: number; until: number } | null>(null);
  const currentTimeRef = useRef<number>(initialClipStart);
  currentTimeRef.current = currentTime;
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;

  const onPlaybackTimeChangeRef = useRef(onPlaybackTimeChange);
  onPlaybackTimeChangeRef.current = onPlaybackTimeChange;
  const onLyricsOffsetChangeRef = useRef(onLyricsOffsetChange);
  onLyricsOffsetChangeRef.current = onLyricsOffsetChange;
  const onFullAudioResolvedRef = useRef(onFullAudioResolved);
  onFullAudioResolvedRef.current = onFullAudioResolved;
  const lastReportedTimeRef = useRef<number>(-1);

  const rawUrl = (songMeta?.previewUrl || trackUrl || '').trim();
  const isRawSpotifyUrl = rawUrl.includes('spotify.com');

  const effectiveYoutubeId = !ytFailed
    ? songMeta?.youtubeVideoId || resolvedFallback?.youtubeVideoId || null
    : null;
  const playableAudioUrl = useMemo(() => {
    if (songMeta?.previewUrl) return songMeta.previewUrl;
    if (resolvedFallback?.previewUrl) return resolvedFallback.previewUrl;
    if (rawUrl && !isRawSpotifyUrl) return rawUrl;
    return '';
  }, [songMeta?.previewUrl, resolvedFallback?.previewUrl, rawUrl, isRawSpotifyUrl]);

  const useFullYouTubeAudio =
    variant === 'card' &&
    Boolean(effectiveYoutubeId) &&
    !(isSnippetLoopMode && Boolean(playableAudioUrl));

  const legacy = parseLegacyTitleAndArtist(fallbackTitle || (!isRawSpotifyUrl ? '' : ''));
  const displayTitle = songMeta?.title?.trim() || resolvedFallback?.title?.trim() || legacy.title;
  const displayArtist = songMeta?.artist?.trim() || resolvedFallback?.artist?.trim() || legacy.artist;
  const albumCover = songMeta?.cover || resolvedFallback?.cover || null;

  // Keep user-authored lyrics or v3 duration-verified timelines; auto-upgrade older feed posts
  const hasTrustedStoredLyrics = useMemo(() => {
    if (!songMeta?.lyrics || songMeta.lyrics.length === 0) return false;
    if (isPlaceholderLyrics(songMeta.lyrics)) return false;
    if (songMeta.isCustomLyrics) return true;
    return (songMeta.lyricsVersion ?? 0) >= 3;
  }, [songMeta?.lyrics, songMeta?.isCustomLyrics, songMeta?.lyricsVersion]);

  useEffect(() => {
    if (variant !== 'card') return;
    const node = cardRootRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setIsNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsNearViewport(true);
        }
      },
      { rootMargin: '240px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [variant]);

  useEffect(() => {
    const onOtherPlay = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail !== playerId) {
        if (audioRef.current && !audioRef.current.paused) {
          audioRef.current.pause();
        }
        try {
          ytPlayerRef.current?.pauseVideo?.();
        } catch {}
        pendingPlayRef.current = false;
        setIsPlaying(false);
        setIsSimulatedPlay(false);
      }
    };
    window.addEventListener(AUDIO_PLAY_EVENT, onOtherPlay);
    return () => {
      window.removeEventListener(AUDIO_PLAY_EVENT, onOtherPlay);
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
      try {
        ytPlayerRef.current?.pauseVideo?.();
      } catch {}
    };
  }, [playerId]);

  useEffect(() => {
    const clip =
      typeof songMeta?.clipStartSec === 'number' && songMeta.clipStartSec > 0
        ? songMeta.clipStartSec
        : 0;
    const dur =
      typeof songMeta?.durationSec === 'number' && songMeta.durationSec > 30
        ? songMeta.durationSec
        : 30;
    setIsPlaying(false);
    setIsSimulatedPlay(false);
    setCurrentTime(clip);
    setDuration(dur);
    setProgress(dur > 0 && clip > 0 ? Math.min(100, (clip / dur) * 100) : 0);
    setHasAudioError(false);
    setShowFullLyrics(false);
    setIsResyncPickMode(false);
    setLocalOffsetOverride(null);
    setResolvedFallback(null);
    setFetchedLyrics([]);
    setSuggestedOffset(0);
    setYtReady(false);
    setYtFailed(false);
    setIsYtBuffering(false);
    pendingSeekRef.current = null;
    pendingPlayRef.current = false;
  }, [rawUrl, songMeta?.id, songMeta?.title]);

  useEffect(() => {
    if (!readOnly || isPlayingRef.current) return;
    const clip =
      typeof songMeta?.clipStartSec === 'number' && songMeta.clipStartSec > 0
        ? songMeta.clipStartSec
        : 0;
    const dur = duration || songMeta?.durationSec || 30;
    setCurrentTime(clip);
    setProgress(dur > 0 && clip > 0 ? Math.min(100, (clip / dur) * 100) : 0);
  }, [readOnly, songMeta?.clipStartSec, songMeta?.durationSec]);

  useEffect(() => {
    if (typeof songMeta?.durationSec === 'number' && songMeta.durationSec > 30 && duration <= 30) {
      setDuration(songMeta.durationSec);
    }
  }, [songMeta?.durationSec, duration]);

  useEffect(() => {
    if (lastReportedTimeRef.current === currentTime) return;
    lastReportedTimeRef.current = currentTime;
    onPlaybackTimeChangeRef.current?.(currentTime);
  }, [currentTime]);

  useEffect(() => {
    if (variant !== 'card') return;

    const needsPreviewResolution =
      !songMeta?.previewUrl && (isRawSpotifyUrl || !rawUrl) && Boolean(rawUrl || songMeta?.title);
    const needsLyricsFetch = !hasTrustedStoredLyrics;
    const needsYoutubeFetch =
      !songMeta?.youtubeVideoId && !ytFailed && Boolean(songMeta?.title || rawUrl);

    if (!needsPreviewResolution && !needsLyricsFetch && !needsYoutubeFetch) {
      setLoadingLyrics(false);
      return;
    }

    let cancelled = false;
    if (needsLyricsFetch) {
      setLoadingLyrics(true);
    }

    const runEnrichment = async () => {
      let effectiveDuration = songMeta?.durationSec;

      if (needsPreviewResolution) {
        const resolved = await resolveTrackMetadataAndPreview({
          trackUrl: rawUrl,
          title: songMeta?.title || (legacy.title !== 'Audio Track' ? legacy.title : ''),
          artist: songMeta?.artist || (legacy.artist !== 'Music Preview' ? legacy.artist : ''),
          durationSec: effectiveDuration,
        });
        if (cancelled) return;
        if (resolved) {
          setResolvedFallback(resolved);
          if (!effectiveDuration && resolved.durationSec) {
            effectiveDuration = resolved.durationSec;
          }
          if (resolved.youtubeVideoId || resolved.durationSec) {
            onFullAudioResolvedRef.current?.({
              youtubeVideoId: resolved.youtubeVideoId ?? null,
              durationSec: resolved.durationSec,
            });
          }
          if (
            needsLyricsFetch &&
            resolved.lyrics &&
            resolved.lyrics.length > 0 &&
            !isPlaceholderLyrics(resolved.lyrics)
          ) {
            setFetchedLyrics(resolved.lyrics);
            setSuggestedOffset(
              typeof resolved.suggestedOffsetSec === 'number'
                ? resolved.suggestedOffsetSec
                : estimatePreviewStartOffset(resolved.lyrics, effectiveDuration)
            );
            setLoadingLyrics(false);
            return;
          }
        }
      }

      if (needsLyricsFetch || needsYoutubeFetch) {
        const targetTitle =
          songMeta?.title?.trim() || (legacy.title !== 'Audio Track' ? legacy.title : '');
        const targetArtist =
          songMeta?.artist?.trim() || (legacy.artist !== 'Music Preview' ? legacy.artist : '');

        if (!targetTitle) {
          if (!cancelled && needsLyricsFetch) {
            setFetchedLyrics([]);
            setSuggestedOffset(0);
          }
          return;
        }

        const bundle = await getLyricsBundleForTrack(targetTitle, targetArtist, effectiveDuration);
        if (cancelled) return;
        if (needsLyricsFetch) {
          setFetchedLyrics(bundle.lyrics);
          setSuggestedOffset(bundle.suggestedOffsetSec);
        }
        if (bundle.youtubeVideoId || bundle.durationSec) {
          setResolvedFallback((prev) => ({
            ...(prev || {}),
            youtubeVideoId: bundle.youtubeVideoId ?? prev?.youtubeVideoId ?? null,
            durationSec: bundle.durationSec ?? prev?.durationSec,
          }));
          if (bundle.durationSec && bundle.durationSec > 30) {
            setDuration((prevDur) => (prevDur <= 30 ? bundle.durationSec! : prevDur));
          }
          onFullAudioResolvedRef.current?.({
            youtubeVideoId: bundle.youtubeVideoId ?? null,
            durationSec: bundle.durationSec,
          });
        }
      }
    };

    runEnrichment()
      .catch(() => {
        if (!cancelled && needsLyricsFetch) {
          setFetchedLyrics([]);
          setSuggestedOffset(0);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingLyrics(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    variant,
    rawUrl,
    isRawSpotifyUrl,
    songMeta?.id,
    songMeta?.title,
    songMeta?.artist,
    songMeta?.previewUrl,
    songMeta?.durationSec,
    songMeta?.youtubeVideoId,
    ytFailed,
    hasTrustedStoredLyrics,
    legacy.title,
    legacy.artist,
  ]);

  useEffect(() => {
    if (!useFullYouTubeAudio || !effectiveYoutubeId || !isNearViewport) return;
    const mountEl = ytMountRef.current;
    if (!mountEl) return;

    let cancelled = false;
    setYtReady(false);

    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !YT?.Player || !ytMountRef.current) return;
      try {
        ytPlayerRef.current?.destroy?.();
      } catch {}

      ytMountRef.current.innerHTML = '';
      const host = document.createElement('div');
      ytMountRef.current.appendChild(host);

      const player = new YT.Player(host, {
        videoId: effectiveYoutubeId,
        width: 200,
        height: 200,
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          start: initialClipStart > 0 ? Math.floor(initialClipStart) : 0,
          origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        },
        events: {
          onReady: (ev: any) => {
            if (cancelled) return;
            ytPlayerRef.current = ev.target;
            setYtReady(true);
            const rawDur = Number(ev.target?.getDuration?.());
            if (Number.isFinite(rawDur) && rawDur > 0) {
              setDuration(rawDur);
            }
            if (pendingSeekRef.current !== null) {
              const target = pendingSeekRef.current;
              pendingSeekRef.current = null;
              ev.target?.seekTo?.(target, true);
              setCurrentTime(target);
              if (Number.isFinite(rawDur) && rawDur > 0) {
                setProgress((target / rawDur) * 100);
              }
              if (pendingPlayRef.current) {
                pendingPlayRef.current = false;
                ev.target?.playVideo?.();
                setIsPlaying(true);
                setIsSimulatedPlay(false);
              }
            } else if (pendingPlayRef.current) {
              pendingPlayRef.current = false;
              const startTarget = currentTimeRef.current > 0 ? currentTimeRef.current : initialClipStart;
              if (startTarget > 0) {
                ev.target?.seekTo?.(startTarget, true);
              }
              ev.target?.playVideo?.();
              setIsPlaying(true);
              setIsSimulatedPlay(false);
            }
          },
          onStateChange: (ev: any) => {
            if (cancelled) return;
            const state = ev?.data;
            if (state === 1) {
              if (audioRef.current && !audioRef.current.paused) {
                audioRef.current.pause();
              }
              setIsYtBuffering(false);
              setIsPlaying(true);
              setIsSimulatedPlay(false);
              const rawDur = Number(ev.target?.getDuration?.());
              if (Number.isFinite(rawDur) && rawDur > 0) {
                setDuration(rawDur);
              }
            } else if (state === 3) {
              if (pendingPlayRef.current || isPlaying) {
                setIsYtBuffering(true);
              }
            } else if (state === 2) {
              setIsYtBuffering(false);
              setIsPlaying(false);
            } else if (state === 0) {
              if (isSnippetLoopMode) {
                try {
                  ev.target?.seekTo?.(initialClipStart, true);
                  ev.target?.playVideo?.();
                } catch {}
                lastManualSeekRef.current = {
                  time: initialClipStart,
                  until: performance.now() + 950,
                };
                setIsYtBuffering(false);
                setCurrentTime(initialClipStart);
                setProgress(0);
              } else {
                setIsYtBuffering(false);
                setIsPlaying(false);
                setCurrentTime(initialClipStart);
                const rawDur = Number(ev.target?.getDuration?.()) || duration || 210;
                setProgress(initialClipStart > 0 ? (initialClipStart / rawDur) * 100 : 0);
              }
            }
          },
          onError: () => {
            if (cancelled) return;
            setYtFailed(true);
            setYtReady(false);
            setIsYtBuffering(false);
            setIsPlaying(false);
          },
        },
      });
      ytPlayerRef.current = player;
    });

    return () => {
      cancelled = true;
      try {
        ytPlayerRef.current?.destroy?.();
      } catch {}
      ytPlayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useFullYouTubeAudio, effectiveYoutubeId, isNearViewport]);

  useEffect(() => {
    if (!isPlaying) return;

    if (useFullYouTubeAudio && ytPlayerRef.current && ytReady) {
      const id = window.setInterval(() => {
        const p = ytPlayerRef.current;
        if (!p?.getCurrentTime) return;
        try {
          const t = Number(p.getCurrentTime());
          const d = Number(p.getDuration?.()) || duration || 210;
          if (Number.isFinite(t)) {
            const recentSeek = lastManualSeekRef.current;
            if (
              recentSeek &&
              performance.now() < recentSeek.until &&
              Math.abs(t - recentSeek.time) > 1.5
            ) {
              return;
            }
            if (recentSeek && Math.abs(t - recentSeek.time) <= 1.5) {
              lastManualSeekRef.current = null;
            }
            if (isSnippetLoopMode) {
              const loopStart = initialClipStart;
              const maxTrackDur = d > 0 ? d : loopStart + SNIPPET_SECONDS;
              const loopEnd = Math.min(maxTrackDur, loopStart + SNIPPET_SECONDS);
              const loopSpan = Math.max(1, loopEnd - loopStart);

              if (t >= loopEnd - 0.15) {
                try {
                  p.seekTo?.(loopStart, true);
                } catch {}
                lastManualSeekRef.current = {
                  time: loopStart,
                  until: performance.now() + 950,
                };
                setCurrentTime(loopStart);
                setProgress(0);
                if (d > 0) setDuration(d);
                return;
              }
              setCurrentTime(t);
              if (d > 0) setDuration(d);
              setProgress(Math.max(0, Math.min(100, ((t - loopStart) / loopSpan) * 100)));
            } else {
              setCurrentTime(t);
              if (d > 0) {
                setDuration(d);
                setProgress(Math.min(100, (t / d) * 100));
              }
            }
          }
        } catch {}
      }, 90);
      return () => window.clearInterval(id);
    }

    if (isYtBuffering) {
      return;
    }

    if (isSimulatedPlay || !audioRef.current || hasAudioError || !playableAudioUrl) {
      const loopStart = isSnippetLoopMode && useFullYouTubeAudio ? initialClipStart : 0;
      const maxDur = duration || SNIPPET_SECONDS;
      const loopEnd = isSnippetLoopMode
        ? Math.min(maxDur > 30 && useFullYouTubeAudio ? maxDur : loopStart + SNIPPET_SECONDS, loopStart + SNIPPET_SECONDS)
        : maxDur;
      const loopSpan = Math.max(1, loopEnd - loopStart);
      const startFrom =
        currentTime >= loopStart && currentTime < loopEnd ? currentTime : loopStart;
      simStartRef.current = performance.now() - startFrom * 1000;

      const timerId = window.setInterval(() => {
        const elapsed = (performance.now() - simStartRef.current) / 1000;
        if (elapsed >= loopEnd) {
          if (isSnippetLoopMode) {
            simStartRef.current = performance.now() - loopStart * 1000;
            setCurrentTime(loopStart);
            setProgress(0);
            return;
          }
          setIsPlaying(false);
          setIsSimulatedPlay(false);
          setCurrentTime(initialClipStart);
          setProgress(initialClipStart > 0 && maxDur > 0 ? (initialClipStart / maxDur) * 100 : 0);
          return;
        }
        setCurrentTime(elapsed);
        if (isSnippetLoopMode) {
          setProgress(Math.max(0, Math.min(100, ((elapsed - loopStart) / loopSpan) * 100)));
        } else {
          setProgress((elapsed / maxDur) * 100);
        }
      }, 180);
      return () => window.clearInterval(timerId);
    }

    // Native <audio> drives playback updates smoothly via onTimeUpdate without fighting a fast polling interval.
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, isYtBuffering, useFullYouTubeAudio, ytReady, isSimulatedPlay, hasAudioError, playableAudioUrl, initialClipStart]);

  const lyricsLines = useMemo<SyncedLyricLine[]>(() => {
    if (hasTrustedStoredLyrics && songMeta?.lyrics) return songMeta.lyrics;
    if (fetchedLyrics.length > 0 && !isPlaceholderLyrics(fetchedLyrics)) return fetchedLyrics;
    return [];
  }, [hasTrustedStoredLyrics, songMeta?.lyrics, fetchedLyrics]);

  const effectiveOffset = useMemo(() => {
    if (useFullYouTubeAudio) return 0;
    if (localOffsetOverride !== null) return localOffsetOverride;
    if (
      typeof songMeta?.lyricsOffsetSec === 'number' &&
      (hasTrustedStoredLyrics || Boolean(songMeta?.lyricsCalibrated))
    ) {
      return songMeta.lyricsOffsetSec;
    }
    if (!lyricsLines.length) return 0;
    const maxTime = lyricsLines[lyricsLines.length - 1]?.time ?? 0;
    if (maxTime <= 45) return 0;
    return suggestedOffset > 0
      ? suggestedOffset
      : estimatePreviewStartOffset(lyricsLines, songMeta?.durationSec ?? resolvedFallback?.durationSec);
  }, [
    useFullYouTubeAudio,
    localOffsetOverride,
    songMeta?.lyricsOffsetSec,
    songMeta?.lyricsCalibrated,
    songMeta?.durationSec,
    resolvedFallback?.durationSec,
    hasTrustedStoredLyrics,
    lyricsLines,
    suggestedOffset,
  ]);

  const chorusStartSec = useMemo(() => findChorusStartSec(lyricsLines), [lyricsLines]);

  const songPlaybackTime = useMemo(
    () => Math.max(0, currentTime + effectiveOffset),
    [currentTime, effectiveOffset]
  );

  const activeIndex = useMemo(
    () => getActiveLyricIndex(lyricsLines, songPlaybackTime),
    [lyricsLines, songPlaybackTime]
  );

  const prevLine = activeIndex > 0 ? lyricsLines[activeIndex - 1] : null;
  const activeLine =
    activeIndex >= 0
      ? lyricsLines[activeIndex]
      : lyricsLines.length > 0
        ? { time: 0, text: '♪ ♪ ♪' }
        : null;
  const nextLine =
    activeIndex >= 0
      ? activeIndex + 1 < lyricsLines.length
        ? lyricsLines[activeIndex + 1]
        : null
      : lyricsLines.length > 0
        ? lyricsLines[0]
        : null;

  const updateOffset = (nextOffset: number) => {
    if (readOnly) return;
    const clamped = Number(Math.max(0, nextOffset).toFixed(2));
    setLocalOffsetOverride(clamped);
    onLyricsOffsetChangeRef.current?.(clamped, lyricsLines);
  };

  if (variant !== 'card' && !playableAudioUrl) {
    if (isRawSpotifyUrl) {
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
      const trackId = getTrackId(rawUrl);
      if (trackId) {
        const embedUrl = `https://open.spotify.com/embed/track/${trackId}?utm_source=generator&theme=0`;
        return (
          <div className={cn('w-full space-y-2', className)}>
            <iframe
              style={{ borderRadius: '12px' }}
              src={embedUrl}
              width="100%"
              height="80"
              frameBorder="0"
              allowFullScreen={false}
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              loading="lazy"
              title={displayTitle}
            />
          </div>
        );
      }
    }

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
        <div className="h-12 w-12 rounded-xl bg-primary/15 flex items-center justify-center shrink-0">
          <Music className="h-5 w-5 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold truncate">{displayTitle}</p>
          <p className="text-xs opacity-70 truncate">{displayArtist}</p>
        </div>
      </div>
    );
  }

  const togglePlay = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
      if (isPlaying || isYtBuffering) {
      if (useFullYouTubeAudio) {
        try {
          ytPlayerRef.current?.pauseVideo?.();
        } catch {}
        pendingPlayRef.current = false;
      }
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
      setIsYtBuffering(false);
      setIsPlaying(false);
      setIsSimulatedPlay(false);
      return;
    }

    window.dispatchEvent(new CustomEvent(AUDIO_PLAY_EVENT, { detail: playerId }));

    if (useFullYouTubeAudio) {
      const snippetEnd =
        duration > 30 ? Math.min(duration, initialClipStart + SNIPPET_SECONDS) : initialClipStart + SNIPPET_SECONDS;
      const rawCurrent = currentTimeRef.current;
      const targetTime =
        isSnippetLoopMode && (rawCurrent < initialClipStart || rawCurrent >= snippetEnd - 0.25)
          ? initialClipStart
          : rawCurrent > 0
            ? rawCurrent
            : initialClipStart;

      if (ytPlayerRef.current && ytReady) {
        try {
          if (targetTime > 0 || isSnippetLoopMode) {
            ytPlayerRef.current.seekTo?.(targetTime, true);
          }
          ytPlayerRef.current.playVideo?.();
          setIsSimulatedPlay(false);
          setIsPlaying(true);
          return;
        } catch {}
      } else {
        setIsNearViewport(true);
        pendingPlayRef.current = true;
        if (targetTime > 0) {
          pendingSeekRef.current = targetTime;
        }
        setIsYtBuffering(true);
        setIsSimulatedPlay(false);
        setIsPlaying(true);
        return;
      }
    }

    if (audioRef.current && playableAudioUrl && !hasAudioError) {
      try {
        await audioRef.current.play();
        setIsSimulatedPlay(false);
        setIsPlaying(true);
        return;
      } catch {
        // Fall through to simulated lyric playback
      }
    }

    if (variant === 'card') {
      setIsSimulatedPlay(true);
      setIsPlaying(true);
    }
  };

  const seekAudioTo = async (audioSec: number, forcePlay = false) => {
    if (readOnly) return;
    const maxDur =
      duration || (useFullYouTubeAudio ? songMeta?.durationSec || 210 : 30);
    const clamped = Math.max(0, Math.min(maxDur, audioSec));
    lastManualSeekRef.current = { time: clamped, until: performance.now() + 950 };
    setCurrentTime(clamped);
    setProgress(maxDur > 0 ? (clamped / maxDur) * 100 : 0);
    simStartRef.current = performance.now() - clamped * 1000;

    if (useFullYouTubeAudio) {
      if (forcePlay || !isPlaying) {
        window.dispatchEvent(new CustomEvent(AUDIO_PLAY_EVENT, { detail: playerId }));
      }
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
      if (ytPlayerRef.current && ytReady) {
        try {
          ytPlayerRef.current.seekTo?.(clamped, true);
          if (forcePlay || !isPlaying) {
            ytPlayerRef.current.playVideo?.();
            setIsSimulatedPlay(false);
            setIsPlaying(true);
          }
        } catch {}
      } else {
        setIsNearViewport(true);
        pendingSeekRef.current = clamped;
        if (forcePlay || !isPlaying) {
          pendingPlayRef.current = true;
          setIsYtBuffering(true);
          setIsSimulatedPlay(false);
          setIsPlaying(true);
        }
      }
      return;
    }

    const el = audioRef.current;
    if (el && playableAudioUrl && !hasAudioError) {
      el.currentTime = clamped;
      if (forcePlay || !isPlaying) {
        window.dispatchEvent(new CustomEvent(AUDIO_PLAY_EVENT, { detail: playerId }));
        try {
          await el.play();
          setIsSimulatedPlay(false);
          setIsPlaying(true);
          return;
        } catch {
          // Fall through to simulated timer
        }
      }
      return;
    }

    if ((forcePlay || !isPlaying) && variant === 'card') {
      window.dispatchEvent(new CustomEvent(AUDIO_PLAY_EVENT, { detail: playerId }));
      setIsSimulatedPlay(true);
      setIsPlaying(true);
    }
  };

  useEffect(() => {
    if (readOnly || !externalSeekRequest) return;
    setIsNearViewport(true);
    void seekAudioTo(externalSeekRequest.time, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalSeekRequest?.seq, readOnly]);

  const handleLyricLineClick = async (lineTime: number) => {
    if (readOnly) return;
    if (useFullYouTubeAudio || effectiveYoutubeId) {
      void seekAudioTo(lineTime, true);
      return;
    }

    setLoadingLyrics(true);
    try {
      const resolved = await resolveTrackMetadataAndPreview({
        trackUrl: rawUrl,
        title: displayTitle,
        artist: displayArtist,
        durationSec: duration,
      });
      if (resolved?.youtubeVideoId) {
        setResolvedFallback(resolved);
        onFullAudioResolvedRef.current?.({
          youtubeVideoId: resolved.youtubeVideoId,
          durationSec: resolved.durationSec,
        });
        window.setTimeout(() => {
          void seekAudioTo(lineTime, true);
        }, 150);
        return;
      }
    } catch {}
    finally {
      setLoadingLyrics(false);
    }

    if (isResyncPickMode) {
      updateOffset(lineTime - currentTime);
      setIsResyncPickMode(false);
      return;
    }

    const previewEnd = effectiveOffset + (duration || 30);
    if (lineTime >= effectiveOffset - 0.5 && lineTime <= previewEnd) {
      void seekAudioTo(Math.max(0, lineTime - effectiveOffset), true);
    } else {
      updateOffset(lineTime - currentTime);
    }
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    if (readOnly) return;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const maxDur =
      duration || (useFullYouTubeAudio ? songMeta?.durationSec || 210 : 30);
    void seekAudioTo(ratio * maxDur);
  };

  if (variant !== 'card') {
    const containerClasses =
      variant === 'bubble-sent'
        ? 'bg-black/25 border-white/20 text-white shadow-sm'
        : 'bg-background/85 border-border/60 text-foreground shadow-sm';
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
        {albumCover && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-15 dark:opacity-25 scale-125 blur-2xl bg-cover bg-center"
            style={{ backgroundImage: `url(${albumCover})` }}
          />
        )}

        <audio
          ref={audioRef}
          src={playableAudioUrl || undefined}
          preload="metadata"
          onTimeUpdate={() => {
            if (!audioRef.current || !audioRef.current.duration) return;
            setCurrentTime(audioRef.current.currentTime);
            setDuration(audioRef.current.duration);
            setProgress((audioRef.current.currentTime / audioRef.current.duration) * 100);
          }}
          onEnded={() => {
            setIsPlaying(false);
            setProgress(0);
            setCurrentTime(0);
          }}
          onError={() => {
            setHasAudioError(true);
            setIsPlaying(false);
          }}
          className="hidden"
        />

        <div className="relative z-10 flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? `Pause ${displayTitle}` : `Play ${displayTitle}`}
            className="relative h-12 w-12 rounded-full overflow-hidden shrink-0 border-2 border-white/25 shadow-md group/art focus:outline-none"
          >
            {albumCover ? (
              <NextImage
                src={albumCover}
                alt={`${displayTitle} album cover`}
                fill
                unoptimized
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
          </button>

          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold truncate leading-snug">{displayTitle}</p>
            <p className={cn('text-xs truncate leading-tight mt-0.5', subtitleClasses)}>
              {displayArtist}
            </p>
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

  const pinnedStartRatio =
    !readOnly && duration > 0 && initialClipStart > 0
      ? Math.min(99, Math.max(1, (initialClipStart / duration) * 100))
      : null;
  const activeStageInteractive = !readOnly;

  return (
    <div
      ref={cardRootRef}
      className={cn(
        'relative w-full min-w-0 overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#120e0c] p-3.5 sm:p-5 shadow-2xl select-none',
        className
      )}
    >
      {/* Hidden full-song YouTube audio host (kept mounted at 200x200 off-visual opacity so browsers allow playback) */}
      {useFullYouTubeAudio && (
        <div
          ref={ytMountRef}
          aria-hidden="true"
          className="pointer-events-none absolute -left-[9999px] top-0 h-[200px] w-[200px] opacity-[0.001] overflow-hidden"
        />
      )}
      {albumCover ? (
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-0 bg-cover bg-center scale-125 blur-3xl saturate-150 transition-all duration-700',
            isPlaying ? 'opacity-90 scale-[1.32]' : 'opacity-70'
          )}
          style={{ backgroundImage: `url(${albumCover})` }}
        />
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-amber-900/45 via-[#1b1512] to-stone-950"
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-black/30 to-black/75"
      />

      {playableAudioUrl && (
        <audio
          ref={audioRef}
          src={playableAudioUrl}
          preload={isSnippetLoopMode ? 'auto' : 'metadata'}
          playsInline
          onWaiting={() => setIsYtBuffering(true)}
          onPlaying={() => {
            setIsYtBuffering(false);
            setHasAudioError(false);
          }}
          onCanPlay={() => setIsYtBuffering(false)}
          onTimeUpdate={() => {
            if (!audioRef.current || !audioRef.current.duration || !Number.isFinite(audioRef.current.duration)) return;
            const cur = audioRef.current.currentTime;
            const totalDur = audioRef.current.duration;
            if (isSnippetLoopMode && cur >= SNIPPET_SECONDS - 0.15) {
              audioRef.current.currentTime = 0;
              setCurrentTime(0);
              setProgress(0);
              return;
            }
            setCurrentTime(cur);
            setDuration(totalDur);
            const cap = isSnippetLoopMode ? Math.min(totalDur, SNIPPET_SECONDS) : totalDur;
            setProgress(Math.max(0, Math.min(100, (cur / cap) * 100)));
          }}
          onEnded={() => {
            if (isSnippetLoopMode && audioRef.current) {
              audioRef.current.currentTime = 0;
              setCurrentTime(0);
              setProgress(0);
              audioRef.current.play().catch(() => {
                setIsPlaying(false);
              });
              return;
            }
            setIsPlaying(false);
            setIsSimulatedPlay(false);
            const resetTime = useFullYouTubeAudio ? initialClipStart : 0;
            const maxDur = duration || 30;
            setCurrentTime(resetTime);
            setProgress(resetTime > 0 && maxDur > 0 ? (resetTime / maxDur) * 100 : 0);
          }}
          onError={() => {
            setIsYtBuffering(false);
            setHasAudioError(true);
            if (isPlaying) {
              setIsSimulatedPlay(true);
            }
          }}
          className="hidden"
        />
      )}

      <div className="relative z-10 mx-auto w-full max-w-md rounded-2xl overflow-hidden border border-white/15 bg-black/25 backdrop-blur-2xl shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
        {/* Lyric Stage — strictly non-interactive when readOnly */}
        <div
          onClick={activeStageInteractive ? togglePlay : undefined}
          role={activeStageInteractive ? 'button' : undefined}
          tabIndex={activeStageInteractive ? 0 : undefined}
          onKeyDown={
            activeStageInteractive
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void togglePlay();
                  }
                }
              : undefined
          }
          aria-label={
            activeStageInteractive
              ? isPlaying
                ? 'Pause track and lyrics'
                : 'Play track with synced lyrics'
              : undefined
          }
          className={cn(
            'px-5 pt-5 pb-4 min-h-[146px] sm:min-h-[164px] flex flex-col justify-center relative',
            activeStageInteractive && 'cursor-pointer'
          )}
        >
          {!readOnly && showFullLyrics && lyricsLines.length > 0 ? (
            <div className="space-y-2.5 pr-11" onClick={(e) => e.stopPropagation()}>
              <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-white/10 text-[11px] text-white/75">
                <span className="tabular-nums font-medium">
                  {formatClock(songPlaybackTime)} / {formatClock(duration)} ·{' '}
                  {useFullYouTubeAudio
                    ? 'Tap any lyric to play'
                    : isResyncPickMode
                      ? 'Tap line you hear'
                      : 'Sync'}
                </span>
                {!useFullYouTubeAudio && (
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateOffset(0)}
                      className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white font-semibold transition-colors"
                    >
                      0:00
                    </button>
                    <button
                      type="button"
                      onClick={() => updateOffset(30)}
                      className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white font-semibold transition-colors"
                    >
                      0:30
                    </button>
                    {chorusStartSec !== null && (
                      <button
                        type="button"
                        onClick={() => updateOffset(chorusStartSec)}
                        className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white font-semibold transition-colors"
                      >
                        Chorus
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => updateOffset(effectiveOffset - 1)}
                      className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white font-semibold transition-colors"
                    >
                      -1s
                    </button>
                    <button
                      type="button"
                      onClick={() => updateOffset(effectiveOffset + 1)}
                      className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white font-semibold transition-colors"
                    >
                      +1s
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsResyncPickMode((p) => !p)}
                      className={cn(
                        'px-2 py-1 rounded-md font-semibold transition-colors flex items-center gap-1',
                        isResyncPickMode
                          ? 'bg-white text-zinc-950'
                          : 'bg-white/10 hover:bg-white/20 text-white'
                      )}
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Tap Line</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="max-h-40 overflow-y-auto space-y-2 pr-1">
                {lyricsLines.map((line, idx) => {
                  const isCurrent = idx === activeIndex;
                  return (
                    <button
                      key={`${idx}-${line.time}`}
                      type="button"
                      onClick={() => handleLyricLineClick(line.time)}
                      className={cn(
                        'flex items-baseline gap-2.5 w-full text-left font-bold leading-snug transition-all duration-300 break-words',
                        isCurrent
                          ? 'text-base sm:text-lg text-white opacity-100'
                          : idx < activeIndex
                            ? 'text-sm text-white/40 hover:text-white/75'
                            : 'text-sm text-white/55 hover:text-white/90'
                      )}
                    >
                      <span className="text-[10px] font-mono opacity-55 shrink-0 tabular-nums">
                        {formatClock(line.time)}
                      </span>
                      <span>{line.text}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : loadingLyrics && lyricsLines.length === 0 ? (
            <div className="space-y-3 animate-pulse pr-4">
              <div className="h-3.5 w-2/3 rounded-lg bg-white/15" />
              <div className="h-6 w-4/5 rounded-lg bg-white/25" />
              <div className="h-4 w-3/5 rounded-lg bg-white/15" />
            </div>
          ) : activeLine ? (
            <div className={cn('space-y-1.5', !readOnly && lyricsLines.length > 1 && 'pr-11')}>
              {prevLine && (
                <p
                  key={`prev-${activeIndex - 1}-${prevLine.text}`}
                  className="text-xs sm:text-[13px] font-medium leading-snug text-white/35 line-clamp-1 break-words [overflow-wrap:anywhere] animate-prev-lyric-enter"
                >
                  {prevLine.text}
                </p>
              )}
              <p
                key={`active-${activeIndex}-${activeLine.text}`}
                className="text-xl sm:text-[23px] font-bold leading-[1.24] tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)] break-words [overflow-wrap:anywhere] animate-lyric-enter"
              >
                {activeLine.text}
              </p>
              {nextLine && (
                <p
                  key={`next-${activeIndex + 1}-${nextLine.text}`}
                  className="text-sm sm:text-[15px] font-semibold leading-snug text-white/55 line-clamp-2 break-words [overflow-wrap:anywhere] animate-next-lyric-enter"
                >
                  {nextLine.text}
                </p>
              )}
            </div>
          ) : (
            <div className={cn('space-y-1.5', !readOnly && lyricsLines.length > 1 && 'pr-11')}>
              <p className="text-lg sm:text-xl font-bold leading-snug tracking-tight text-white break-words">
                {displayTitle}
              </p>
              <p className="text-xs sm:text-sm font-medium text-white/65">
                {isPlaying ? `${displayArtist}` : 'Press play to listen'}
              </p>
            </div>
          )}

          {!readOnly && lyricsLines.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowFullLyrics((prev) => !prev);
                setIsResyncPickMode(false);
              }}
              title={showFullLyrics ? 'Focused lyric view' : 'Full lyrics & sync controls'}
              aria-label={showFullLyrics ? 'Show focused lyric view' : 'Show all synced lyrics'}
              className="absolute top-3 right-3 h-10 w-10 rounded-full bg-black/30 hover:bg-black/50 border border-white/15 text-white/80 hover:text-white flex items-center justify-center transition-colors"
            >
              {showFullLyrics ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ListMusic className="h-4 w-4" />
              )}
            </button>
          )}
        </div>

        {/* Bottom Glass Control Dock — ONLY Play/Pause is interactive when readOnly */}
        <div className="bg-white/[0.11] border-t border-white/10 px-4 py-3.5 flex items-center gap-3.5">
          <div
            className={cn(
              'relative h-12 w-12 sm:h-14 sm:w-14 rounded-xl overflow-hidden border shadow-lg shrink-0 bg-black/35 transition-transform duration-500',
              isPlaying && !isYtBuffering ? 'border-white/30 scale-[1.03]' : 'border-white/15'
            )}
          >
            {albumCover ? (
              <NextImage
                src={albumCover}
                alt={`${displayTitle} album art`}
                fill
                className="object-cover"
                unoptimized
              />
            ) : (
              <div className="h-full w-full flex items-center justify-center text-white/80">
                <Music className="h-6 w-6" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-sm sm:text-[15px] font-bold text-white truncate leading-tight">
              {displayTitle}
            </p>
            <p className="text-xs sm:text-[13px] text-white/80 truncate mt-0.5 leading-tight">
              {displayArtist}
            </p>
            <div className="flex items-center gap-2 text-[11px] font-medium text-white/65 mt-1.5 leading-none">
              {isPlaying && !isYtBuffering ? (
                <span aria-hidden="true" className="inline-flex items-end gap-[2px] h-2.5 shrink-0">
                  <span className="w-[2px] h-full rounded-full bg-white animate-music-eq-1" />
                  <span className="w-[2px] h-full rounded-full bg-white animate-music-eq-2" />
                  <span className="w-[2px] h-full rounded-full bg-white animate-music-eq-3" />
                </span>
              ) : (
                <Music className="h-3 w-3 shrink-0 opacity-80" />
              )}
              <span className="tabular-nums truncate">
                {isYtBuffering
                  ? 'Loading audio...'
                  : isSnippetLoopMode
                    ? isPlaying
                      ? `${formatClock(Math.max(0, Math.min(SNIPPET_SECONDS, useFullYouTubeAudio ? currentTime - initialClipStart : currentTime)))} / ${formatClock(Math.min(SNIPPET_SECONDS, Math.max(1, useFullYouTubeAudio ? (duration > 30 ? duration - initialClipStart : SNIPPET_SECONDS) : duration || SNIPPET_SECONDS)))}${lyricsLines.length > 0 ? ' · Synced' : ''}`
                      : initialClipStart > 0
                        ? `0:30 clip · from ${formatClock(initialClipStart)}`
                        : `0:30 clip${lyricsLines.length > 0 ? ' · Synced' : ''}`
                    : isPlaying
                      ? `${formatClock(songPlaybackTime)} / ${formatClock(duration)}${lyricsLines.length > 0 ? ' · Synced' : ''}`
                      : initialClipStart > 0
                        ? `From ${formatClock(initialClipStart)} · ${formatClock(duration)}`
                        : lyricsLines.length > 0
                          ? `Synced · ${formatClock(duration)}`
                          : formatClock(duration)}
              </span>
            </div>
          </div>

          <Button
            type="button"
            size="icon"
            aria-label={
              isYtBuffering
                ? 'Loading audio, tap to cancel'
                : isPlaying
                  ? 'Pause music'
                  : 'Play music'
            }
            onClick={togglePlay}
            className="h-12 w-12 rounded-full bg-white text-zinc-950 hover:bg-white/95 hover:scale-105 active:scale-95 transition-all shadow-[0_6px_20px_rgba(0,0,0,0.35)] shrink-0 focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-black/40"
          >
            {isYtBuffering ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : isPlaying ? (
              <Pause className="h-5 w-5 fill-current" />
            ) : (
              <Play className="h-5 w-5 fill-current ml-0.5" />
            )}
          </Button>
        </div>

        {/* Progress Bar — strictly passive display when readOnly, interactive scrubber only in composer */}
        {readOnly ? (
          <div
            aria-hidden="true"
            className="h-1.5 w-full bg-white/15 relative overflow-hidden pointer-events-none"
          >
            <div
              className="h-full bg-white/90 transition-[width] duration-100"
              style={{ width: `${progress}%` }}
            />
          </div>
        ) : (
          <div
            role="slider"
            aria-label="Track playback progress"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration || 30)}
            aria-valuenow={Math.round(currentTime)}
            tabIndex={0}
            onClick={handleScrub}
            className="h-2.5 w-full bg-white/15 cursor-pointer group/scrub relative flex items-center"
          >
            {pinnedStartRatio !== null && (
              <span
                aria-hidden="true"
                title={`Pinned start: ${formatClock(initialClipStart)}`}
                className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-amber-300 z-10"
                style={{ left: `${pinnedStartRatio}%` }}
              />
            )}
            <div
              className="h-full bg-white/90 transition-[width] duration-100 group-hover/scrub:bg-white relative"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
