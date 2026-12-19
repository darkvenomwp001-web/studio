'use client';

import { useState, useEffect, useCallback, useTransition, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import Image from 'next/image';
import { Music, Loader2, Play, Pause, Search, X } from 'lucide-react';
import { Button } from '../ui/button';
import { cn } from '@/lib/utils';
import type { Song } from '@/types';
import { searchItunesSongs } from '@/lib/music-search';
import { Carousel, CarouselApi, CarouselContent, CarouselItem } from '../ui/carousel';

function debounce<F extends (...args: any[]) => any>(func: F, waitFor: number) {
  let timeout: NodeJS.Timeout;
  return (...args: Parameters<F>): Promise<ReturnType<F>> =>
    new Promise((resolve) => {
      if (timeout) {
        clearTimeout(timeout);
      }
      timeout = setTimeout(() => resolve(func(...args)), waitFor);
    });
}

export function LyricCarousel({
  lyrics,
  onSelectLyric,
  selectedLyric,
  api,
  setApi,
}: {
  lyrics: Song['lyrics'];
  onSelectLyric: (lyric: string | null) => void;
  selectedLyric: string | null;
  api: CarouselApi | undefined;
  setApi: (api: CarouselApi | undefined) => void;
}) {
  const onSelectLyricRef = useRef(onSelectLyric);
  onSelectLyricRef.current = onSelectLyric;

  useEffect(() => {
    if (!api) return;

    const handleSelect = () => {
      if (!api) return;
      const selected = lyrics[api.selectedScrollSnap()];
      onSelectLyricRef.current(selected ? selected.text : null);
    };

    api.on('select', handleSelect);
    handleSelect();

    return () => {
      api.off('select', handleSelect);
    };
  }, [api, lyrics]);

  return (
    <Carousel setApi={setApi} opts={{ loop: true }} className="w-full">
      <CarouselContent>
        {lyrics.map((lyric, index) => (
          <CarouselItem key={index}>
            <div className="p-1">
              <p className="text-center text-lg italic text-white/90">"{lyric.text}"</p>
            </div>
          </CarouselItem>
        ))}
      </CarouselContent>
    </Carousel>
  );
}

interface SongSearchProps {
  onSongSelect: (song: Song | null) => void;
  theme?: 'auto' | 'dark';
}

export default function SongSearch({ onSongSelect, theme = 'auto' }: SongSearchProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<Song[]>([]);
  const [isSearching, startSearchTransition] = useTransition();
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const stopPreview = useCallback(() => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    setPreviewingId(null);
  }, []);

  useEffect(() => {
    return () => stopPreview();
  }, [stopPreview]);

  const performSearch = async (query: string) => {
    const clean = query.trim();
    if (!clean) {
      setSearchResults([]);
      return;
    }
    startSearchTransition(async () => {
      try {
        const res = await fetch(`/api/music/search?q=${encodeURIComponent(clean)}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.songs)) {
            setSearchResults(data.songs);
            return;
          }
        }
      } catch {
        // Fall back to direct client iTunes API query (e.g. static Capacitor / mismatched build)
      }

      try {
        const directSongs = await searchItunesSongs(clean);
        setSearchResults(directSongs);
      } catch (error) {
        console.error('Music search failed:', error);
        setSearchResults([]);
      }
    });
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const debouncedSearch = useCallback(debounce(performSearch, 300), []);

  useEffect(() => {
    debouncedSearch(searchTerm);
  }, [searchTerm, debouncedSearch]);

  const togglePreview = (e: React.MouseEvent, song: Song) => {
    e.stopPropagation();
    if (!song.previewUrl) return;
    if (previewingId === song.id) {
      stopPreview();
      return;
    }
    stopPreview();
    const audio = new Audio(song.previewUrl);
    previewAudioRef.current = audio;
    audio.onended = () => setPreviewingId(null);
    audio.play().catch(() => setPreviewingId(null));
    setPreviewingId(song.id);
  };

  const handleSelectSong = (song: Song) => {
    stopPreview();
    onSongSelect(song);
    setSearchTerm('');
    setSearchResults([]);
  };

  const isDarkForced = theme === 'dark';

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search
          className={cn(
            'absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4',
            isDarkForced ? 'text-white/50' : 'text-muted-foreground'
          )}
        />
        <Input
          placeholder="Search song title or artist..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className={cn(
            'pl-10 pr-10 h-11 rounded-2xl',
            isDarkForced
              ? 'bg-white/10 border-white/20 text-white placeholder:text-white/50'
              : 'bg-muted/40 border-border/50 text-foreground placeholder:text-muted-foreground'
          )}
        />
        {isSearching ? (
          <Loader2
            className={cn(
              'absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin',
              isDarkForced ? 'text-white/70' : 'text-primary'
            )}
          />
        ) : searchTerm ? (
          <button
            type="button"
            aria-label="Clear song search"
            onClick={() => {
              setSearchTerm('');
              setSearchResults([]);
            }}
            className={cn(
              'absolute right-2.5 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full flex items-center justify-center',
              isDarkForced ? 'text-white/60 hover:text-white' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {searchResults.length > 0 && (
        <ScrollArea className="h-64">
          <div className="space-y-1.5 pr-3">
            {searchResults.map((song) => {
              const isPlayingPreview = previewingId === song.id;
              return (
                <div
                  key={song.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectSong(song)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectSong(song);
                    }
                  }}
                  className={cn(
                    'flex items-center gap-3 p-2.5 rounded-2xl cursor-pointer transition-colors group',
                    isDarkForced ? 'hover:bg-white/10' : 'hover:bg-muted/60'
                  )}
                >
                  <div className="relative h-11 w-11 rounded-full overflow-hidden shrink-0 border border-border/40 bg-muted">
                    {song.cover ? (
                      <Image
                        src={song.cover}
                        alt={song.title}
                        fill
                        className={cn('object-cover', isPlayingPreview && 'animate-[spin_6s_linear_infinite]')}
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center">
                        <Music className="h-4 w-4 text-primary" />
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p
                      className={cn(
                        'font-semibold text-sm truncate',
                        isDarkForced ? 'text-white' : 'text-foreground'
                      )}
                    >
                      {song.title}
                    </p>
                    <p
                      className={cn(
                        'text-xs truncate',
                        isDarkForced ? 'text-white/65' : 'text-muted-foreground'
                      )}
                    >
                      {song.artist}
                    </p>
                  </div>
                  {song.previewUrl && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={isPlayingPreview ? 'Stop preview' : 'Play preview'}
                      onClick={(e) => togglePreview(e, song)}
                      className={cn(
                        'h-9 w-9 rounded-full shrink-0',
                        isDarkForced
                          ? 'text-white/80 hover:bg-white/15'
                          : 'text-primary hover:bg-primary/10'
                      )}
                    >
                      {isPlayingPreview ? (
                        <Pause className="h-4 w-4 fill-current" />
                      ) : (
                        <Play className="h-4 w-4 fill-current ml-0.5" />
                      )}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </ScrollArea>
      )}
      {searchTerm && searchResults.length === 0 && !isSearching && (
        <p
          className={cn(
            'text-sm text-center py-6',
            isDarkForced ? 'text-white/70' : 'text-muted-foreground'
          )}
        >
          No songs found for "{searchTerm}".
        </p>
      )}
    </div>
  );
}
