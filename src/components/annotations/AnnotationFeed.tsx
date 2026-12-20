'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { db } from '@/lib/firebase';
import {
  collection,
  query,
  where,
  orderBy,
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
  EllipsisVertical,
  Trash2,
  MessageSquare,
  Send,
  X,
  Edit3,
  Save,
  Bookmark,
  Search,
  Shuffle,
  Volume2,
  VolumeX,
  Share2,
  Maximize2,
  Minus,
  Plus,
  Palette,
  ArrowUpDown,
  Highlighter,
  Type,
  LayoutGrid,
  List,
  FolderOpen,
  FileText,
  StickyNote,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  PlusCircle,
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Textarea } from '@/components/ui/textarea';
import ReactionButton from '../threads/ReactionButton';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { isAppOwner as checkAppOwner } from '@/lib/ownership';

type SortMode = 'newest' | 'oldest' | 'loved' | 'discussed' | 'shortest' | 'longest';
type ViewMode = 'grid' | 'list' | 'grouped';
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

function countWords(text: string): number {
  const clean = text.trim();
  return clean ? clean.split(/\s+/).length : 0;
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
  onSave,
  onCancel,
  isSaving,
}: {
  initial?: Annotation | null;
  storySuggestions: string[];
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
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Live preview strip */}
      <div
        className="rounded-lg border border-border bg-muted/40 p-4 border-l-4 transition-colors"
        style={{ borderLeftColor: highlightColor }}
      >
        <p className="font-serif italic text-sm text-foreground leading-relaxed line-clamp-3 select-text">
          {highlightedText.trim()
            ? `“${highlightedText.trim()}”`
            : 'Your selected line or favorite quote will appear here.'}
        </p>
        <p className="mt-2 text-xs text-muted-foreground truncate">
          {storyTitle.trim() || 'Story title'}
          {chapterTitle.trim() ? ` · ${chapterTitle.trim()}` : ''}
        </p>
      </div>

      {/* Quote text */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-foreground">Highlighted quote</label>
          <span className="text-[11px] text-muted-foreground">
            {countWords(highlightedText)} words · {highlightedText.length}/1000
          </span>
        </div>
        <Textarea
          value={highlightedText}
          onChange={(e) => setHighlightedText(e.target.value.slice(0, 1000))}
          placeholder="Paste or type the line you want to remember..."
          className="min-h-[104px] resize-y text-sm font-serif bg-background border-border"
          required
          disabled={isSaving}
        />
      </div>

      {/* Story + Chapter */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-foreground">Story or book title</label>
          <Input
            list="highlight-story-suggestions"
            value={storyTitle}
            onChange={(e) => setStoryTitle(e.target.value.slice(0, 120))}
            placeholder="e.g. The Midnight Library"
            className="h-10 text-sm bg-background border-border"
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
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-foreground">
            Chapter <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <Input
            value={chapterTitle}
            onChange={(e) => setChapterTitle(e.target.value.slice(0, 100))}
            placeholder="e.g. Chapter 4"
            className="h-10 text-sm bg-background border-border"
            disabled={isSaving}
          />
        </div>
      </div>

      {/* Personal note */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-foreground">
          Personal note <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, 600))}
          placeholder="Why did this line stand out to you?"
          className="min-h-[72px] resize-y text-sm bg-background border-border"
          disabled={isSaving}
        />
      </div>

      {/* Color & Visibility */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1 border-t border-border">
        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-foreground block">Highlight color</span>
          <div className="flex items-center gap-2">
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
                    'h-7 w-7 rounded-md border flex items-center justify-center transition-transform',
                    active ? 'border-foreground scale-110 ring-2 ring-ring ring-offset-1 ring-offset-background' : 'border-black/15 hover:scale-105'
                  )}
                  style={{ backgroundColor: swatch.hex }}
                >
                  {active && <Check className="h-3.5 w-3.5 text-zinc-900" />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-foreground block">Who can see this</span>
          <div className="inline-flex rounded-md border border-border bg-muted p-0.5">
            <button
              type="button"
              onClick={() => setVisibility('public')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors',
                visibility === 'public'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Globe className="h-3.5 w-3.5" /> Public
            </button>
            <button
              type="button"
              onClick={() => setVisibility('private')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors',
                visibility === 'private'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Lock className="h-3.5 w-3.5" /> Private
            </button>
          </div>
        </div>
      </div>

      <DialogFooter className="gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSaving}>
          Cancel
        </Button>
        <Button type="submit" disabled={!canSubmit} className="gap-2">
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {initial ? 'Save Changes' : 'Add Highlight'}
        </Button>
      </DialogFooter>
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

      // Editorial inner frame
      const pad = 76;
      const innerW = size - pad * 2;
      const innerH = size - pad * 2;
      ctx.fillStyle = themeKey === 'highlighter' ? '#fef9c3' : theme.surface;
      ctx.fillRect(pad, pad, innerW, innerH);
      ctx.lineWidth = 3;
      ctx.strokeStyle = themeKey === 'highlighter' ? '#18181b' : theme.border;
      ctx.strokeRect(pad, pad, innerW, innerH);

      // Top color bar representing highlight ink
      ctx.fillStyle = customInk;
      ctx.fillRect(pad, pad, innerW, 18);

      // Oversized opening quote mark
      ctx.fillStyle = themeKey === 'ink' ? 'rgba(248, 250, 252, 0.14)' : 'rgba(15, 23, 42, 0.12)';
      ctx.font = 'bold 180px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('“', pad + 56, pad + 42);

      // Quote body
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

      // Divider rule
      const dividerY = Math.min(size - pad - 196, y + 28);
      ctx.fillStyle = customInk;
      ctx.fillRect(size / 2 - 48, dividerY, 96, 6);

      // Story & chapter attribution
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

      // Footer line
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
      {/* Live editorial preview */}
      <div
        className="relative aspect-square rounded-lg p-6 flex items-center justify-center border border-border"
        style={{ backgroundColor: themeKey === 'highlighter' ? customInk : theme.bg }}
      >
        <div
          className="relative w-full h-full border flex flex-col justify-center text-center px-6 py-8 overflow-hidden"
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

      {/* Theme Picker */}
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
                  'h-9 rounded-md border flex items-center justify-center transition-all',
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

      {/* Font Picker */}
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold text-foreground inline-flex items-center gap-1.5">
          <Type className="h-3.5 w-3.5 text-muted-foreground" /> Typeface
        </span>
        <div className="inline-flex rounded-md border border-border bg-muted p-0.5">
          {(Object.keys(POSTER_FONTS) as PosterFontKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFontKey(key)}
              className={cn(
                'px-3 py-1 rounded text-xs font-medium transition-colors',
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
        <Button variant="outline" className="h-10 gap-2" onClick={handleCopy}>
          {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Copied' : 'Copy Text'}
        </Button>
        <Button className="h-10 gap-2" onClick={handleDownloadPng} disabled={isDownloading}>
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
            className="h-3 w-3 rounded-sm border border-black/15"
            style={{ backgroundColor: inkColor }}
          />
          <span>{getColorLabel(inkColor)} Highlight</span>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-md border border-border bg-muted p-0.5">
            <button
              type="button"
              onClick={() => setFontStyle('serif')}
              className={cn(
                'px-2.5 py-1 rounded text-xs font-serif transition-colors',
                fontStyle === 'serif' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
              )}
            >
              Serif
            </button>
            <button
              type="button"
              onClick={() => setFontStyle('sans')}
              className={cn(
                'px-2.5 py-1 rounded text-xs font-sans transition-colors',
                fontStyle === 'sans' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
              )}
            >
              Sans
            </button>
          </div>

          <div className="inline-flex items-center rounded-md border border-border bg-muted p-0.5">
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
              className="h-8 gap-1.5 text-xs"
            >
              {isSpeaking ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              {isSpeaking ? 'Stop' : 'Listen'}
            </Button>
          )}
        </div>
      </div>

      <div
        className="rounded-lg border border-border bg-muted/40 p-6 sm:p-8 border-l-4"
        style={{ borderLeftColor: inkColor }}
      >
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
          <div className="mt-5 pt-4 border-t border-border flex items-start gap-2.5 text-sm text-muted-foreground">
            <StickyNote className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
            <p className="leading-relaxed select-text">{annotation.note}</p>
          </div>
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
            <Button size="sm" className="gap-2">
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
          <div className="rounded-lg border border-border bg-muted/40 p-3">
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
                        <EllipsisVertical className="h-3.5 w-3.5" />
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
      orderBy('timestamp', 'asc')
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
              <MessageSquare className="h-9 w-9 mx-auto mb-2.5 opacity-40" />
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
              className="bg-background border-border h-10 text-sm"
              disabled={isPosting}
            />
            <Button
              type="submit"
              size="icon"
              disabled={isPosting || !newComment.trim()}
              className="h-10 w-10 shrink-0"
              aria-label="Send reply"
            >
              {isPosting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </form>
        ) : (
          <div className="text-center py-3 rounded-lg border border-dashed border-border bg-muted/30">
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
  viewMode,
  onToggleBookmark,
  onEditFull,
}: {
  annotation: Annotation;
  isOwnArchive: boolean;
  isBookmarked: boolean;
  viewMode: ViewMode;
  onToggleBookmark: (id: string) => void;
  onEditFull: (annotation: Annotation) => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { showIsland } = useDynamicIsland();
  const [isPosterOpen, setIsPosterOpen] = useState(false);
  const [isFocusOpen, setIsFocusOpen] = useState(false);
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(annotation.note || '');
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [isSharingToFeed, setIsSharingToFeed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  const inkColor = getSafeColor(annotation.highlightColor);
  const canLinkStory = hasRealStoryLink(annotation);
  const isList = viewMode === 'list';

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
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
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
      className={cn(
        'bg-card border border-border rounded-xl flex flex-col overflow-hidden transition-all duration-200 hover:border-foreground/25 hover:shadow-md',
        isList && 'sm:flex-row sm:items-stretch'
      )}
    >
      {/* Highlighter color bar on top (grid/grouped) or left (list) */}
      <div
        className={cn(isList ? 'h-1 sm:h-auto sm:w-1.5 shrink-0' : 'h-1 w-full')}
        style={{ backgroundColor: inkColor }}
      />

      <div className="flex flex-col flex-1 min-w-0">
        {/* Header */}
        <div className={cn('flex items-start justify-between gap-3 px-4 pt-4', isList ? 'pb-2' : 'pb-3')}>
          <div className="flex items-center gap-2.5 min-w-0">
            {!isOwnArchive && annotation.authorInfo ? (
              <Link href={`/profile/${annotation.authorInfo.id}`} className="shrink-0">
                <Avatar className="h-8 w-8 border border-border">
                  <AvatarImage src={annotation.authorInfo.avatarUrl} />
                  <AvatarFallback>
                    {(annotation.authorInfo.username || 'U').charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
              </Link>
            ) : (
              <div
                className="h-8 w-8 rounded-md border border-black/10 flex items-center justify-center shrink-0"
                style={{ backgroundColor: `${inkColor}45` }}
              >
                <Highlighter className="h-4 w-4 text-foreground/80" />
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                {isOwnArchive ? (
                  canLinkStory ? (
                    <Link
                      href={`/stories/${annotation.storyId}`}
                      className="text-xs font-semibold text-foreground hover:text-primary truncate"
                    >
                      {annotation.storyTitle}
                    </Link>
                  ) : (
                    <span className="text-xs font-semibold text-foreground truncate">
                      {annotation.storyTitle}
                    </span>
                  )
                ) : (
                  <Link
                    href={`/profile/${annotation.authorInfo?.id || annotation.userId}`}
                    className="text-xs font-semibold text-foreground hover:text-primary truncate"
                  >
                    @{annotation.authorInfo?.username || 'reader'}
                  </Link>
                )}
                {timeAgo && (
                  <span className="text-[11px] text-muted-foreground shrink-0 hidden sm:inline">
                    · {timeAgo}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground truncate">
                {isOwnArchive
                  ? annotation.chapterTitle || 'Personal note'
                  : [annotation.storyTitle, annotation.chapterTitle].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isOwnArchive && (
              <button
                type="button"
                onClick={handleToggleVisibility}
                title={annotation.visibility === 'public' ? 'Public — click to make private' : 'Private — click to make public'}
                className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-border bg-muted/50 text-[10px] font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                {annotation.visibility === 'public' ? (
                  <>
                    <Globe className="h-3 w-3 text-primary" /> Public
                  </>
                ) : (
                  <>
                    <Lock className="h-3 w-3" /> Private
                  </>
                )}
              </button>
            )}

            {isOwnArchive && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                    aria-label="Highlight options"
                  >
                    <EllipsisVertical className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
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
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="px-4 flex-1 flex flex-col gap-3">
          <blockquote
            className={cn(
              'rounded-r-lg border-l-[3px] bg-muted/35 pl-3.5 pr-3 py-2.5 select-text',
              isList && 'py-2'
            )}
            style={{ borderLeftColor: inkColor }}
          >
            <p
              className={cn(
                'font-serif italic text-foreground leading-relaxed',
                isList ? 'text-sm line-clamp-2' : 'text-[15px] line-clamp-6'
              )}
            >
              “{annotation.highlightedText}”
            </p>
          </blockquote>

          {/* Inline Note Edit */}
          {isEditingNote ? (
            <div className="rounded-lg border border-border bg-background p-2.5 space-y-2">
              <Textarea
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Write a personal note..."
                className="min-h-[64px] text-xs bg-background border-border resize-none"
                disabled={isSavingNote}
              />
              <div className="flex justify-end gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs px-2.5"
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
                  className="h-7 text-xs px-3 gap-1"
                  onClick={handleSaveNote}
                  disabled={isSavingNote}
                >
                  {isSavingNote ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                  Save
                </Button>
              </div>
            </div>
          ) : annotation.note ? (
            <div className="flex items-start gap-2 text-xs text-muted-foreground bg-muted/25 border border-border/60 rounded-lg px-3 py-2">
              <StickyNote className="h-3.5 w-3.5 shrink-0 mt-0.5 text-primary" />
              <p className={cn('leading-relaxed select-text flex-1', isList ? 'line-clamp-1' : 'line-clamp-3')}>
                {annotation.note}
              </p>
            </div>
          ) : null}
        </div>

        {/* Footer — tightly grouped primary actions on bottom left, compact tools on right */}
        <div className="mt-3 px-2.5 py-2 border-t border-border bg-muted/20 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <div className="flex items-center gap-0.5">
            <ReactionButton
              postId={annotation.id}
              authorId={annotation.userId}
              parentCollection="annotations"
              initialReactionsCount={annotation.reactionsCount || 0}
              reactionCounts={annotation.reactionCounts}
              compact
            />

            <Dialog>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                  title="Replies"
                >
                  <MessageSquare className="h-4 w-4" />
                  <span>{annotation.commentsCount || 0}</span>
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-lg bg-background border-border">
                <DialogHeader>
                  <DialogTitle className="font-headline text-xl">Community Thoughts</DialogTitle>
                  <DialogDescription className="text-xs">
                    Replies on this quote from {annotation.storyTitle}
                  </DialogDescription>
                </DialogHeader>
                <AnnotationComments annotationId={annotation.id} />
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="outline" size="sm">Close</Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onToggleBookmark(annotation.id)}
              className={cn(
                'h-8 w-8',
                isBookmarked ? 'text-amber-500 hover:text-amber-600' : 'text-muted-foreground hover:text-foreground'
              )}
              title={isBookmarked ? 'Remove from Saved' : 'Save highlight'}
              aria-label={isBookmarked ? 'Remove from Saved' : 'Save highlight'}
            >
              <Bookmark className={cn('h-4 w-4', isBookmarked && 'fill-current')} />
            </Button>
          </div>

          <div className="flex items-center gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              onClick={handleCopyQuote}
              title="Copy quote"
              aria-label="Copy quote"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            </Button>

            <Dialog open={isFocusOpen} onOpenChange={setIsFocusOpen}>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-foreground"
                  title="Focus view & read aloud"
                  aria-label="Open focus view"
                >
                  <Maximize2 className="h-4 w-4" />
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-xl bg-background border-border">
                <DialogHeader>
                  <DialogTitle className="font-headline text-xl">Focus Reading</DialogTitle>
                  <DialogDescription className="text-xs">
                    Adjust text size, switch fonts, or listen read aloud
                  </DialogDescription>
                </DialogHeader>
                <FocusQuoteContent annotation={annotation} isOpen={isFocusOpen} />
              </DialogContent>
            </Dialog>

            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              title="Share to Feed"
              aria-label="Share to Feed"
              onClick={handleShareToFeed}
              disabled={isSharingToFeed}
            >
              {isSharingToFeed ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
            </Button>

            {canLinkStory && (
              <Link href={`/stories/${annotation.storyId}/read/${annotation.chapterId}`}>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-primary"
                  title="Open chapter"
                  aria-label="Open chapter"
                >
                  <BookOpen className="h-4 w-4" />
                </Button>
              </Link>
            )}

            <Dialog open={isPosterOpen} onOpenChange={setIsPosterOpen}>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-foreground"
                  title="Create quote image"
                  aria-label="Create quote image"
                >
                  <ImageIcon className="h-4 w-4" />
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md bg-background border-border">
                <DialogHeader>
                  <DialogTitle className="font-headline text-xl">Quote Card Studio</DialogTitle>
                  <DialogDescription className="text-xs">
                    Choose a theme and typeface, then download a shareable PNG
                  </DialogDescription>
                </DialogHeader>
                <HighlightPoster annotation={annotation} />
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>

      {/* Delete confirmation dialog */}
      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this highlight?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the quote and its note from your collection permanently.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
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

  // Discovery controls
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedColor, setSelectedColor] = useState<string>('all');
  const [selectedStory, setSelectedStory] = useState<string>('all');
  const [onlyWithNotes, setOnlyWithNotes] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [collapsedStories, setCollapsedStories] = useState<Record<string, boolean>>({});

  // Editor modal (create or full edit)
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

  // Spotlight Quote
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [isSpotlightPosterOpen, setIsSpotlightPosterOpen] = useState(false);
  const [isSpotlightFocusOpen, setIsSpotlightFocusOpen] = useState(false);
  const hasSeededSpotlight = useRef(false);

  // Community highlights (single-field query)
  useEffect(() => {
    const activeDb = db;
    if (!activeDb) {
      setIsLoadingCommunity(false);
      return;
    }
    setIsLoadingCommunity(true);
    setLoadError(null);
    const communityQuery = query(
      collection(activeDb, 'annotations'),
      where('visibility', '==', 'public')
    );

    const unsubscribe = onSnapshot(
      communityQuery,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() } as Annotation))
          .sort((a, b) => getTimestampMs(b.timestamp) - getTimestampMs(a.timestamp));
        setCommunityAnnotations(list);
        setIsLoadingCommunity(false);
      },
      () => {
        setLoadError('Could not load highlights right now.');
        setIsLoadingCommunity(false);
      }
    );

    return () => unsubscribe();
  }, [retryToken]);

  // Own highlights (single-field query)
  useEffect(() => {
    const activeDb = db;
    if (!activeDb || !user) {
      setMyAnnotations([]);
      setIsLoadingMine(false);
      return;
    }
    setIsLoadingMine(true);
    const myQuery = query(collection(activeDb, 'annotations'), where('userId', '==', user.id));

    const unsubscribe = onSnapshot(
      myQuery,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() } as Annotation))
          .sort((a, b) => getTimestampMs(b.timestamp) - getTimestampMs(a.timestamp));
        setMyAnnotations(list);
        setIsLoadingMine(false);
      },
      () => {
        setMyAnnotations([]);
        setIsLoadingMine(false);
      }
    );

    return () => unsubscribe();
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

  useEffect(() => {
    if (!hasSeededSpotlight.current && communityAnnotations.length > 0) {
      hasSeededSpotlight.current = true;
      setSpotlightIndex(Math.floor(Math.random() * communityAnnotations.length));
    }
  }, [communityAnnotations]);

  const spotlight = useMemo(() => {
    const pool = communityAnnotations.length > 0 ? communityAnnotations : myAnnotations;
    if (pool.length === 0) return null;
    return pool[spotlightIndex % pool.length];
  }, [communityAnnotations, myAnnotations, spotlightIndex]);

  const handleShuffleSpotlight = () => {
    const pool = communityAnnotations.length > 0 ? communityAnnotations : myAnnotations;
    if (pool.length <= 1) return;
    setSpotlightIndex((prev) => (prev + 1 + Math.floor(Math.random() * Math.max(1, pool.length - 1))) % pool.length);
  };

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

  const stats = useMemo(() => {
    const storySet = new Set(sourceList.map((a) => (a.storyTitle || '').trim()).filter(Boolean));
    const notesCount = sourceList.filter((a) => Boolean(a.note?.trim())).length;
    return {
      total: sourceList.length,
      stories: storySet.size,
      notes: notesCount,
      saved: savedAnnotations.length,
    };
  }, [sourceList, savedAnnotations.length]);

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
    (sortMode !== 'newest' ? 1 : 0);

  const clearAllFilters = () => {
    setSearchQuery('');
    setSelectedColor('all');
    setSelectedStory('all');
    setOnlyWithNotes(false);
    setSortMode('newest');
  };

  const openCreateModal = () => {
    if (!user) {
      toast({ title: 'Sign in first', description: 'Sign in to add your own highlights.' });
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
        showIsland({ title: 'Highlight added', type: 'success' });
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

  // Export current view as Markdown, Plain Text, or clipboard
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
              <section key={storyTitle} className="bg-card border border-border rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedStories((prev) => ({ ...prev, [storyTitle]: !prev[storyTitle] }))
                  }
                  className="w-full px-4 py-3 flex items-center justify-between gap-3 bg-muted/40 hover:bg-muted/70 transition-colors text-left border-b border-border"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isCollapsed ? (
                      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                    )}
                    <BookOpen className="h-4 w-4 text-primary shrink-0" />
                    <h3 className="text-sm font-headline font-bold text-foreground truncate">
                      {storyTitle}
                    </h3>
                  </div>
                  <span className="text-xs font-medium text-muted-foreground shrink-0">
                    {items.length} {items.length === 1 ? 'quote' : 'quotes'}
                  </span>
                </button>
                {!isCollapsed && (
                  <div className="p-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {items.map((anno) => (
                      <AnnotationCard
                        key={anno.id}
                        annotation={anno}
                        isOwnArchive={user?.id === anno.userId}
                        isBookmarked={savedIds.includes(anno.id)}
                        viewMode="grid"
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
      <div
        className={cn(
          viewMode === 'list'
            ? 'flex flex-col gap-3'
            : 'grid gap-4 sm:gap-5 md:grid-cols-2 lg:grid-cols-3'
        )}
      >
        {list.map((anno) => (
          <AnnotationCard
            key={anno.id}
            annotation={anno}
            isOwnArchive={user?.id === anno.userId}
            isBookmarked={savedIds.includes(anno.id)}
            viewMode={viewMode}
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
    <div className="w-full min-w-0 space-y-6 pb-24">
      {/* Editorial Header Bar */}
      <header className="bg-card border border-border rounded-xl p-5 sm:p-6 flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-headline font-bold tracking-tight text-foreground">
              Highlights
            </h1>
            <p className="text-sm text-muted-foreground">
              Collect favorite lines, write notes, organize by story, and export your reading notebook.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-9 gap-2">
                  <Download className="h-4 w-4" /> Export
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={() => handleExport('md')} className="gap-2 text-xs">
                  <FileText className="h-3.5 w-3.5" /> Download Markdown (.md)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleExport('txt')} className="gap-2 text-xs">
                  <Download className="h-3.5 w-3.5" /> Download Text (.txt)
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => handleExport('copy')} className="gap-2 text-xs">
                  <Copy className="h-3.5 w-3.5" /> Copy All Visible
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button size="sm" className="h-9 gap-2" onClick={openCreateModal}>
              <PlusCircle className="h-4 w-4" /> New Highlight
            </Button>
          </div>
        </div>

        {/* Compact Summary Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-border">
          <div className="rounded-lg bg-muted/40 border border-border/60 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted-foreground">Quotes in view</p>
            <p className="text-xl font-headline font-bold text-foreground mt-0.5">{stats.total}</p>
          </div>
          <div className="rounded-lg bg-muted/40 border border-border/60 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted-foreground">Stories</p>
            <p className="text-xl font-headline font-bold text-foreground mt-0.5">{stats.stories}</p>
          </div>
          <div className="rounded-lg bg-muted/40 border border-border/60 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted-foreground">With notes</p>
            <p className="text-xl font-headline font-bold text-foreground mt-0.5">{stats.notes}</p>
          </div>
          <div className="rounded-lg bg-muted/40 border border-border/60 px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted-foreground">Saved</p>
            <p className="text-xl font-headline font-bold text-foreground mt-0.5">{stats.saved}</p>
          </div>
        </div>
      </header>

      {/* Featured Quote Spotlight */}
      {spotlight && (
        <section className="bg-card border border-border rounded-xl overflow-hidden flex flex-col sm:flex-row">
          <div
            className="h-1.5 sm:h-auto sm:w-2 shrink-0"
            style={{ backgroundColor: getSafeColor(spotlight.highlightColor) }}
          />
          <div className="p-5 sm:p-6 flex-1 min-w-0 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
                <Quote className="h-3.5 w-3.5 text-primary" /> Featured Quote
              </span>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleShuffleSpotlight}
                  className="h-8 gap-1.5 text-xs"
                >
                  <Shuffle className="h-3.5 w-3.5" /> Shuffle
                </Button>

                <Dialog open={isSpotlightFocusOpen} onOpenChange={setIsSpotlightFocusOpen}>
                  <DialogTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      title="Read aloud & focus mode"
                      aria-label="Open featured quote focus mode"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-xl bg-background border-border">
                    <DialogHeader>
                      <DialogTitle className="font-headline text-xl">Focus Reading</DialogTitle>
                      <DialogDescription className="text-xs">
                        Adjust text size, switch fonts, or listen read aloud
                      </DialogDescription>
                    </DialogHeader>
                    <FocusQuoteContent annotation={spotlight} isOpen={isSpotlightFocusOpen} />
                  </DialogContent>
                </Dialog>

                <Dialog open={isSpotlightPosterOpen} onOpenChange={setIsSpotlightPosterOpen}>
                  <DialogTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      title="Create quote image"
                      aria-label="Open featured quote card studio"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-md bg-background border-border">
                    <DialogHeader>
                      <DialogTitle className="font-headline text-xl">Quote Card Studio</DialogTitle>
                      <DialogDescription className="text-xs">
                        Choose a theme and typeface, then download a shareable PNG
                      </DialogDescription>
                    </DialogHeader>
                    <HighlightPoster annotation={spotlight} />
                  </DialogContent>
                </Dialog>
              </div>
            </div>

            <blockquote className="select-text">
              <p className="font-serif italic text-lg sm:text-xl text-foreground leading-relaxed line-clamp-3">
                “{spotlight.highlightedText}”
              </p>
            </blockquote>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-xs text-muted-foreground min-w-0 truncate">
                <span className="font-semibold text-foreground">{spotlight.storyTitle}</span>
                {spotlight.chapterTitle ? ` · ${spotlight.chapterTitle}` : ''}
                {spotlight.authorInfo?.username ? ` · @${spotlight.authorInfo.username}` : ''}
              </p>
              {hasRealStoryLink(spotlight) && (
                <Link href={`/stories/${spotlight.storyId}/read/${spotlight.chapterId}`}>
                  <Button variant="link" size="sm" className="h-auto p-0 text-xs font-semibold gap-1">
                    Read Chapter <BookOpen className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Tabs + Organization Toolbar */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as 'community' | 'mine' | 'saved')}
        className="w-full space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <TabsList className="rounded-lg bg-muted border border-border h-10 p-1 w-full md:w-auto">
            <TabsTrigger value="community" className="rounded-md flex-1 md:flex-initial text-xs font-semibold gap-1.5 px-3.5">
              <Globe className="h-3.5 w-3.5" /> Community
              <span className="text-[11px] text-muted-foreground">{communityAnnotations.length}</span>
            </TabsTrigger>
            <TabsTrigger value="mine" className="rounded-md flex-1 md:flex-initial text-xs font-semibold gap-1.5 px-3.5">
              <Lock className="h-3.5 w-3.5" /> My Highlights
              {user && <span className="text-[11px] text-muted-foreground">{myAnnotations.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="saved" className="rounded-md flex-1 md:flex-initial text-xs font-semibold gap-1.5 px-3.5">
              <Bookmark className="h-3.5 w-3.5" /> Saved
              <span className="text-[11px] text-muted-foreground">{savedAnnotations.length}</span>
            </TabsTrigger>
          </TabsList>

          {/* View Mode Switcher */}
          <div className="flex items-center justify-end gap-2">
            <span className="text-xs text-muted-foreground hidden sm:inline">View</span>
            <div className="inline-flex rounded-md border border-border bg-muted p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition-colors',
                  viewMode === 'grid'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                title="Card grid"
              >
                <LayoutGrid className="h-3.5 w-3.5" /> Grid
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition-colors',
                  viewMode === 'list'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                title="Compact list"
              >
                <List className="h-3.5 w-3.5" /> List
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium transition-colors',
                  viewMode === 'grouped'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                title="Group by story"
              >
                <FolderOpen className="h-3.5 w-3.5" /> By Story
              </button>
            </div>
          </div>
        </div>

        {/* Search, Story, Color, Notes & Sort Toolbar */}
        <div className="bg-card border border-border rounded-xl p-3.5 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            {/* Search */}
            <div className="relative md:col-span-6">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search quotes, stories, notes, or @readers..."
                className="pl-9 pr-8 h-9 bg-background border-border text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 h-6 w-6 rounded flex items-center justify-center text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Story Select */}
            <div className="md:col-span-3">
              <select
                value={selectedStory}
                onChange={(e) => setSelectedStory(e.target.value)}
                aria-label="Filter by story"
                className="w-full h-9 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="all">All stories ({availableStories.length})</option>
                {availableStories.map((s) => (
                  <option key={s.title} value={s.title}>
                    {s.title} ({s.count})
                  </option>
                ))}
              </select>
            </div>

            {/* Sort Select */}
            <div className="relative md:col-span-3">
              <ArrowUpDown className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                aria-label="Sort highlights"
                className="w-full h-9 rounded-md border border-border bg-background pl-8 pr-3 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="newest">Sort: Newest</option>
                <option value="oldest">Sort: Oldest</option>
                <option value="loved">Sort: Most Loved</option>
                <option value="discussed">Sort: Most Discussed</option>
                <option value="shortest">Sort: Shortest</option>
                <option value="longest">Sort: Longest</option>
              </select>
            </div>
          </div>

          {/* Second Row: Color Swatches + Has Note + Reset */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/70">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedColor('all')}
                className={cn(
                  'h-7 px-2.5 rounded-md border text-xs font-medium transition-colors',
                  selectedColor === 'all'
                    ? 'bg-foreground text-background border-foreground'
                    : 'bg-background text-muted-foreground border-border hover:text-foreground'
                )}
              >
                All colors
              </button>
              {availableColors.map(({ color, count, label }) => {
                const active = selectedColor === color;
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setSelectedColor(active ? 'all' : color)}
                    className={cn(
                      'inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border text-xs font-medium transition-colors',
                      active
                        ? 'bg-foreground text-background border-foreground'
                        : 'bg-background text-foreground border-border hover:bg-muted'
                    )}
                  >
                    <span
                      className="h-3 w-3 rounded-sm border border-black/15"
                      style={{ backgroundColor: color }}
                    />
                    <span>{label}</span>
                    <span className="opacity-65 text-[11px]">{count}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setOnlyWithNotes((prev) => !prev)}
                className={cn(
                  'inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border text-xs font-medium transition-colors',
                  onlyWithNotes
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background text-muted-foreground border-border hover:text-foreground'
                )}
              >
                <StickyNote className="h-3.5 w-3.5" /> With notes
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span>
                Showing <strong className="text-foreground">{filteredAnnotations.length}</strong> of{' '}
                {sourceList.length}
              </span>
              {activeFiltersCount > 0 && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="inline-flex items-center gap-1 text-primary font-semibold hover:underline"
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Error banner */}
        {loadError && (
          <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 flex items-center justify-between gap-3 text-sm">
            <span className="text-destructive font-medium">{loadError}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRetryToken((prev) => prev + 1)}
              className="gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Try Again
            </Button>
          </div>
        )}

        {/* Community Tab */}
        <TabsContent value="community" className="mt-0 focus-visible:outline-none">
          {isLoadingCommunity ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="bg-card border border-border rounded-xl p-5 space-y-3 animate-pulse">
                  <div className="flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-full bg-muted" />
                    <div className="space-y-1.5 flex-1">
                      <div className="h-3 w-24 rounded bg-muted" />
                      <div className="h-2.5 w-36 rounded bg-muted" />
                    </div>
                  </div>
                  <div className="h-16 rounded bg-muted" />
                  <div className="h-6 rounded bg-muted" />
                </div>
              ))}
            </div>
          ) : (
            renderCollection(
              filteredAnnotations,
              <div className="bg-card border border-dashed border-border rounded-xl py-16 px-6 text-center max-w-lg mx-auto space-y-3">
                <Globe className="h-10 w-10 mx-auto text-muted-foreground/50" />
                <h3 className="text-lg font-headline font-bold">
                  {activeFiltersCount > 0 ? 'No matching highlights' : 'No community highlights yet'}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {activeFiltersCount > 0
                    ? 'Try adjusting or clearing your filters to see more quotes.'
                    : 'Share a favorite line from any story, or add one directly here.'}
                </p>
                <div className="pt-2 flex justify-center gap-2">
                  {activeFiltersCount > 0 ? (
                    <Button variant="outline" size="sm" onClick={clearAllFilters}>
                      Clear Filters
                    </Button>
                  ) : (
                    <Button size="sm" onClick={openCreateModal} className="gap-1.5">
                      <PlusCircle className="h-4 w-4" /> Add Highlight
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
            <div className="bg-card border border-border rounded-xl py-16 px-6 text-center max-w-lg mx-auto space-y-4">
              <Lock className="h-10 w-10 mx-auto text-muted-foreground/60" />
              <div className="space-y-1">
                <h3 className="text-lg font-headline font-bold">Your Reading Notebook</h3>
                <p className="text-sm text-muted-foreground">
                  Sign in to keep, edit, and organize your favorite lines from every story.
                </p>
              </div>
              <Link href="/auth/signin">
                <Button size="sm" className="px-6">Sign In</Button>
              </Link>
            </div>
          ) : isLoadingMine ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-7 w-7 animate-spin text-primary" />
            </div>
          ) : (
            renderCollection(
              filteredAnnotations,
              <div className="bg-card border border-dashed border-border rounded-xl py-16 px-6 text-center max-w-lg mx-auto space-y-3">
                <Quote className="h-10 w-10 mx-auto text-muted-foreground/50" />
                <h3 className="text-lg font-headline font-bold">
                  {activeFiltersCount > 0 ? 'No matching highlights' : 'Your collection is empty'}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {activeFiltersCount > 0
                    ? 'Clear your filters to view all of your highlights.'
                    : 'Highlight lines while reading a story, or add your first quote right now.'}
                </p>
                <div className="pt-2 flex flex-wrap justify-center gap-2">
                  {activeFiltersCount > 0 ? (
                    <Button variant="outline" size="sm" onClick={clearAllFilters}>
                      Clear Filters
                    </Button>
                  ) : (
                    <>
                      <Button size="sm" onClick={openCreateModal} className="gap-1.5">
                        <PlusCircle className="h-4 w-4" /> Add Highlight
                      </Button>
                      <Link href="/stories">
                        <Button variant="outline" size="sm">Browse Stories</Button>
                      </Link>
                    </>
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
            <div className="bg-card border border-dashed border-border rounded-xl py-16 px-6 text-center max-w-lg mx-auto space-y-3">
              <Bookmark className="h-10 w-10 mx-auto text-muted-foreground/50" />
              <h3 className="text-lg font-headline font-bold">
                {activeFiltersCount > 0 ? 'No matching saved highlights' : 'No saved highlights yet'}
              </h3>
              <p className="text-sm text-muted-foreground">
                Tap the bookmark icon on any quote to save it here for quick reading later.
              </p>
              {activeFiltersCount > 0 && (
                <div className="pt-2">
                  <Button variant="outline" size="sm" onClick={clearAllFilters}>
                    Clear Filters
                  </Button>
                </div>
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Create / Full Edit Highlight Dialog */}
      <Dialog
        open={isEditorOpen}
        onOpenChange={(open) => {
          setIsEditorOpen(open);
          if (!open) setEditingAnnotation(null);
        }}
      >
        <DialogContent className="sm:max-w-lg bg-background border-border">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl">
              {editingAnnotation ? 'Edit Highlight' : 'New Highlight'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {editingAnnotation
                ? 'Update the quote, story details, note, color, or who can see it.'
                : 'Save a favorite line from any story along with your own note.'}
            </DialogDescription>
          </DialogHeader>
          <HighlightEditorForm
            key={editingAnnotation?.id || 'new'}
            initial={editingAnnotation}
            storySuggestions={storySuggestions}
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
