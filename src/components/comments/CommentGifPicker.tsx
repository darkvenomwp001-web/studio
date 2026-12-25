'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, Upload, Link2, Loader2, Trash2, X, Sparkles } from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import type { CustomNoteSticker } from '@/types';
import { cn } from '@/lib/utils';

export interface CommentGifItem {
  id: string;
  imageUrl: string;
  label: string;
}

const REACTION_GIF_LIBRARY: CommentGifItem[] = [
  { id: 'gif-cat-heart', imageUrl: 'https://media.giphy.com/media/MDJ9IbxxvDUQM/giphy.gif', label: 'Love Cat' },
  { id: 'gif-mind-blown', imageUrl: 'https://media.giphy.com/media/26ufdipQqU2lhNA4g/giphy.gif', label: 'Mind Blown' },
  { id: 'gif-crying-happy', imageUrl: 'https://media.giphy.com/media/l4pTfx2qLszoacZRS/giphy.gif', label: 'Aww Tears' },
  { id: 'gif-sip-tea', imageUrl: 'https://media.giphy.com/media/l0HlvtIPzPdt2usKs/giphy.gif', label: 'Sip Tea Drama' },
  { id: 'gif-hyped', imageUrl: 'https://media.giphy.com/media/Is1O1TWV0LEJi/giphy.gif', label: 'Hyped Scream' },
  { id: 'gif-celebrate', imageUrl: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif', label: 'Celebrate Clap' },
  { id: 'gif-sweet-hug', imageUrl: 'https://media.giphy.com/media/3oriO0OEd9QIDdllqo/giphy.gif', label: 'Hug Comfort' },
  { id: 'gif-cat-chill', imageUrl: 'https://media.giphy.com/media/mlvseq9yvZhba/giphy.gif', label: 'Chill Mood' },
  { id: 'gif-cat-typing', imageUrl: 'https://media.giphy.com/media/JIX9t2j0ZTN9S/giphy.gif', label: 'Typing Fast' },
  { id: 'gif-cat-wiggle', imageUrl: 'https://media.giphy.com/media/13CoXDiaCcCoyk/giphy.gif', label: 'Shook Wiggle' },
  { id: 'gif-approve', imageUrl: 'https://media.giphy.com/media/3o7abB06u9bNzA8lu8/giphy.gif', label: 'Approve Yes' },
  { id: 'gif-thinking', imageUrl: 'https://media.giphy.com/media/3oEjI6SIIHBdRxXI40/giphy.gif', label: 'Thinking Wait' },
  { id: 'gif-dramatic-gasp', imageUrl: 'https://media.giphy.com/media/5VKbvrjxpVJCM/giphy.gif', label: 'Gasped Shocked' },
  { id: 'gif-popcorn', imageUrl: 'https://media.giphy.com/media/pUeXcg80cO8I8/giphy.gif', label: 'Popcorn Watching' },
  { id: 'gif-heart-eyes', imageUrl: 'https://media.giphy.com/media/26FLdmIp6wJr91JAI/giphy.gif', label: 'Heart Eyes Love' },
  { id: 'gif-no-way', imageUrl: 'https://media.giphy.com/media/3o7btPCcdNniyf0ArS/giphy.gif', label: 'Confused Math' },
  { id: 'gif-cry-dramatic', imageUrl: 'https://media.giphy.com/media/d2lcHJTG5Tscg/giphy.gif', label: 'Crying Sobbing' },
  { id: 'gif-laugh', imageUrl: 'https://media.giphy.com/media/Z9OGuQyrfHAE8/giphy.gif', label: 'Laughing Hard' },
];

const LOCAL_STICKERS_PREFIX = 'dv_custom_note_stickers_';

function loadSavedGifs(userId?: string): CustomNoteSticker[] {
  if (!userId || typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${LOCAL_STICKERS_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalGifs(userId: string, items: CustomNoteSticker[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`${LOCAL_STICKERS_PREFIX}${userId}`, JSON.stringify(items.slice(0, 60)));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Resolves pasted GIF links including direct image URLs and standard giphy.com page links.
 */
function normalizeGifUrl(rawUrl: string): string | null {
  const clean = rawUrl.trim();
  if (!clean) return null;
  let parsed: URL;
  try {
    parsed = new URL(clean);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  } catch {
    return null;
  }

  // Convert giphy.com/gifs/slug-ID or giphy.com/media/ID/giphy.gif smoothly
  if (parsed.hostname.includes('giphy.com') && !parsed.hostname.startsWith('media')) {
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1] || '';
    const idMatch = last.match(/([a-zA-Z0-9]+)$/);
    if (idMatch?.[1]) {
      return `https://media.giphy.com/media/${idMatch[1]}/giphy.gif`;
    }
  }

  return parsed.toString();
}

interface CommentGifPickerProps {
  onSelectGif: (gifUrl: string) => void;
  onClose: () => void;
}

export default function CommentGifPicker({ onSelectGif, onClose }: CommentGifPickerProps) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [tab, setTab] = useState<'reactions' | 'saved'>('reactions');
  const [searchQuery, setSearchQuery] = useState('');
  const [showUrlBar, setShowUrlBar] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [savedGifs, setSavedGifs] = useState<CustomNoteSticker[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!user?.id) {
      setSavedGifs([]);
      return;
    }
    const fromProfile = Array.isArray(user.customNoteStickers) ? user.customNoteStickers : [];
    const fromLocal = loadSavedGifs(user.id);
    const merged = new Map<string, CustomNoteSticker>();
    [...fromProfile, ...fromLocal].forEach((item) => {
      if (item?.imageUrl && !merged.has(item.imageUrl)) {
        merged.set(item.imageUrl, item);
      }
    });
    setSavedGifs(Array.from(merged.values()));
  }, [user?.id, user?.customNoteStickers]);

  const persistSavedGifs = async (nextItems: CustomNoteSticker[]) => {
    if (!user?.id) return;
    setSavedGifs(nextItems);
    saveLocalGifs(user.id, nextItems);
    if (db && !user.isAnonymous) {
      try {
        await updateDoc(doc(db, 'users', user.id), {
          customNoteStickers: nextItems.slice(0, 60),
        });
      } catch {
        // local cache still keeps imported GIF available
      }
    }
  };

  const handleUploadGifFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id) return;

    if (!file.type.startsWith('image/')) {
      toast({ title: 'Pick a GIF or image file', variant: 'destructive' });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: 'GIF must be under 10 MB', variant: 'destructive' });
      return;
    }

    setIsImporting(true);
    try {
      const uploadedUrl = await uploadToCloudinary(file, 'image');
      const label = file.name.replace(/\.[^/.]+$/, '').slice(0, 24) || 'My GIF';
      const newEntry: CustomNoteSticker = {
        id: `gif-${Date.now()}`,
        imageUrl: uploadedUrl,
        label,
        createdAt: new Date().toISOString(),
      };
      const next = [newEntry, ...savedGifs.filter((s) => s.imageUrl !== uploadedUrl)];
      await persistSavedGifs(next);
      onSelectGif(uploadedUrl);
      toast({ title: 'GIF imported & attached' });
    } catch (err: any) {
      toast({
        title: 'Could not import GIF',
        description: err?.message || 'Please try another GIF.',
        variant: 'destructive',
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleImportUrl = async () => {
    const resolved = normalizeGifUrl(urlInput);
    if (!resolved) {
      toast({
        title: 'Invalid GIF link',
        description: 'Paste a direct GIF link or Giphy URL.',
        variant: 'destructive',
      });
      return;
    }

    const newEntry: CustomNoteSticker = {
      id: `gif-${Date.now()}`,
      imageUrl: resolved,
      label: 'Imported GIF',
      createdAt: new Date().toISOString(),
    };
    if (user?.id) {
      const next = [newEntry, ...savedGifs.filter((s) => s.imageUrl !== resolved)];
      await persistSavedGifs(next);
    }
    setUrlInput('');
    setShowUrlBar(false);
    onSelectGif(resolved);
  };

  const handleDeleteSaved = async (e: React.MouseEvent, id: string, imageUrl: string) => {
    e.stopPropagation();
    const next = savedGifs.filter((item) => item.id !== id && item.imageUrl !== imageUrl);
    await persistSavedGifs(next);
  };

  const filteredReactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return REACTION_GIF_LIBRARY;
    return REACTION_GIF_LIBRARY.filter((g) => g.label.toLowerCase().includes(q));
  }, [searchQuery]);

  const filteredSaved = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return savedGifs;
    return savedGifs.filter((g) => (g.label || 'gif').toLowerCase().includes(q));
  }, [savedGifs, searchQuery]);

  return (
    <div className="mb-2.5 rounded-2xl border border-border/70 bg-popover text-popover-foreground shadow-xl overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-150">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/gif,image/webp,image/png,image/jpeg"
        onChange={handleUploadGifFile}
        className="hidden"
      />

      <div className="px-3 pt-2.5 pb-2 border-b border-border/50 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTab('reactions')}
              className={cn(
                'px-3 py-1 rounded-full text-xs font-medium transition-colors',
                tab === 'reactions'
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              GIFs
            </button>
            <button
              type="button"
              onClick={() => setTab('saved')}
              className={cn(
                'px-3 py-1 rounded-full text-xs font-medium transition-colors',
                tab === 'saved'
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Saved{savedGifs.length > 0 ? ` (${savedGifs.length})` : ''}
            </button>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isImporting}
              onClick={() => fileInputRef.current?.click()}
              className="h-8 px-2.5 rounded-full text-xs gap-1.5 text-muted-foreground hover:text-foreground"
            >
              {isImporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              Upload
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowUrlBar((prev) => !prev)}
              className={cn(
                'h-8 px-2.5 rounded-full text-xs gap-1.5',
                showUrlBar ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Link2 className="h-3.5 w-3.5" />
              URL
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close GIF picker"
              onClick={onClose}
              className="h-8 w-8 rounded-full text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {showUrlBar ? (
          <div className="flex items-center gap-2">
            <Input
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleImportUrl();
                }
              }}
              placeholder="Paste any GIF or Giphy link..."
              className="h-9 rounded-full bg-muted/60 border-border/50 text-xs px-3.5"
            />
            <Button
              type="button"
              size="sm"
              onClick={handleImportUrl}
              disabled={!urlInput.trim()}
              className="h-9 rounded-full px-4 text-xs shrink-0"
            >
              Import
            </Button>
          </div>
        ) : (
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tab === 'saved' ? 'Search saved GIFs...' : 'Search reaction GIFs...'}
              className="h-9 rounded-full bg-muted/60 border-border/50 pl-8 pr-3 text-xs"
            />
          </div>
        )}
      </div>

      <div className="max-h-56 overflow-y-auto p-2.5">
        {tab === 'reactions' ? (
          filteredReactions.length > 0 ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {filteredReactions.map((gif) => (
                <button
                  key={gif.id}
                  type="button"
                  onClick={() => onSelectGif(gif.imageUrl)}
                  className="group relative aspect-square rounded-xl overflow-hidden bg-muted/50 border border-border/40 hover:border-primary/60 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  title={gif.label}
                >
                  <img
                    src={gif.imageUrl}
                    alt={gif.label}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  />
                </button>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center space-y-2">
              <p className="text-xs text-muted-foreground">No matching preset GIFs.</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowUrlBar(true)}
                className="rounded-full text-xs h-8"
              >
                Import GIF from URL or device
              </Button>
            </div>
          )
        ) : filteredSaved.length > 0 ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {filteredSaved.map((gif) => (
              <div
                key={gif.id}
                onClick={() => onSelectGif(gif.imageUrl)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectGif(gif.imageUrl);
                  }
                }}
                className="group relative aspect-square rounded-xl overflow-hidden bg-muted/50 border border-border/40 hover:border-primary/60 transition-all cursor-pointer"
              >
                <img
                  src={gif.imageUrl}
                  alt={gif.label || 'Saved GIF'}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  aria-label="Remove saved GIF"
                  onClick={(e) => handleDeleteSaved(e, gif.id, gif.imageUrl)}
                  className="absolute top-1 right-1 h-6 w-6 rounded-full bg-background/85 text-foreground flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shadow-sm"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-7 px-3 text-center space-y-2.5">
            <Sparkles className="h-6 w-6 mx-auto text-muted-foreground/50" />
            <p className="text-xs text-muted-foreground">
              Upload any GIF from your phone or paste any GIF link to reuse it anytime.
            </p>
            <div className="flex items-center justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-full text-xs h-8 gap-1.5"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload GIF
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowUrlBar(true)}
                className="rounded-full text-xs h-8 gap-1.5"
              >
                <Link2 className="h-3.5 w-3.5" />
                Paste URL
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
