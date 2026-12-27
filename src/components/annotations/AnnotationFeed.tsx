'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { db } from '@/lib/firebase';
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  doc,
  addDoc,
  updateDoc,
  serverTimestamp,
  deleteDoc,
  runTransaction,
} from 'firebase/firestore';
import type { Annotation, Comment as CommentType } from '@/types';
import {
  Loader2,
  Quote,
  BookOpen,
  Lock,
  Globe,
  Copy,
  Check,
  Download,
  Image as ImageIcon,
  MoreHorizontal,
  Trash2,
  MessageCircle,
  Send,
  X,
  Edit3,
  Save,
  Bookmark,
  Search,
  Volume2,
  VolumeX,
  Share2,
  Maximize2,
  Minus,
  Plus,
  Palette,
  Type,
  SlidersHorizontal,
  FolderOpen,
  FileText,
  StickyNote,
  RotateCcw,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Input } from '@/components/ui/input';
import { formatDistanceToNow } from 'date-fns';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import ReactionButton from '../threads/ReactionButton';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { isAppOwner as checkAppOwner } from '@/lib/ownership';

type SortMode = 'newest' | 'oldest' | 'loved' | 'discussed' | 'shortest' | 'longest';
type ViewMode = 'feed' | 'grouped';
type PosterThemeKey = 'paper' | 'highlighter' | 'ink' | 'slate' | 'sage';
type PosterFontKey = 'serif' | 'sans' | 'mono';

const INK_SWATCHES = [
  { hex: '#fde047', label: 'Gold' },
  { hex: '#86efac', label: 'Mint' },
  { hex: '#93c5fd', label: 'Sky' },
  { hex: '#f9a8d4', label: 'Rose' },
  { hex: '#c4b5fd', label: 'Lilac' },
  { hex: '#fdba74', label: 'Peach' },
] as const;

interface PosterTheme {
  key: PosterThemeKey;
  label: string;
  swatch: string;
  bg: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
}

const POSTER_THEMES: Record<PosterThemeKey, PosterTheme> = {
  paper: {
    key: 'paper',
    label: 'Warm Paper',
    swatch: '#faf6ee',
    bg: '#faf6ee',
    surface: '#fffdf9',
    text: '#1f1d1a',
    muted: '#6b655c',
    border: '#e5dccb',
  },
  highlighter: {
    key: 'highlighter',
    label: 'Highlight Ink',
    swatch: '#fde047',
    bg: '#fde047',
    surface: '#fef08a',
    text: '#18181b',
    muted: '#3f3f46',
    border: '#eab308',
  },
  ink: {
    key: 'ink',
    label: 'Midnight Ink',
    swatch: '#111827',
    bg: '#0f172a',
    surface: '#1e293b',
    text: '#f8fafc',
    muted: '#94a3b8',
    border: '#334155',
  },
  slate: {
    key: 'slate',
    label: 'Editorial Slate',
    swatch: '#e2e8f0',
    bg: '#e2e8f0',
    surface: '#f8fafc',
    text: '#0f172a',
    muted: '#475569',
    border: '#cbd5e1',
  },
  sage: {
    key: 'sage',
    label: 'Sage Leaf',
    swatch: '#dce8dc',
    bg: '#dce8dc',
    surface: '#f1f6f1',
    text: '#1c2b1e',
    muted: '#4d6150',
    border: '#b8ceb9',
  },
};

const POSTER_FONTS: Record<PosterFontKey, { label: string; className: string; canvasFont: string }> = {
  serif: {
    label: 'Serif',
    className: 'font-serif italic',
    canvasFont: 'italic 700 {size}px Georgia, "Times New Roman", serif',
  },
  sans: {
    label: 'Sans',
    className: 'font-sans font-semibold',
    canvasFont: '600 {size}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  mono: {
    label: 'Mono',
    className: 'font-mono font-medium',
    canvasFont: '500 {size}px "SFMono-Regular", Consolas, monospace',
  },
};

function getTimestampMs(value: any): number {
  if (!value) return 0;
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value?.toDate === 'function') return value.toDate().getTime();
  if (typeof value?.seconds === 'number') return value.seconds * 1000;
  if (typeof value === 'number') return value;
  const parsed = Date.parse(String(value));
  return Number.isNaN(parsed) ? 0 : parsed;
}

function getSafeColor(color?: string | null): string {
  const trimmed = (color || '').trim();
  return trimmed || '#fde047';
}

function getColorLabel(hex: string): string {
  const lower = hex.toLowerCase();
  if (lower.includes('fde047') || lower.includes('facc15') || lower.includes('fef08a') || lower.includes('yellow')) return 'Gold';
  if (lower.includes('86efac') || lower.includes('4ade80') || lower.includes('green') || lower.includes('mint')) return 'Mint';
  if (lower.includes('93c5fd') || lower.includes('38bdf8') || lower.includes('60a5fa') || lower.includes('blue') || lower.includes('sky')) return 'Sky';
  if (lower.includes('f9a8d4') || lower.includes('fb7185') || lower.includes('fda4af') || lower.includes('pink') || lower.includes('rose')) return 'Rose';
  if (lower.includes('c4b5fd') || lower.includes('d8b4fe') || lower.includes('purple') || lower.includes('violet')) return 'Lilac';
  if (lower.includes('fdba74') || lower.includes('fb923c') || lower.includes('orange') || lower.includes('peach')) return 'Peach';
  return 'Custom';
}

function hasRealStoryLink(annotation: Annotation): boolean {
  return Boolean(annotation.storyId && annotation.storyId !== 'custom' && annotation.chapterId && annotation.chapterId !== 'custom');
}

function formatHighlightAsText(annotation: Annotation): string {
  const lines = [`"${annotation.highlightedText.trim()}"`];
  const meta = [annotation.storyTitle, annotation.chapterTitle].filter(Boolean).join(' · ');
  if (meta) lines.push(`— ${meta}`);
  if (annotation.note?.trim()) lines.push(`Note: ${annotation.note.trim()}`);
  return lines.join('\n');
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 9
): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);

  const consumedWords = lines.join(' ').split(' ').filter(Boolean).length;
  if (consumedWords < words.length && lines.length > 0) {
    lines[lines.length - 1] = `${lines[lines.length - 1].replace(/[.,;:!?]*$/, '')}...`;
  }
  return lines;
}

function HighlightEditorForm({
  initial,
  storySuggestions,
  currentUser,
  onSave,
  onCancel,
  isSaving,
}: {
  initial?: Annotation | null;
  storySuggestions: string[];
  currentUser?: { username?: string; displayName?: string; avatarUrl?: string } | null;
  onSave: (payload: {
    highlightedText: string;
    storyTitle: string;
    chapterTitle: string;
    note: string;
    highlightColor: string;
    visibility: 'public' | 'private';
  }) => Promise<void>;
  onCancel: () => void;
  isSaving: boolean;
}) {
  const [highlightedText, setHighlightedText] = useState(initial?.highlightedText || '');
  const [storyTitle, setStoryTitle] = useState(initial?.storyTitle || '');
  const [chapterTitle, setChapterTitle] = useState(initial?.chapterTitle || '');
  const [note, setNote] = useState(initial?.note || '');
  const [highlightColor, setHighlightColor] = useState(getSafeColor(initial?.highlightColor));
  const [visibility, setVisibility] = useState<'public' | 'private'>(initial?.visibility || 'public');
  const [showNoteField, setShowNoteField] = useState(Boolean(initial?.note));

  const canSubmit = highlightedText.trim().length >= 3 && storyTitle.trim().length >= 1 && !isSaving;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    await onSave({
      highlightedText: highlightedText.trim(),
      storyTitle: storyTitle.trim(),
      chapterTitle: chapterTitle.trim(),
      note: note.trim(),
      highlightColor,
      visibility,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Social Post Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Avatar className="h-9 w-9 border border-border/60 shrink-0">
            <AvatarImage src={currentUser?.avatarUrl} />
            <AvatarFallback className="text-xs font-semibold">
              {(currentUser?.username || 'R').charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground truncate">
              {currentUser?.displayName || currentUser?.username || 'Reader'}
            </p>
            <p className="text-xs text-muted-foreground truncate">
              @{currentUser?.username || 'you'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setVisibility((prev) => (prev === 'public' ? 'private' : 'public'))}
          className={cn(
            'inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-medium border transition-all duration-200 active:scale-95',
            visibility === 'public'
              ? 'bg-primary/10 text-primary border-primary/25 hover:bg-primary/15'
              : 'bg-muted text-muted-foreground border-border hover:text-foreground'
          )}
        >
          {visibility === 'public' ? (
            <>
              <Globe className="h-3.5 w-3.5" />
              <span>Public</span>
            </>
          ) : (
            <>
              <Lock className="h-3.5 w-3.5" />
              <span>Private</span>
            </>
          )}
        </button>
      </div>

      {/* Clean Composer Quote Area */}
      <div className="relative rounded-2xl bg-muted/30 p-3.5 transition-colors focus-within:bg-muted/45">
        <div className="flex items-start gap-2.5">
          <span
            className="mt-1.5 h-2.5 w-2.5 rounded-full shrink-0 transition-transform duration-200"
            style={{ backgroundColor: highlightColor }}
          />
          <Textarea
            value={highlightedText}
            onChange={(e) => setHighlightedText(e.target.value.slice(0, 1000))}
            placeholder="Share a line or quote that stayed with you..."
            className="min-h-[108px] resize-none rounded-none border-0 border-transparent bg-transparent p-0 text-[15px] font-serif leading-relaxed shadow-none focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 placeholder:text-muted-foreground/60"
            required
            autoFocus
            disabled={isSaving}
          />
        </div>
        <div className="mt-2 flex items-center justify-end text-[11px] text-muted-foreground/70 tabular-nums">
          <span>{highlightedText.length}/1000</span>
        </div>
      </div>

      {/* Clean Story & Chapter Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="relative">
          <BookOpen className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            list="highlight-story-suggestions"
            value={storyTitle}
            onChange={(e) => setStoryTitle(e.target.value.slice(0, 120))}
            placeholder="Story or book title *"
            className="h-10 pl-9 rounded-xl bg-muted/25 border-border/50 text-sm focus-visible:ring-1"
            required
            disabled={isSaving}
          />
          {storySuggestions.length > 0 && (
            <datalist id="highlight-story-suggestions">
              {storySuggestions.map((title) => (
                <option key={title} value={title} />
              ))}
            </datalist>
          )}
        </div>
        <Input
          value={chapterTitle}
          onChange={(e) => setChapterTitle(e.target.value.slice(0, 100))}
          placeholder="Chapter (optional)"
          className="h-10 rounded-xl bg-muted/25 border-border/50 text-sm focus-visible:ring-1"
          disabled={isSaving}
        />
      </div>

      {/* Optional Caption / Note */}
      {showNoteField ? (
        <div className="animate-in fade-in slide-in-from-top-1 duration-200">
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 600))}
            placeholder="Add your thoughts or why this line stands out..."
            className="min-h-[68px] resize-none rounded-xl bg-muted/25 border-border/50 text-sm"
            disabled={isSaving}
          />
        </div>
      ) : null}

      {/* Bottom Social Composer Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/40">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5" role="group" aria-label="Highlight ink color">
            {INK_SWATCHES.map((swatch) => {
              const active = highlightColor.toLowerCase() === swatch.hex.toLowerCase();
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  onClick={() => setHighlightColor(swatch.hex)}
                  title={swatch.label}
                  aria-label={`${swatch.label} highlight color`}
                  className={cn(
                    'h-6 w-6 rounded-full flex items-center justify-center transition-all duration-200',
                    active ? 'scale-110 ring-2 ring-foreground/70 ring-offset-2 ring-offset-background' : 'opacity-75 hover:opacity-100 hover:scale-105'
                  )}
                  style={{ backgroundColor: swatch.hex }}
                >
                  {active && <Check className="h-3 w-3 text-zinc-900" />}
                </button>
              );
            })}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setShowNoteField((prev) => !prev)}
            className={cn(
              'h-8 w-8 rounded-full transition-colors',
              showNoteField ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:text-foreground'
            )}
            title={showNoteField ? 'Hide note' : 'Add personal note'}
            aria-label="Toggle personal note"
          >
            <StickyNote className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={isSaving} className="rounded-full px-3.5">
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={!canSubmit} className="rounded-full px-5 gap-1.5 shadow-sm transition-transform active:scale-95">
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {initial ? 'Save' : 'Post'}
          </Button>
        </div>
      </div>
    </form>
  );
}

function HighlightPoster({ annotation }: { annotation: Annotation }) {
  const [copied, setCopied] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [themeKey, setThemeKey] = useState<PosterThemeKey>('paper');
  const [fontKey, setFontKey] = useState<PosterFontKey>('serif');
  const { toast } = useToast();
  const { showIsland } = useDynamicIsland();

  const theme = POSTER_THEMES[themeKey];
  const font = POSTER_FONTS[fontKey];
  const customInk = getSafeColor(annotation.highlightColor);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatHighlightAsText(annotation));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      showIsland({ title: 'Quote copied', type: 'success' });
    } catch {
      toast({ title: 'Could not copy quote', variant: 'destructive' });
    }
  };

  const handleDownloadPng = async () => {
    setIsDownloading(true);
    try {
      const size = 1080;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      const bgColor = themeKey === 'highlighter' ? customInk : theme.bg;
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, size, size);

      const pad = 76;
      const innerW = size - pad * 2;
      const innerH = size - pad * 2;
      ctx.fillStyle = themeKey === 'highlighter' ? '#fef9c3' : theme.surface;
      ctx.fillRect(pad, pad, innerW, innerH);
      ctx.lineWidth = 3;
      ctx.strokeStyle = themeKey === 'highlighter' ? '#18181b' : theme.border;
      ctx.strokeRect(pad, pad, innerW, innerH);

      ctx.fillStyle = customInk;
      ctx.fillRect(pad, pad, innerW, 18);

      ctx.fillStyle = themeKey === 'ink' ? 'rgba(248, 250, 252, 0.14)' : 'rgba(15, 23, 42, 0.12)';
      ctx.font = 'bold 180px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('“', pad + 56, pad + 42);

      const rawText = `“${annotation.highlightedText.trim()}”`;
      const charCount = rawText.length;
      const fontSize = charCount > 280 ? 34 : charCount > 180 ? 40 : charCount > 110 ? 46 : 52;
      const lineHeight = Math.round(fontSize * 1.44);
      ctx.font = font.canvasFont.replace('{size}', String(fontSize));
      ctx.fillStyle = theme.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const lines = wrapCanvasText(ctx, rawText, innerW - 150, 9);
      const totalHeight = lines.length * lineHeight;
      let y = size / 2 - totalHeight / 2 - 22;
      for (const line of lines) {
        ctx.fillText(line, size / 2, y);
        y += lineHeight;
      }

      const dividerY = Math.min(size - pad - 196, y + 28);
      ctx.fillStyle = customInk;
      ctx.fillRect(size / 2 - 48, dividerY, 96, 6);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = theme.text;
      ctx.fillText((annotation.storyTitle || 'Saved Highlight').toUpperCase().slice(0, 48), size / 2, dividerY + 30);

      if (annotation.chapterTitle) {
        ctx.font = '500 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillStyle = theme.muted;
        ctx.fillText(annotation.chapterTitle.slice(0, 56), size / 2, dividerY + 64);
      }

      ctx.font = '600 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = theme.muted;
      ctx.textAlign = 'left';
      if (annotation.authorInfo?.username) {
        ctx.fillText(`@${annotation.authorInfo.username}`, pad + 56, size - pad - 48);
      }
      ctx.textAlign = 'right';
      ctx.fillText('D4RKV3NOM', size - pad - 56, size - pad - 48);

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Could not build image');

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const slug = (annotation.storyTitle || 'highlight').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32);
      link.href = url;
      link.download = `${slug}-quote.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      showIsland({ title: 'Image saved to device', type: 'success' });
    } catch {
      toast({ title: 'Could not save image', description: 'Please try again.', variant: 'destructive' });
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div
        className="relative aspect-square rounded-2xl p-6 flex items-center justify-center border border-border/50"
        style={{ backgroundColor: themeKey === 'highlighter' ? customInk : theme.bg }}
      >
        <div
          className="relative w-full h-full border flex flex-col justify-center text-center px-6 py-8 overflow-hidden rounded-xl"
          style={{
            backgroundColor: themeKey === 'highlighter' ? '#fef9c3' : theme.surface,
            borderColor: themeKey === 'highlighter' ? '#18181b' : theme.border,
            color: theme.text,
          }}
        >
          <div className="absolute inset-x-0 top-0 h-2" style={{ backgroundColor: customInk }} />
          <Quote
            className="absolute top-5 left-5 h-9 w-9 opacity-15 pointer-events-none"
            style={{ color: theme.text }}
          />
          <div className="relative z-10 space-y-4">
            <p
              className={cn(
                'leading-relaxed line-clamp-6',
                font.className,
                annotation.highlightedText.length > 220 ? 'text-sm sm:text-base' : 'text-base sm:text-lg'
              )}
            >
              “{annotation.highlightedText}”
            </p>
            <div className="h-1 w-12 mx-auto" style={{ backgroundColor: customInk }} />
            <div className="space-y-0.5">
              <p className="text-[11px] font-bold uppercase tracking-wider truncate">
                {annotation.storyTitle}
              </p>
              {annotation.chapterTitle && (
                <p className="text-[10px] truncate" style={{ color: theme.muted }}>
                  {annotation.chapterTitle}
                </p>
              )}
            </div>
          </div>
          <div
            className="absolute bottom-3.5 inset-x-5 flex items-center justify-between text-[9px] font-semibold uppercase tracking-widest"
            style={{ color: theme.muted }}
          >
            <span>{annotation.authorInfo?.username ? `@${annotation.authorInfo.username}` : ''}</span>
            <span>D4RKV3NOM</span>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-foreground inline-flex items-center gap-1.5">
            <Palette className="h-3.5 w-3.5 text-muted-foreground" /> Card Theme
          </span>
          <span className="text-muted-foreground">{theme.label}</span>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {(Object.keys(POSTER_THEMES) as PosterThemeKey[]).map((key) => {
            const option = POSTER_THEMES[key];
            const active = themeKey === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setThemeKey(key)}
                title={option.label}
                aria-label={option.label}
                className={cn(
                  'h-9 rounded-xl border flex items-center justify-center transition-all',
                  active ? 'border-foreground ring-2 ring-ring ring-offset-1 ring-offset-background' : 'border-border hover:border-foreground/40'
                )}
                style={{ backgroundColor: key === 'highlighter' ? customInk : option.swatch }}
              >
                {active && (
                  <Check
                    className={cn('h-4 w-4', key === 'ink' ? 'text-white' : 'text-zinc-900')}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold text-foreground inline-flex items-center gap-1.5">
          <Type className="h-3.5 w-3.5 text-muted-foreground" /> Typeface
        </span>
        <div className="inline-flex rounded-xl border border-border bg-muted p-0.5">
          {(Object.keys(POSTER_FONTS) as PosterFontKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFontKey(key)}
              className={cn(
                'px-3 py-1 rounded-lg text-xs font-medium transition-colors',
                fontKey === key
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {POSTER_FONTS[key].label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 pt-1">
        <Button variant="outline" className="h-10 gap-2 rounded-full" onClick={handleCopy}>
          {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Copied' : 'Copy Text'}
        </Button>
        <Button className="h-10 gap-2 rounded-full" onClick={handleDownloadPng} disabled={isDownloading}>
          {isDownloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {isDownloading ? 'Saving...' : 'Download PNG'}
        </Button>
      </div>
    </div>
  );
}

function FocusQuoteContent({
  annotation,
  isOpen,
}: {
  annotation: Annotation;
  isOpen: boolean;
}) {
  const [fontScale, setFontScale] = useState<'md' | 'lg' | 'xl'>('lg');
  const [fontStyle, setFontStyle] = useState<'serif' | 'sans'>('serif');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);

  useEffect(() => {
    setSpeechSupported(typeof window !== 'undefined' && 'speechSynthesis' in window);
  }, []);

  useEffect(() => {
    if (!isOpen && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isOpen]);

  const handleToggleSpeech = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    const text = `${annotation.highlightedText}. From ${annotation.storyTitle || 'a story'}${annotation.note ? `. Note: ${annotation.note}` : ''}.`;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.96;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setIsSpeaking(true);
  };

  const scaleClass =
    fontScale === 'md'
      ? 'text-lg sm:text-xl leading-relaxed'
      : fontScale === 'xl'
        ? 'text-2xl sm:text-3xl leading-snug'
        : 'text-xl sm:text-2xl leading-relaxed';

  const inkColor = getSafeColor(annotation.highlightColor);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: inkColor }}
          />
          <span>{getColorLabel(inkColor)} Highlight</span>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-border bg-muted p-0.5">
            <button
              type="button"
              onClick={() => setFontStyle('serif')}
              className={cn(
                'px-2.5 py-1 rounded-lg text-xs font-serif transition-colors',
                fontStyle === 'serif' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
              )}
            >
              Serif
            </button>
            <button
              type="button"
              onClick={() => setFontStyle('sans')}
              className={cn(
                'px-2.5 py-1 rounded-lg text-xs font-sans transition-colors',
                fontStyle === 'sans' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
              )}
            >
              Sans
            </button>
          </div>

          <div className="inline-flex items-center rounded-xl border border-border bg-muted p-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setFontScale((prev) => (prev === 'xl' ? 'lg' : 'md'))}
              disabled={fontScale === 'md'}
              aria-label="Decrease text size"
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setFontScale((prev) => (prev === 'md' ? 'lg' : 'xl'))}
              disabled={fontScale === 'xl'}
              aria-label="Increase text size"
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>

          {speechSupported && (
            <Button
              type="button"
              variant={isSpeaking ? 'default' : 'outline'}
              size="sm"
              onClick={handleToggleSpeech}
              className="h-8 gap-1.5 rounded-full text-xs"
            >
              {isSpeaking ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              {isSpeaking ? 'Stop' : 'Listen'}
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-2xl bg-muted/35 p-6 sm:p-8 space-y-4">
        <p
          className={cn(
            'text-foreground select-text whitespace-pre-line',
            fontStyle === 'serif' ? 'font-serif italic' : 'font-sans',
            scaleClass
          )}
        >
          “{annotation.highlightedText}”
        </p>

        {annotation.note && (
          <p className="pt-4 border-t border-border/50 text-sm text-muted-foreground leading-relaxed select-text">
            {annotation.note}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground truncate">{annotation.storyTitle}</p>
          <p className="text-xs text-muted-foreground truncate">
            {annotation.chapterTitle || 'Saved quote'}
            {annotation.authorInfo?.username ? ` · @${annotation.authorInfo.username}` : ''}
          </p>
        </div>

        {hasRealStoryLink(annotation) && (
          <Link href={`/stories/${annotation.storyId}/read/${annotation.chapterId}`}>
            <Button size="sm" className="gap-2 rounded-full">
              <BookOpen className="h-4 w-4" /> Read Chapter
            </Button>
          </Link>
        )}
      </div>
    </div>
  );
}

function AnnotationCommentItem({
  comment,
  onUpdate,
  onDelete,
}: {
  comment: CommentType;
  onUpdate: (id: string, content: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const { user } = useAuth();
  const [isEditing, setIsEditing] = useState(false);
  const [editedContent, setEditedContent] = useState(comment.content);
  const [isSaving, setIsSaving] = useState(false);
  const { showIsland } = useDynamicIsland();

  const isOwner = user?.id === comment.user.id;
  const isAppOwner = checkAppOwner(user);
  const canManage = isOwner || isAppOwner;

  const handleSave = () => {
    if (!editedContent.trim() || editedContent === comment.content) {
      setIsEditing(false);
      return;
    }
    setIsSaving(true);
    onUpdate(comment.id, editedContent.trim())
      .then(() => {
        setIsEditing(false);
        showIsland({ title: 'Reply updated', type: 'success' });
      })
      .finally(() => setIsSaving(false));
  };

  return (
    <AlertDialog>
      <div className="flex gap-3 group">
        <Link href={`/profile/${comment.user.id}`} className="flex-shrink-0">
          <Avatar className="h-8 w-8 border border-border">
            <AvatarImage src={comment.user.avatarUrl} />
            <AvatarFallback>{(comment.user.username || 'U').charAt(0).toUpperCase()}</AvatarFallback>
          </Avatar>
        </Link>
        <div className="flex-1 min-w-0">
          <div className="rounded-2xl bg-muted/40 px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-2 mb-1">
              <Link
                href={`/profile/${comment.user.id}`}
                className="font-semibold text-xs text-foreground hover:text-primary truncate"
              >
                @{comment.user.username}
              </Link>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                  {comment.timestamp?.toDate
                    ? formatDistanceToNow(comment.timestamp.toDate(), { addSuffix: true })
                    : 'Just now'}
                </span>
                {canManage && !isEditing && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-muted-foreground hover:text-foreground"
                        aria-label="Reply options"
                      >
                        <MoreHorizontal className="h-3.5 w-3.5" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setIsEditing(true)} className="gap-2 text-xs">
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={(e) => e.preventDefault()}
                        className="text-destructive focus:bg-destructive/10 focus:text-destructive text-xs"
                      >
                        <AlertDialogTrigger asChild>
                          <div className="flex items-center w-full gap-2">
                            <Trash2 className="h-3.5 w-3.5" /> Delete
                          </div>
                        </AlertDialogTrigger>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            </div>

            {isEditing ? (
              <div className="space-y-2 mt-1.5">
                <Textarea
                  value={editedContent}
                  onChange={(e) => setEditedContent(e.target.value)}
                  className="min-h-[60px] text-sm bg-background border-border"
                  disabled={isSaving}
                />
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setIsEditing(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" onClick={handleSave} disabled={isSaving || !editedContent.trim()} className="gap-1.5">
                    {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    Save
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-foreground/90 whitespace-pre-line leading-relaxed select-text">
                {comment.content}
              </p>
            )}
          </div>
        </div>

        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this reply?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes your reply from this highlight.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => onDelete(comment.id)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </div>
    </AlertDialog>
  );
}

function AnnotationComments({ annotationId }: { annotationId: string }) {
  const { user } = useAuth();
  const [comments, setComments] = useState<CommentType[]>([]);
  const [newComment, setNewComment] = useState('');
  const [isPosting, setIsPosting] = useState(false);
  const { showIsland } = useDynamicIsland();

  useEffect(() => {
    const activeDb = db;
    if (!activeDb) return;
    const q = query(
      collection(activeDb, 'annotations', annotationId, 'comments'),
      orderBy('timestamp', 'asc'),
      limit(80)
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setComments(snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as CommentType)));
      },
      () => {
        setComments([]);
      }
    );
    return () => unsubscribe();
  }, [annotationId]);

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const activeDb = db;
    if (!activeDb || !user || !newComment.trim()) return;

    setIsPosting(true);
    const commentData = {
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        avatarUrl: user.avatarUrl || '',
      },
      content: newComment.trim(),
      timestamp: serverTimestamp(),
    };

    const annoRef = doc(activeDb, 'annotations', annotationId);
    const commentsRef = collection(annoRef, 'comments');

    runTransaction(activeDb, async (transaction) => {
      const annoDoc = await transaction.get(annoRef);
      if (!annoDoc.exists()) throw new Error('Highlight not found');
      const newCount = (annoDoc.data().commentsCount || 0) + 1;
      transaction.update(annoRef, { commentsCount: newCount });
      transaction.set(doc(commentsRef), commentData);
    })
      .then(() => {
        setNewComment('');
        showIsland({ title: 'Reply posted', type: 'success' });
      })
      .catch(async () => {
        const permissionError = new FirestorePermissionError({
          path: `annotations/${annotationId}/comments`,
          operation: 'create',
          requestResourceData: commentData,
        } satisfies SecurityRuleContext);
        errorEmitter.emit('permission-error', permissionError);
      })
      .finally(() => setIsPosting(false));
  };

  const handleUpdateComment = async (commentId: string, content: string) => {
    const activeDb = db;
    if (!activeDb) return;
    const commentRef = doc(activeDb, 'annotations', annotationId, 'comments', commentId);
    await updateDoc(commentRef, { content, updatedAt: serverTimestamp() }).catch(async () => {
      const permissionError = new FirestorePermissionError({
        path: commentRef.path,
        operation: 'update',
        requestResourceData: { content },
      } satisfies SecurityRuleContext);
      errorEmitter.emit('permission-error', permissionError);
    });
  };

  const handleDeleteComment = async (commentId: string) => {
    const activeDb = db;
    if (!activeDb) return;
    const annoRef = doc(activeDb, 'annotations', annotationId);
    const commentRef = doc(activeDb, 'annotations', annotationId, 'comments', commentId);

    await runTransaction(activeDb, async (transaction) => {
      const annoDoc = await transaction.get(annoRef);
      if (!annoDoc.exists()) throw new Error('Highlight not found');
      const newCount = Math.max(0, (annoDoc.data().commentsCount || 0) - 1);
      transaction.update(annoRef, { commentsCount: newCount });
      transaction.delete(commentRef);
    })
      .then(() => showIsland({ title: 'Reply deleted', type: 'info' }))
      .catch(async () => {
        const permissionError = new FirestorePermissionError({
          path: commentRef.path,
          operation: 'delete',
        } satisfies SecurityRuleContext);
        errorEmitter.emit('permission-error', permissionError);
      });
  };

  return (
    <div className="flex flex-col h-[50vh] min-w-0">
      <ScrollArea className="flex-1 pr-2 sm:pr-3">
        <div className="space-y-3">
          {comments.map((comment) => (
            <AnnotationCommentItem
              key={comment.id}
              comment={comment}
              onUpdate={handleUpdateComment}
              onDelete={handleDeleteComment}
            />
          ))}
          {comments.length === 0 && (
            <div className="text-center py-14 text-muted-foreground">
              <MessageCircle className="h-9 w-9 mx-auto mb-2.5 opacity-40" />
              <p className="text-sm font-medium">No replies yet</p>
              <p className="text-xs mt-1">Share what this line means to you.</p>
            </div>
          )}
        </div>
      </ScrollArea>

      <div className="mt-4 pt-4 border-t border-border">
        {user ? (
          <form onSubmit={handlePostComment} className="flex gap-2.5 items-center">
            <Avatar className="h-9 w-9 border border-border shrink-0">
              <AvatarImage src={user.avatarUrl} />
              <AvatarFallback>{(user.username || 'U').charAt(0).toUpperCase()}</AvatarFallback>
            </Avatar>
            <Input
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              placeholder="Write a reply..."
              className="bg-background border-border h-10 text-sm rounded-full px-4"
              disabled={isPosting}
            />
            <Button
              type="submit"
              size="icon"
              disabled={isPosting || !newComment.trim()}
              className="h-10 w-10 rounded-full shrink-0"
              aria-label="Send reply"
            >
              {isPosting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </form>
        ) : (
          <div className="text-center py-3 rounded-xl border border-dashed border-border bg-muted/30">
            <p className="text-xs font-medium text-muted-foreground">Sign in to join the conversation</p>
          </div>
        )}
      </div>
    </div>
  );
}

function AnnotationCard({
  annotation,
  isOwnArchive,
  isBookmarked,
  onToggleBookmark,
  onEditFull,
}: {
  annotation: Annotation;
  isOwnArchive: boolean;
  isBookmarked: boolean;
  onToggleBookmark: (id: string) => void;
  onEditFull: (annotation: Annotation) => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { showIsland } = useDynamicIsland();
  const [isPosterOpen, setIsPosterOpen] = useState(false);
  const [isFocusOpen, setIsFocusOpen] = useState(false);
  const [isCommentsOpen, setIsCommentsOpen] = useState(false);
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(annotation.note || '');
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [isSharingToFeed, setIsSharingToFeed] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  const inkColor = getSafeColor(annotation.highlightColor);
  const canLinkStory = hasRealStoryLink(annotation);
  const authorId = annotation.authorInfo?.id || annotation.userId;
  const authorDisplay = annotation.authorInfo?.displayName || annotation.authorInfo?.username || 'Reader';
  const authorHandle = annotation.authorInfo?.username || 'reader';

  useEffect(() => {
    setNoteDraft(annotation.note || '');
  }, [annotation.note]);

  const timeAgo = useMemo(() => {
    const ms = getTimestampMs(annotation.timestamp);
    if (!ms) return '';
    try {
      return formatDistanceToNow(new Date(ms), { addSuffix: true });
    } catch {
      return '';
    }
  }, [annotation.timestamp]);

  const handleCopyQuote = async () => {
    try {
      await navigator.clipboard.writeText(formatHighlightAsText(annotation));
      showIsland({ title: 'Quote copied', type: 'success' });
    } catch {
      toast({ title: 'Could not copy quote', variant: 'destructive' });
    }
  };

  const handleToggleVisibility = async () => {
    const activeDb = db;
    if (!activeDb || !isOwnArchive) return;
    const newVisibility = annotation.visibility === 'public' ? 'private' : 'public';
    const annoRef = doc(activeDb, 'annotations', annotation.id);
    updateDoc(annoRef, { visibility: newVisibility })
      .then(() => {
        showIsland({
          title: newVisibility === 'public' ? 'Shared with community' : 'Set to private',
          type: 'info',
        });
      })
      .catch(async () => {
        const permissionError = new FirestorePermissionError({
          path: annoRef.path,
          operation: 'update',
          requestResourceData: { visibility: newVisibility },
        } satisfies SecurityRuleContext);
        errorEmitter.emit('permission-error', permissionError);
      });
  };

  const handleSaveNote = async () => {
    const activeDb = db;
    if (!activeDb || !isOwnArchive) return;
    setIsSavingNote(true);
    const cleaned = noteDraft.trim();
    const annoRef = doc(activeDb, 'annotations', annotation.id);
    try {
      await updateDoc(annoRef, { note: cleaned });
      setIsEditingNote(false);
      showIsland({ title: cleaned ? 'Note saved' : 'Note removed', type: 'success' });
    } catch {
      const permissionError = new FirestorePermissionError({
        path: annoRef.path,
        operation: 'update',
        requestResourceData: { note: cleaned },
      } satisfies SecurityRuleContext);
      errorEmitter.emit('permission-error', permissionError);
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleDelete = async () => {
    const activeDb = db;
    if (!activeDb || !isOwnArchive) return;
    const annoRef = doc(activeDb, 'annotations', annotation.id);
    deleteDoc(annoRef)
      .then(() => {
        setIsDeleteOpen(false);
        showIsland({ title: 'Highlight deleted', type: 'info' });
      })
      .catch(async () => {
        const permissionError = new FirestorePermissionError({
          path: annoRef.path,
          operation: 'delete',
        } satisfies SecurityRuleContext);
        errorEmitter.emit('permission-error', permissionError);
      });
  };

  const handleShareToFeed = async () => {
    const activeDb = db;
    if (!activeDb || !user) {
      toast({ title: 'Sign in first', description: 'Sign in to share this quote to the feed.' });
      return;
    }
    if (isSharingToFeed) return;
    setIsSharingToFeed(true);
    try {
      const quoteBody = annotation.note
        ? `“${annotation.highlightedText}”\n\n— ${annotation.storyTitle}\n\n${annotation.note}`
        : `“${annotation.highlightedText}”\n\n— ${annotation.storyTitle}`;

      const payload: Record<string, any> = {
        author: {
          id: user.id,
          username: user.username,
          displayName: user.displayName || user.username,
          avatarUrl: user.avatarUrl || '',
        },
        content: quoteBody.slice(0, 1000),
        type: 'original',
        reactionsCount: 0,
        commentsCount: 0,
        repostCount: 0,
        isPinned: false,
        isHidden: false,
        timestamp: serverTimestamp(),
      };
      if (canLinkStory) {
        payload.storyId = annotation.storyId;
        payload.storyTitle = annotation.storyTitle;
      }

      await addDoc(collection(activeDb, 'feedPosts'), payload);
      showIsland({ title: 'Shared to feed', type: 'success' });
    } catch {
      toast({
        title: 'Could not share',
        description: 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSharingToFeed(false);
    }
  };

  return (
    <article
      className="group relative rounded-2xl border border-border/45 bg-card/75 px-4 py-4 sm:px-5 sm:py-4 transition-all duration-200 hover:border-border/80 hover:bg-card/90 shadow-sm"
      style={{
        backdropFilter: 'blur(18px) saturate(145%)',
        WebkitBackdropFilter: 'blur(18px) saturate(145%)',
      }}
    >
      <div className="flex gap-3 sm:gap-3.5 min-w-0">
        {/* Author Avatar Column (X / Threads feel) */}
        <Link href={`/profile/${authorId}`} className="shrink-0 pt-0.5">
          <Avatar className="h-10 w-10 border border-border/50 transition-transform duration-200 group-hover:scale-[1.03]">
            <AvatarImage src={annotation.authorInfo?.avatarUrl} alt={authorHandle} />
            <AvatarFallback className="text-xs font-semibold">
              {authorDisplay.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
        </Link>

        {/* Main Social Post Content */}
        <div className="flex-1 min-w-0 space-y-2">
          {/* Author + Metadata Header Row */}
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap text-sm leading-tight">
                <Link
                  href={`/profile/${authorId}`}
                  className="font-semibold text-foreground hover:underline truncate max-w-[160px] sm:max-w-[220px]"
                >
                  {authorDisplay}
                </Link>
                <span className="text-xs text-muted-foreground truncate">@{authorHandle}</span>
                {timeAgo && (
                  <>
                    <span className="text-xs text-muted-foreground/60" aria-hidden="true">·</span>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">{timeAgo}</span>
                  </>
                )}
              </div>

              {/* Unboxed Story Attribution Line */}
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground min-w-0">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: inkColor }}
                  title={`${getColorLabel(inkColor)} highlight`}
                />
                {canLinkStory ? (
                  <Link
                    href={`/stories/${annotation.storyId}/read/${annotation.chapterId}`}
                    className="truncate hover:text-primary transition-colors"
                  >
                    {annotation.storyTitle}
                    {annotation.chapterTitle ? ` · ${annotation.chapterTitle}` : ''}
                  </Link>
                ) : (
                  <span className="truncate">
                    {annotation.storyTitle}
                    {annotation.chapterTitle ? ` · ${annotation.chapterTitle}` : ''}
                  </span>
                )}
              </div>
            </div>

            {/* Minimal Top-Right Controls */}
            <div className="flex items-center gap-0.5 shrink-0 -mr-1.5 -mt-1">
              {isOwnArchive && annotation.visibility === 'private' && (
                <button
                  type="button"
                  onClick={handleToggleVisibility}
                  className="h-8 w-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                  title="Private highlight — tap to make public"
                  aria-label="Private highlight"
                >
                  <Lock className="h-3.5 w-3.5" />
                </button>
              )}

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-full text-muted-foreground hover:text-foreground"
                    aria-label="More options"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onClick={() => setIsFocusOpen(true)} className="gap-2 text-xs">
                    <Maximize2 className="h-3.5 w-3.5" /> Focus &amp; Listen
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setIsPosterOpen(true)} className="gap-2 text-xs">
                    <ImageIcon className="h-3.5 w-3.5" /> Create Quote Image
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleCopyQuote} className="gap-2 text-xs">
                    <Copy className="h-3.5 w-3.5" /> Copy Quote
                  </DropdownMenuItem>
                  {canLinkStory && (
                    <DropdownMenuItem asChild className="gap-2 text-xs">
                      <Link href={`/stories/${annotation.storyId}/read/${annotation.chapterId}`}>
                        <BookOpen className="h-3.5 w-3.5" /> Open Chapter
                      </Link>
                    </DropdownMenuItem>
                  )}
                  {isOwnArchive && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => onEditFull(annotation)} className="gap-2 text-xs">
                        <Edit3 className="h-3.5 w-3.5" /> Edit Highlight
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setIsEditingNote(true)} className="gap-2 text-xs">
                        <StickyNote className="h-3.5 w-3.5" /> {annotation.note ? 'Edit Note' : 'Add Note'}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={handleToggleVisibility} className="gap-2 text-xs">
                        {annotation.visibility === 'public' ? (
                          <>
                            <Lock className="h-3.5 w-3.5" /> Make Private
                          </>
                        ) : (
                          <>
                            <Globe className="h-3.5 w-3.5" /> Make Public
                          </>
                        )}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => setIsDeleteOpen(true)}
                        className="gap-2 text-xs text-destructive focus:text-destructive focus:bg-destructive/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {/* Minimal Editorial Quote Body (zero boxy containers) */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setIsFocusOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setIsFocusOpen(true);
              }
            }}
            className="cursor-pointer rounded-xl py-1 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <p className="font-serif text-[15.5px] sm:text-base leading-relaxed text-foreground select-text">
              <span
                className="font-bold mr-1"
                style={{ color: inkColor }}
                aria-hidden="true"
              >
                “
              </span>
              {annotation.highlightedText}
              <span
                className="font-bold ml-0.5"
                style={{ color: inkColor }}
                aria-hidden="true"
              >
                ”
              </span>
            </p>
          </div>

          {/* Reader Note / Caption */}
          {isEditingNote ? (
            <div className="rounded-xl bg-muted/40 p-2.5 space-y-2 animate-in fade-in duration-150">
              <Textarea
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Write a personal note..."
                className="min-h-[60px] text-sm bg-background border-border resize-none rounded-lg"
                disabled={isSavingNote}
              />
              <div className="flex justify-end gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs px-3 rounded-full"
                  onClick={() => {
                    setNoteDraft(annotation.note || '');
                    setIsEditingNote(false);
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="h-7 text-xs px-3.5 rounded-full gap-1"
                  onClick={handleSaveNote}
                  disabled={isSavingNote}
                >
                  {isSavingNote ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                  Save
                </Button>
              </div>
            </div>
          ) : annotation.note ? (
            <p className="text-[13.5px] text-muted-foreground leading-relaxed select-text">
              {annotation.note}
            </p>
          ) : null}

          {/* Clean Social Footer Row (4 balanced icon actions) */}
          <div className="pt-1 -ml-2 flex items-center justify-between max-w-sm">
            <ReactionButton
              postId={annotation.id}
              authorId={annotation.userId}
              parentCollection="annotations"
              initialReactionsCount={annotation.reactionsCount || 0}
              reactionCounts={annotation.reactionCounts}
              compact
            />

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setIsCommentsOpen(true)}
              className="h-9 px-2.5 rounded-full gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              aria-label="Replies"
            >
              <MessageCircle className="h-4 w-4" />
              <span className="tabular-nums">{annotation.commentsCount || 0}</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onToggleBookmark(annotation.id)}
              className={cn(
                'h-9 w-9 rounded-full transition-transform active:scale-90',
                isBookmarked ? 'text-amber-500 hover:text-amber-600' : 'text-muted-foreground hover:text-foreground'
              )}
              title={isBookmarked ? 'Remove from Saved' : 'Save highlight'}
              aria-label={isBookmarked ? 'Remove from Saved' : 'Save highlight'}
            >
              <Bookmark className={cn('h-4 w-4', isBookmarked && 'fill-current')} />
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground transition-transform active:scale-90"
              title="Share to Threads"
              aria-label="Share to Threads"
              onClick={handleShareToFeed}
              disabled={isSharingToFeed}
            >
              {isSharingToFeed ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      </div>

      {/* Replies Dialog */}
      <Dialog open={isCommentsOpen} onOpenChange={setIsCommentsOpen}>
        <DialogContent className="sm:max-w-lg bg-background border-border rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl">Replies</DialogTitle>
            <DialogDescription className="text-xs truncate">
              {annotation.storyTitle}
            </DialogDescription>
          </DialogHeader>
          <AnnotationComments annotationId={annotation.id} />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" size="sm" className="rounded-full">Close</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Focus Reading Dialog */}
      <Dialog open={isFocusOpen} onOpenChange={setIsFocusOpen}>
        <DialogContent className="sm:max-w-xl bg-background border-border rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl">Focus Reading</DialogTitle>
            <DialogDescription className="text-xs">
              Adjust text size, typeface, or listen aloud
            </DialogDescription>
          </DialogHeader>
          <FocusQuoteContent annotation={annotation} isOpen={isFocusOpen} />
        </DialogContent>
      </Dialog>

      {/* Quote Card Studio Dialog */}
      <Dialog open={isPosterOpen} onOpenChange={setIsPosterOpen}>
        <DialogContent className="sm:max-w-md bg-background border-border rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl">Quote Card Studio</DialogTitle>
            <DialogDescription className="text-xs">
              Choose a theme and typeface, then download a shareable PNG
            </DialogDescription>
          </DialogHeader>
          <HighlightPoster annotation={annotation} />
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this highlight?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the quote and its note from your collection.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full">Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}

export default function AnnotationFeed() {
  const { user, loading } = useAuth();
  const { toast } = useToast();
  const { showIsland } = useDynamicIsland();

  const [myAnnotations, setMyAnnotations] = useState<Annotation[]>([]);
  const [communityAnnotations, setCommunityAnnotations] = useState<Annotation[]>([]);
  const [activeTab, setActiveTab] = useState<'community' | 'mine' | 'saved'>('community');
  const [isLoadingCommunity, setIsLoadingCommunity] = useState(true);
  const [isLoadingMine, setIsLoadingMine] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  // Compact icon-driven controls
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedColor, setSelectedColor] = useState<string>('all');
  const [selectedStory, setSelectedStory] = useState<string>('all');
  const [onlyWithNotes, setOnlyWithNotes] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [viewMode, setViewMode] = useState<ViewMode>('feed');
  const [collapsedStories, setCollapsedStories] = useState<Record<string, boolean>>({});
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Composer modal (create or edit)
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingAnnotation, setEditingAnnotation] = useState<Annotation | null>(null);
  const [isSavingEditor, setIsSavingEditor] = useState(false);

  // Saved Highlights (localStorage per user)
  const storageKey = `dv_saved_highlights_${user?.id || 'guest'}`;
  const [savedIds, setSavedIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedIds(parsed);
      } else {
        setSavedIds([]);
      }
    } catch {
      setSavedIds([]);
    }
  }, [storageKey]);

  const toggleBookmark = useCallback(
    (id: string) => {
      setSavedIds((prev) => {
        const exists = prev.includes(id);
        const next = exists ? prev.filter((item) => item !== id) : [id, ...prev];
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        showIsland({
          title: exists ? 'Removed from Saved' : 'Saved to highlights',
          type: exists ? 'info' : 'success',
        });
        return next;
      });
    },
    [storageKey, showIsland]
  );

  // Community highlights (capped + automatic fallback if composite index is not deployed yet)
  useEffect(() => {
    const activeDb = db;
    if (!activeDb) {
      setIsLoadingCommunity(false);
      return;
    }
    setIsLoadingCommunity(true);
    setLoadError(null);

    let fallbackUnsub: (() => void) | null = null;
    const primaryQuery = query(
      collection(activeDb, 'annotations'),
      where('visibility', '==', 'public'),
      orderBy('timestamp', 'desc'),
      limit(50)
    );

    const handleSnapshot = (snapshot: { docs: Array<{ id: string; data: () => unknown }> }) => {
      const list = snapshot.docs
        .map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) } as Annotation))
        .sort((a, b) => getTimestampMs(b.timestamp) - getTimestampMs(a.timestamp));
      setCommunityAnnotations(list);
      setIsLoadingCommunity(false);
    };

    const unsubscribe = onSnapshot(
      primaryQuery,
      handleSnapshot,
      () => {
        const fallbackQuery = query(
          collection(activeDb, 'annotations'),
          where('visibility', '==', 'public'),
          limit(50)
        );
        fallbackUnsub = onSnapshot(
          fallbackQuery,
          handleSnapshot,
          () => {
            setLoadError('Could not load highlights right now.');
            setIsLoadingCommunity(false);
          }
        );
      }
    );

    return () => {
      unsubscribe();
      if (fallbackUnsub) fallbackUnsub();
    };
  }, [retryToken]);

  // Own highlights (capped + automatic fallback if composite index is not deployed yet)
  useEffect(() => {
    const activeDb = db;
    if (!activeDb || !user) {
      setMyAnnotations([]);
      setIsLoadingMine(false);
      return;
    }
    setIsLoadingMine(true);

    let fallbackUnsub: (() => void) | null = null;
    const myQuery = query(
      collection(activeDb, 'annotations'),
      where('userId', '==', user.id),
      orderBy('timestamp', 'desc'),
      limit(60)
    );

    const handleSnapshot = (snapshot: { docs: Array<{ id: string; data: () => unknown }> }) => {
      const list = snapshot.docs
        .map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) } as Annotation))
        .sort((a, b) => getTimestampMs(b.timestamp) - getTimestampMs(a.timestamp));
      setMyAnnotations(list);
      setIsLoadingMine(false);
    };

    const unsubscribe = onSnapshot(
      myQuery,
      handleSnapshot,
      () => {
        const fallbackQuery = query(
          collection(activeDb, 'annotations'),
          where('userId', '==', user.id),
          limit(60)
        );
        fallbackUnsub = onSnapshot(
          fallbackQuery,
          handleSnapshot,
          () => {
            setMyAnnotations([]);
            setIsLoadingMine(false);
          }
        );
      }
    );

    return () => {
      unsubscribe();
      if (fallbackUnsub) fallbackUnsub();
    };
  }, [user?.id, retryToken]);

  const allAnnotations = useMemo(() => {
    const map = new Map<string, Annotation>();
    for (const item of communityAnnotations) map.set(item.id, item);
    for (const item of myAnnotations) map.set(item.id, item);
    return Array.from(map.values()).sort(
      (a, b) => getTimestampMs(b.timestamp) - getTimestampMs(a.timestamp)
    );
  }, [communityAnnotations, myAnnotations]);

  const savedAnnotations = useMemo(() => {
    if (savedIds.length === 0) return [];
    const lookup = new Map(allAnnotations.map((a) => [a.id, a]));
    return savedIds.map((id) => lookup.get(id)).filter(Boolean) as Annotation[];
  }, [allAnnotations, savedIds]);

  const sourceList = useMemo(() => {
    if (activeTab === 'mine') return myAnnotations;
    if (activeTab === 'saved') return savedAnnotations;
    return communityAnnotations;
  }, [activeTab, communityAnnotations, myAnnotations, savedAnnotations]);

  const availableColors = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of sourceList) {
      const color = getSafeColor(item.highlightColor).toLowerCase();
      counts.set(color, (counts.get(color) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([color, count]) => ({ color, count, label: getColorLabel(color) }));
  }, [sourceList]);

  const availableStories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of sourceList) {
      const title = (item.storyTitle || '').trim();
      if (title) counts.set(title, (counts.get(title) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([title, count]) => ({ title, count }));
  }, [sourceList]);

  const storySuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const item of allAnnotations) {
      if (item.storyTitle?.trim()) set.add(item.storyTitle.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allAnnotations]);

  const filteredAnnotations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = sourceList.filter((item) => {
      if (selectedColor !== 'all' && getSafeColor(item.highlightColor).toLowerCase() !== selectedColor) {
        return false;
      }
      if (selectedStory !== 'all' && (item.storyTitle || '').trim() !== selectedStory) {
        return false;
      }
      if (onlyWithNotes && !item.note?.trim()) {
        return false;
      }
      if (!q) return true;
      const hay = [
        item.highlightedText,
        item.storyTitle,
        item.chapterTitle,
        item.note || '',
        item.authorInfo?.username || '',
        item.authorInfo?.displayName || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    const sorted = [...filtered];
    switch (sortMode) {
      case 'oldest':
        sorted.sort((a, b) => getTimestampMs(a.timestamp) - getTimestampMs(b.timestamp));
        break;
      case 'loved':
        sorted.sort((a, b) => (b.reactionsCount || 0) - (a.reactionsCount || 0));
        break;
      case 'discussed':
        sorted.sort((a, b) => (b.commentsCount || 0) - (a.commentsCount || 0));
        break;
      case 'shortest':
        sorted.sort((a, b) => (a.highlightedText?.length || 0) - (b.highlightedText?.length || 0));
        break;
      case 'longest':
        sorted.sort((a, b) => (b.highlightedText?.length || 0) - (a.highlightedText?.length || 0));
        break;
      default:
        sorted.sort((a, b) => getTimestampMs(b.timestamp) - getTimestampMs(a.timestamp));
        break;
    }
    return sorted;
  }, [sourceList, searchQuery, selectedColor, selectedStory, onlyWithNotes, sortMode]);

  const groupedByStory = useMemo(() => {
    const groups = new Map<string, Annotation[]>();
    for (const item of filteredAnnotations) {
      const key = (item.storyTitle || 'Untitled Story').trim();
      const existing = groups.get(key) || [];
      existing.push(item);
      groups.set(key, existing);
    }
    return Array.from(groups.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [filteredAnnotations]);

  const activeFiltersCount =
    (searchQuery.trim() ? 1 : 0) +
    (selectedColor !== 'all' ? 1 : 0) +
    (selectedStory !== 'all' ? 1 : 0) +
    (onlyWithNotes ? 1 : 0) +
    (sortMode !== 'newest' ? 1 : 0) +
    (viewMode !== 'feed' ? 1 : 0);

  const clearAllFilters = () => {
    setSearchQuery('');
    setSelectedColor('all');
    setSelectedStory('all');
    setOnlyWithNotes(false);
    setSortMode('newest');
    setViewMode('feed');
  };

  const handleToggleSearch = () => {
    if (isSearchOpen) {
      setSearchQuery('');
      setIsSearchOpen(false);
    } else {
      setIsSearchOpen(true);
      setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  };

  const openCreateModal = () => {
    if (!user) {
      toast({ title: 'Sign in first', description: 'Sign in to post your own highlights.' });
      return;
    }
    setEditingAnnotation(null);
    setIsEditorOpen(true);
  };

  const openEditModal = (annotation: Annotation) => {
    setEditingAnnotation(annotation);
    setIsEditorOpen(true);
  };

  const handleSaveEditor = async (payload: {
    highlightedText: string;
    storyTitle: string;
    chapterTitle: string;
    note: string;
    highlightColor: string;
    visibility: 'public' | 'private';
  }) => {
    const activeDb = db;
    if (!activeDb || !user) return;
    setIsSavingEditor(true);
    try {
      if (editingAnnotation) {
        const annoRef = doc(activeDb, 'annotations', editingAnnotation.id);
        await updateDoc(annoRef, {
          highlightedText: payload.highlightedText,
          storyTitle: payload.storyTitle,
          chapterTitle: payload.chapterTitle,
          note: payload.note,
          highlightColor: payload.highlightColor,
          visibility: payload.visibility,
        });
        showIsland({ title: 'Highlight updated', type: 'success' });
      } else {
        await addDoc(collection(activeDb, 'annotations'), {
          userId: user.id,
          authorInfo: {
            id: user.id,
            username: user.username,
            displayName: user.displayName || user.username,
            avatarUrl: user.avatarUrl || '',
          },
          storyId: 'custom',
          chapterId: 'custom',
          storyTitle: payload.storyTitle,
          chapterTitle: payload.chapterTitle,
          highlightedText: payload.highlightedText,
          highlightColor: payload.highlightColor,
          note: payload.note,
          visibility: payload.visibility,
          reactionsCount: 0,
          commentsCount: 0,
          timestamp: serverTimestamp(),
        });
        showIsland({ title: 'Highlight posted', type: 'success' });
        if (payload.visibility === 'private') {
          setActiveTab('mine');
        }
      }
      setIsEditorOpen(false);
      setEditingAnnotation(null);
    } catch {
      toast({
        title: 'Could not save highlight',
        description: 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSavingEditor(false);
    }
  };

  const handleExport = async (format: 'md' | 'txt' | 'copy') => {
    if (filteredAnnotations.length === 0) {
      toast({ title: 'Nothing to export', description: 'There are no highlights in this view yet.' });
      return;
    }

    const headerTitle =
      activeTab === 'mine' ? 'My Highlights' : activeTab === 'saved' ? 'Saved Highlights' : 'Community Highlights';

    const content =
      format === 'md'
        ? `# ${headerTitle}\n\n` +
          filteredAnnotations
            .map((a) => {
              const meta = [a.storyTitle, a.chapterTitle].filter(Boolean).join(' — ');
              const note = a.note?.trim() ? `\n> **Note:** ${a.note.trim()}\n` : '';
              return `> “${a.highlightedText.trim()}”\n\n**${meta}**${note}\n---\n`;
            })
            .join('\n')
        : `${headerTitle}\n${'='.repeat(headerTitle.length)}\n\n` +
          filteredAnnotations.map((a) => formatHighlightAsText(a)).join('\n\n---\n\n');

    if (format === 'copy') {
      try {
        await navigator.clipboard.writeText(content);
        showIsland({ title: `Copied ${filteredAnnotations.length} highlights`, type: 'success' });
      } catch {
        toast({ title: 'Could not copy highlights', variant: 'destructive' });
      }
      return;
    }

    const blob = new Blob([content], {
      type: format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `highlights-${activeTab}.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showIsland({ title: `Exported ${filteredAnnotations.length} highlights`, type: 'success' });
  };

  const renderCollection = (list: Annotation[], emptyNode: React.ReactNode) => {
    if (list.length === 0) return emptyNode;

    if (viewMode === 'grouped') {
      return (
        <div className="space-y-4">
          {groupedByStory.map(([storyTitle, items]) => {
            const isCollapsed = Boolean(collapsedStories[storyTitle]);
            return (
              <section key={storyTitle} className="space-y-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedStories((prev) => ({ ...prev, [storyTitle]: !prev[storyTitle] }))
                  }
                  className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-3 bg-muted/35 hover:bg-muted/60 transition-colors text-left"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isCollapsed ? (
                      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                    )}
                    <BookOpen className="h-4 w-4 text-primary shrink-0" />
                    <h3 className="text-sm font-headline font-semibold text-foreground truncate">
                      {storyTitle}
                    </h3>
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0 tabular-nums">
                    {items.length}
                  </span>
                </button>
                {!isCollapsed && (
                  <div className="space-y-3 animate-in fade-in duration-200">
                    {items.map((anno) => (
                      <AnnotationCard
                        key={anno.id}
                        annotation={anno}
                        isOwnArchive={user?.id === anno.userId}
                        isBookmarked={savedIds.includes(anno.id)}
                        onToggleBookmark={toggleBookmark}
                        onEditFull={openEditModal}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      );
    }

    return (
      <div className="space-y-3.5">
        {list.map((anno) => (
          <AnnotationCard
            key={anno.id}
            annotation={anno}
            isOwnArchive={user?.id === anno.userId}
            isBookmarked={savedIds.includes(anno.id)}
            onToggleBookmark={toggleBookmark}
            onEditFull={openEditModal}
          />
        ))}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex flex-col justify-center items-center min-h-[36vh] gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-xs font-medium text-muted-foreground">Loading highlights...</p>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-2xl lg:max-w-3xl xl:max-w-[860px] mx-auto space-y-4 pb-24 md:pb-8">
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as 'community' | 'mine' | 'saved')}
        className="w-full space-y-4"
      >
        {/* Dynamic Compact Icon Header Toolbar */}
        <div
          className="rounded-2xl border border-border/50 bg-card/75 px-2 py-1.5 shadow-sm transition-all duration-300"
          style={{
            backdropFilter: 'blur(18px) saturate(145%)',
            WebkitBackdropFilter: 'blur(18px) saturate(145%)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            {/* Animated Segment Tabs */}
            <TabsList className="bg-transparent p-0 h-auto gap-1 shrink min-w-0 overflow-x-auto scrollbar-none">
              <TabsTrigger
                value="community"
                className="rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-200 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
              >
                Community
              </TabsTrigger>
              <TabsTrigger
                value="mine"
                className="rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-200 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
              >
                Mine
              </TabsTrigger>
              <TabsTrigger
                value="saved"
                className="rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-200 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
              >
                Saved
              </TabsTrigger>
            </TabsList>

            {/* Animated Icon Action Buttons */}
            <div className="flex items-center gap-1 shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleToggleSearch}
                className={cn(
                  'h-9 w-9 rounded-full transition-all duration-200 active:scale-90',
                  isSearchOpen || searchQuery ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:text-foreground'
                )}
                title="Search highlights"
                aria-label="Search highlights"
              >
                {isSearchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
              </Button>

              {/* Compact Filter / View / Export Icon Menu */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={cn(
                      'relative h-9 w-9 rounded-full transition-all duration-200 active:scale-90',
                      activeFiltersCount > 0 ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:text-foreground'
                    )}
                    title="Filter & sort"
                    aria-label="Filter and sort highlights"
                  >
                    <SlidersHorizontal className="h-4 w-4" />
                    {activeFiltersCount > 0 && (
                      <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-primary" />
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60 rounded-2xl p-1.5">
                  <DropdownMenuLabel className="text-[11px] font-semibold text-muted-foreground px-2 py-1">
                    Sort by
                  </DropdownMenuLabel>
                  {(
                    [
                      { id: 'newest', label: 'Newest' },
                      { id: 'loved', label: 'Most loved' },
                      { id: 'discussed', label: 'Most discussed' },
                      { id: 'oldest', label: 'Oldest' },
                    ] as const
                  ).map((item) => (
                    <DropdownMenuItem
                      key={item.id}
                      onClick={() => setSortMode(item.id)}
                      className="flex items-center justify-between text-xs rounded-xl"
                    >
                      <span>{item.label}</span>
                      {sortMode === item.id && <Check className="h-3.5 w-3.5 text-primary" />}
                    </DropdownMenuItem>
                  ))}

                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-[11px] font-semibold text-muted-foreground px-2 py-1">
                    View &amp; Filters
                  </DropdownMenuLabel>
                  <DropdownMenuItem
                    onClick={() => setViewMode((prev) => (prev === 'feed' ? 'grouped' : 'feed'))}
                    className="flex items-center justify-between text-xs rounded-xl"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FolderOpen className="h-3.5 w-3.5" /> Group by story
                    </span>
                    {viewMode === 'grouped' && <Check className="h-3.5 w-3.5 text-primary" />}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setOnlyWithNotes((prev) => !prev)}
                    className="flex items-center justify-between text-xs rounded-xl"
                  >
                    <span className="inline-flex items-center gap-2">
                      <StickyNote className="h-3.5 w-3.5" /> With notes only
                    </span>
                    {onlyWithNotes && <Check className="h-3.5 w-3.5 text-primary" />}
                  </DropdownMenuItem>

                  {availableColors.length > 0 && (
                    <div className="px-2 py-2 flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setSelectedColor('all')}
                        className={cn(
                          'h-5 px-2 rounded-full text-[10px] font-medium border transition-colors',
                          selectedColor === 'all'
                            ? 'bg-foreground text-background border-foreground'
                            : 'border-border text-muted-foreground'
                        )}
                      >
                        All
                      </button>
                      {availableColors.map(({ color, label }) => {
                        const active = selectedColor === color;
                        return (
                          <button
                            key={color}
                            type="button"
                            onClick={() => setSelectedColor(active ? 'all' : color)}
                            title={label}
                            className={cn(
                              'h-5 w-5 rounded-full transition-transform',
                              active ? 'scale-110 ring-2 ring-foreground/80' : 'opacity-80 hover:opacity-100'
                            )}
                            style={{ backgroundColor: color }}
                          />
                        );
                      })}
                    </div>
                  )}

                  {availableStories.length > 1 && (
                    <div className="px-2 pb-1.5">
                      <select
                        value={selectedStory}
                        onChange={(e) => setSelectedStory(e.target.value)}
                        aria-label="Filter by story"
                        className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs text-foreground"
                      >
                        <option value="all">All stories</option>
                        {availableStories.map((s) => (
                          <option key={s.title} value={s.title}>
                            {s.title} ({s.count})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => handleExport('md')} className="gap-2 text-xs rounded-xl">
                    <FileText className="h-3.5 w-3.5" /> Export Markdown
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => handleExport('copy')} className="gap-2 text-xs rounded-xl">
                    <Download className="h-3.5 w-3.5" /> Copy Visible Quotes
                  </DropdownMenuItem>

                  {activeFiltersCount > 0 && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={clearAllFilters} className="gap-2 text-xs text-primary rounded-xl">
                        <RotateCcw className="h-3.5 w-3.5" /> Reset Filters
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                type="button"
                size="icon"
                onClick={openCreateModal}
                className="h-9 w-9 rounded-full shadow-sm transition-all duration-200 hover:scale-105 active:scale-95"
                title="New highlight"
                aria-label="New highlight"
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Smooth Collapsible Inline Search Input */}
          {(isSearchOpen || searchQuery.trim().length > 0) && (
            <div className="mt-2 pt-2 border-t border-border/40 animate-in fade-in slide-in-from-top-1 duration-200">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                <Input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search quotes, stories, or @readers..."
                  className="h-9 pl-9 pr-8 rounded-xl bg-background/80 border-border/40 text-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-6 w-6 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Error banner */}
        {loadError && (
          <div className="rounded-2xl border border-destructive/40 bg-destructive/5 px-4 py-3 flex items-center justify-between gap-3 text-sm">
            <span className="text-destructive font-medium">{loadError}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRetryToken((prev) => prev + 1)}
              className="gap-1.5 rounded-full"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Try Again
            </Button>
          </div>
        )}

        {/* Community Tab */}
        <TabsContent value="community" className="mt-0 focus-visible:outline-none">
          {isLoadingCommunity ? (
            <div className="space-y-3.5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="rounded-2xl border border-border/40 bg-card/60 p-4 space-y-3 animate-pulse">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-muted" />
                    <div className="space-y-1.5 flex-1">
                      <div className="h-3 w-28 rounded bg-muted" />
                      <div className="h-2.5 w-40 rounded bg-muted" />
                    </div>
                  </div>
                  <div className="h-14 rounded-xl bg-muted/60" />
                </div>
              ))}
            </div>
          ) : (
            renderCollection(
              filteredAnnotations,
              <div className="rounded-2xl border border-dashed border-border/60 bg-card/40 py-14 px-6 text-center space-y-3">
                <Quote className="h-9 w-9 mx-auto text-muted-foreground/45" />
                <h3 className="text-base font-headline font-semibold">
                  {activeFiltersCount > 0 ? 'No matching highlights' : 'No highlights yet'}
                </h3>
                <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                  {activeFiltersCount > 0
                    ? 'Reset your filters to see all highlights.'
                    : 'Post a favorite line from any story to get started.'}
                </p>
                <div className="pt-1 flex justify-center gap-2">
                  {activeFiltersCount > 0 ? (
                    <Button variant="outline" size="sm" onClick={clearAllFilters} className="rounded-full">
                      Reset
                    </Button>
                  ) : (
                    <Button size="sm" onClick={openCreateModal} className="rounded-full gap-1.5">
                      <Plus className="h-4 w-4" /> New Highlight
                    </Button>
                  )}
                </div>
              </div>
            )
          )}
        </TabsContent>

        {/* My Highlights Tab */}
        <TabsContent value="mine" className="mt-0 focus-visible:outline-none">
          {!user ? (
            <div className="rounded-2xl border border-border/50 bg-card/50 py-14 px-6 text-center space-y-4">
              <Lock className="h-9 w-9 mx-auto text-muted-foreground/50" />
              <div className="space-y-1">
                <h3 className="text-base font-headline font-semibold">Your Highlights</h3>
                <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                  Sign in to collect and manage your favorite lines.
                </p>
              </div>
              <Link href="/auth/signin">
                <Button size="sm" className="rounded-full px-6">Sign In</Button>
              </Link>
            </div>
          ) : isLoadingMine ? (
            <div className="flex justify-center py-14">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
            </div>
          ) : (
            renderCollection(
              filteredAnnotations,
              <div className="rounded-2xl border border-dashed border-border/60 bg-card/40 py-14 px-6 text-center space-y-3">
                <Quote className="h-9 w-9 mx-auto text-muted-foreground/45" />
                <h3 className="text-base font-headline font-semibold">
                  {activeFiltersCount > 0 ? 'No matching highlights' : 'Nothing saved here yet'}
                </h3>
                <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                  {activeFiltersCount > 0
                    ? 'Reset your filters to view your highlights.'
                    : 'Tap + to add your first favorite line.'}
                </p>
                <div className="pt-1 flex justify-center gap-2">
                  {activeFiltersCount > 0 ? (
                    <Button variant="outline" size="sm" onClick={clearAllFilters} className="rounded-full">
                      Reset
                    </Button>
                  ) : (
                    <Button size="sm" onClick={openCreateModal} className="rounded-full gap-1.5">
                      <Plus className="h-4 w-4" /> New Highlight
                    </Button>
                  )}
                </div>
              </div>
            )
          )}
        </TabsContent>

        {/* Saved Tab */}
        <TabsContent value="saved" className="mt-0 focus-visible:outline-none">
          {renderCollection(
            filteredAnnotations,
            <div className="rounded-2xl border border-dashed border-border/60 bg-card/40 py-14 px-6 text-center space-y-3">
              <Bookmark className="h-9 w-9 mx-auto text-muted-foreground/45" />
              <h3 className="text-base font-headline font-semibold">
                {activeFiltersCount > 0 ? 'No matching saved highlights' : 'No saved highlights yet'}
              </h3>
              <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                Tap the bookmark icon on any highlight to save it here.
              </p>
              {activeFiltersCount > 0 && (
                <div className="pt-1">
                  <Button variant="outline" size="sm" onClick={clearAllFilters} className="rounded-full">
                    Reset
                  </Button>
                </div>
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Social Highlight Composer Modal */}
      <Dialog
        open={isEditorOpen}
        onOpenChange={(open) => {
          setIsEditorOpen(open);
          if (!open) setEditingAnnotation(null);
        }}
      >
        <DialogContent className="sm:max-w-lg bg-background border-border/60 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-lg">
              {editingAnnotation ? 'Edit Highlight' : 'New Highlight'}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Compose or edit a reading highlight
            </DialogDescription>
          </DialogHeader>
          <HighlightEditorForm
            key={editingAnnotation?.id || 'new'}
            initial={editingAnnotation}
            storySuggestions={storySuggestions}
            currentUser={user}
            onSave={handleSaveEditor}
            onCancel={() => {
              setIsEditorOpen(false);
              setEditingAnnotation(null);
            }}
            isSaving={isSavingEditor}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
