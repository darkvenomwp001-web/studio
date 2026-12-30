'use client';

import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import NextImage from 'next/image';
import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Slider } from '@/components/ui/slider';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  ArrowLeft,
  ArrowRight,
  MessageSquare,
  ThumbsUp,
  X,
  ListOrdered,
  Loader2,
  Home,
  Sparkles,
  Lock,
  BookmarkCheck,
  Type,
  Palette,
  Users,
  Music,
  Wind,
  Plus,
  CheckCircle,
  Timer,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Search, 
  BookOpen,
  Maximize2,
  Minimize2,
  MousePointer2,
  RotateCcw,
  FileText,
  ShieldCheck,
  Eye,
  Volume2,
  VolumeX,
  Coffee,
  CloudRain,
  Sun,
  Moon,
  Monitor,
  EyeOff,
  Contrast,
  Zap,
  Scaling,
  MousePointer,
  Tally3,
  ShieldAlert,
  Library,
  Bird,
  Trees,
  CloudLightning,
  Hash,
  Info,
  WifiOff,
  Check,
  Globe,
  Eraser,
  HeartHandshake
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import type { Story, Chapter, Annotation, Comment as CommentType, User as AppUser } from '@/types'; 
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { cn, formatCompactNumber } from '@/lib/utils';
import { db, rtdb } from '@/lib/firebase';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import { ref, onValue } from 'firebase/database';
import { doc, getDoc, onSnapshot, updateDoc, Timestamp, addDoc, collection, serverTimestamp, increment, getDocs, query, where, limit, runTransaction } from 'firebase/firestore';
import { EditorContent, useEditor, BubbleMenu } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import TiptapUnderline from '@tiptap/extension-underline'
import TiptapHighlight from '@tiptap/extension-highlight'
import TextAlign from '@tiptap/extension-text-align'
import CharacterCount from '@tiptap/extension-character-count'
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import {
  getOfflineStory,
  isStorySavedOffline,
  saveStoryOffline,
  saveReadingProgress,
  prefetchNextChapterForLibraryStory,
  parseSafeTimestamp,
} from '@/lib/offline-db';
import { fetchChapterContent } from '@/lib/chapter-storage';
import { normalizeStoryCompendium } from '@/lib/compendium';
import {
  READ_ACTIVE_SECONDS,
  READ_SCROLL_RATIO,
  canRecordChapterRead,
  getMergedChapterViews,
  getMergedChapterVotes,
  recordQualifiedChapterRead,
  toggleChapterVote,
} from '@/lib/chapter-stats';
import { isAppOwner } from '@/lib/ownership';
import CharacterProfileView from '@/components/compendium/CharacterProfileView';
import ChapterSupportSheet from '@/components/story/ChapterSupportSheet';
import { hasConfiguredAuthorSupport } from '@/lib/author-support';

type FontSize = 'sm' | 'base' | 'lg' | 'xl';
type FontFamily = 'sans' | 'serif';
type LineHeight = 'tight' | 'normal' | 'loose';

const HIGHLIGHT_COLORS = [
    { name: 'Gold', value: '#fde047' },
    { name: 'Emerald', value: '#6ee7b7' },
    { name: 'Rose', value: '#f472b6' },
    { name: 'Blue', value: '#60a5fa' },
    { name: 'Purple', value: '#c084fc' },
];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return `rgba(253, 224, 71, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return `rgba(253, 224, 71, ${alpha})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function normalizeHighlightMatchText(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

type HighlightRect = { left: number; top: number; width: number; height: number };

function mergeClientRectsIntoContainer(
  rawRects: DOMRect[],
  container: HTMLElement
): HighlightRect[] {
  const mergedViewportRects: Array<{ left: number; top: number; right: number; bottom: number }> = [];
  for (const r of rawRects) {
    if (r.width <= 0.5 || r.height <= 1) continue;
    const cy = r.top + r.height / 2;
    const last = mergedViewportRects[mergedViewportRects.length - 1];
    if (last) {
      const lastHeight = last.bottom - last.top;
      const lastCy = last.top + lastHeight / 2;
      const sameLineThreshold = Math.max(8, Math.min(r.height, lastHeight) * 0.65);
      if (Math.abs(cy - lastCy) <= sameLineThreshold) {
        last.left = Math.min(last.left, r.left);
        last.right = Math.max(last.right, r.right);
        last.top = Math.min(last.top, r.top);
        last.bottom = Math.max(last.bottom, r.bottom);
        continue;
      }
    }
    mergedViewportRects.push({
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
    });
  }
  const containerRect = container.getBoundingClientRect();
  return mergedViewportRects.map((r) => ({
    left: r.left - containerRect.left,
    top: r.top - containerRect.top,
    width: Math.max(2, r.right - r.left),
    height: Math.max(12, r.bottom - r.top),
  }));
}

function findQuoteRectsInProse(
  proseRoot: HTMLElement,
  container: HTMLElement,
  quoteText: string,
  skipIfAlreadyMarked: boolean
): HighlightRect[] {
  const target = quoteText.replace(/\s+/g, ' ').trim();
  if (!target || target.length < 2) return [];

  const walker = document.createTreeWalker(proseRoot, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const parent = n.parentElement;
      if (!parent || parent.closest('.discussion-node')) {
        return NodeFilter.FILTER_REJECT;
      }
      if (!n.nodeValue) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const segments: Array<{ node: Text; start: number; end: number; rawOffsets: number[] }> = [];
  let normalized = '';
  let lastWasSpace = true;
  let cur: Node | null;

  while ((cur = walker.nextNode())) {
    const txt = cur as Text;
    const raw = txt.nodeValue || '';
    const start = normalized.length;
    const rawOffsets: number[] = [];
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (/\s/.test(ch)) {
        if (!lastWasSpace) {
          normalized += ' ';
          rawOffsets.push(i);
          lastWasSpace = true;
        }
      } else {
        normalized += ch;
        rawOffsets.push(i);
        lastWasSpace = false;
      }
    }
    const end = normalized.length;
    if (end > start) {
      segments.push({ node: txt, start, end, rawOffsets });
    }
  }

  const matchIdx = normalized.indexOf(target);
  if (matchIdx === -1) return [];
  const matchEnd = matchIdx + target.length;

  let loNode: Text | null = null;
  let loOffset = 0;
  let hiNode: Text | null = null;
  let hiOffset = 0;

  for (const seg of segments) {
    if (!loNode && matchIdx >= seg.start && matchIdx < seg.end) {
      loNode = seg.node;
      loOffset = seg.rawOffsets[matchIdx - seg.start] ?? 0;
    }
    if (matchEnd > seg.start && matchEnd <= seg.end) {
      hiNode = seg.node;
      const idxInSeg = matchEnd - seg.start - 1;
      hiOffset = (seg.rawOffsets[idxInSeg] ?? 0) + 1;
      break;
    }
  }

  if (!loNode || !hiNode || !loNode.isConnected || !hiNode.isConnected) return [];
  if (
    skipIfAlreadyMarked &&
    loNode.parentElement?.closest('mark') &&
    hiNode.parentElement?.closest('mark')
  ) {
    return [];
  }

  try {
    const range = document.createRange();
    range.setStart(loNode, Math.max(0, Math.min(loOffset, loNode.length)));
    range.setEnd(hiNode, Math.max(0, Math.min(hiOffset, hiNode.length)));
    return mergeClientRectsIntoContainer(Array.from(range.getClientRects()), container);
  } catch {
    return [];
  }
}

const AMBIENT_SOUNDS = [
    { id: 'none', icon: VolumeX, label: 'Silent', url: '' },
    { id: 'lofi', icon: Coffee, label: 'Lo-fi', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3' },
    { id: 'rain', icon: CloudRain, label: 'Rain', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3' },
    { id: 'forest', icon: Trees, label: 'Night Forest', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3' },
    { id: 'birds', icon: Bird, label: 'Birds', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3' },
    { id: 'storm', icon: CloudLightning, label: 'Storm', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3' },
    { id: 'library', icon: Library, label: 'Library', url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-6.mp3' },
];

function getDisclaimerHash(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

export default function ChapterReaderClient({ storyId, chapterId }: { storyId: string, chapterId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user: currentUser, addToLibrary, removeFromLibrary, authLoading, addNotification } = useAuth();
  const { showIsland } = useDynamicIsland();
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();
  const isOnline = useOnlineStatus();
  const isOffline = !isOnline;

  // Resolve storyId & chapterId safely even when booted from an offline SW shell
  const [resolvedIds, setResolvedIds] = useState<{ storyId: string; chapterId: string }>({
    storyId,
    chapterId,
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const match = window.location.pathname.match(/^\/stories\/([^/]+)\/read\/([^/]+)/);
      if (match) {
        const pathStoryId = decodeURIComponent(match[1]);
        const pathChapterId = decodeURIComponent(match[2]);
        setResolvedIds({ storyId: pathStoryId, chapterId: pathChapterId });
        return;
      }
    }
    setResolvedIds({ storyId, chapterId });
  }, [storyId, chapterId, pathname]);

  const activeStoryId = resolvedIds.storyId;
  const activeChapterId = resolvedIds.chapterId;

  const [story, setStory] = useState<Story | null>(null);
  const [currentChapter, setCurrentChapter] = useState<Chapter | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [offlineNotSaved, setOfflineNotSaved] = useState(false);
  
  const [controlsVisible, setControlsVisible] = useState(true);
  const lastScrollY = useRef(0);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const menuOpenAtPointerDownRef = useRef(false);
  const [isTocOpen, setIsTocOpen] = useState(false);
  const [readerDrawerTab, setReaderDrawerTab] = useState<'chapters' | 'characters' | 'about'>('chapters');
  const [selectedDrawerCharId, setSelectedDrawerCharId] = useState<string | null>(null);
  const [isModesOpen, setIsModesOpen] = useState(false);
  const [isStyleOpen, setIsStyleOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);

  const publishedCharacters = useMemo(() => {
    if (!story?.compendium) return [];
    return normalizeStoryCompendium(story.compendium, story.notes).characters.filter(
      (c) => c.isPublishedToReaders !== false
    );
  }, [story]);

  const activeDrawerCharacter = useMemo(() => {
    if (publishedCharacters.length === 0) return null;
    return publishedCharacters.find((c) => c.id === selectedDrawerCharId) || publishedCharacters[0];
  }, [publishedCharacters, selectedDrawerCharId]);
  const [readingProgress, setReadingProgress] = useState(0);
  const [isAccessGranted, setIsAccessGranted] = useState(false);
  const [accessReason, setAccessReason] = useState<'locked' | 'scheduled' | 'exclusive' | 'none'>('none');
  const [isVoting, setIsVoting] = useState(false);
  const [isSupportSheetOpen, setIsSupportSheetOpen] = useState(false);
  const [supportInitialTab, setSupportInitialTab] = useState<'support' | 'unlock'>('support');
  const [authorSupportProfile, setAuthorSupportProfile] = useState<AppUser | null>(null);
  const [isLoadingAuthorSupport, setIsLoadingAuthorSupport] = useState(false);

  // Discussion Node state
  const [paragraphCommentCounts, setParagraphCommentCounts] = useState<Record<string, number>>({});

  // Disclaimer System State
  const [isDisclaimerOpen, setIsDisclaimerOpen] = useState(false);

  // Real-time chapter reads & votes counters (concurrency-safe via chapterStats)
  const [liveChapterViews, setLiveChapterViews] = useState<number | null>(null);
  const [liveChapterVotes, setLiveChapterVotes] = useState<number | null>(null);
  const [hasLiveVote, setHasLiveVote] = useState(false);
  const countedReadKeyRef = useRef<string | null>(null);
  const readEngagementRef = useRef<{
    key: string;
    activeSeconds: number;
    scrollSatisfied: boolean;
    committing: boolean;
    committed: boolean;
  }>({
    key: '',
    activeSeconds: 0,
    scrollSatisfied: false,
    committing: false,
    committed: false,
  });

  // Highlight States
  const [isAnnotationDialogOpen, setIsAnnotationDialogOpen] = useState(false);
  const [selectedText, setSelectedText] = useState('');
  const [inAppSelection, setInAppSelection] = useState<{
    rects: Array<{ left: number; top: number; width: number; height: number }>;
    startHandle: { x: number; y: number; height: number };
    endHandle: { x: number; y: number; height: number };
    text: string;
    top: number;
    left: number;
  } | null>(null);
  const proseOverlayRef = useRef<HTMLDivElement | null>(null);
  const shieldAnchorCaretRef = useRef<{ node: Text; offset: number } | null>(null);
  const shieldFocusCaretRef = useRef<{ node: Text; offset: number } | null>(null);
  const shieldOrderedRangeRef = useRef<{
    lo: { node: Text; offset: number };
    hi: { node: Text; offset: number };
  } | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressNextClickRef = useRef(false);
  const dragHandleRef = useRef<'start' | 'end' | 'longpress' | null>(null);
  const longPressWordBoundsRef = useRef<{
    lo: { node: Text; offset: number };
    hi: { node: Text; offset: number };
  } | null>(null);
  const mouseDragPendingRef = useRef<{ x: number; y: number } | null>(null);
  const rafSelectionFrameRef = useRef<number | null>(null);
  const pendingDragPointRef = useRef<{ x: number; y: number } | null>(null);
  const [annotationNote, setAnnotationNote] = useState('');
  const [selectedColor, setSelectedColor] = useState(HIGHLIGHT_COLORS[0].value);
  const [annotationVisibility, setAnnotationVisibility] = useState<'public' | 'private'>('public');
  const [isSavingAnnotation, setIsSavingAnnotation] = useState(false);
  const [activePreviewHighlight, setActivePreviewHighlight] = useState<{
    text: string;
    color: string;
    rects: HighlightRect[];
    lo?: { node: Text; offset: number } | null;
    hi?: { node: Text; offset: number } | null;
  } | null>(null);
  const [savedChapterHighlights, setSavedChapterHighlights] = useState<
    Array<{ id: string; text: string; color: string }>
  >([]);
  const [savedOverlayRects, setSavedOverlayRects] = useState<
    Array<{ id: string; color: string; rects: HighlightRect[] }>
  >([]);
  const [hiddenHighlightIds, setHiddenHighlightIds] = useState<string[]>([]);
  const pendingEditorRangeRef = useRef<{ from: number; to: number } | null>(null);
  const highlightSavedRef = useRef(false);

  // Style States
  const [fontSize, setFontSize] = useState<FontSize>('base');
  const [fontFamily, setFontFamily] = useState<FontFamily>('sans');
  const [lineHeight, setLineHeight] = useState<LineHeight>('normal');
  const [layoutWidth, setLayoutWidth] = useState<'normal' | 'wide'>('normal');
  const [isNightPortalActive, setIsNightPortalActive] = useState(false);
  const [autoScrollSpeed, setAutoScrollSpeed] = useState(0);
  const [ambientSound, setAmbientSound] = useState('none');
  
  // Reading Improvement System states
  const [isEyeStrainGuard, setIsEyeStrainGuard] = useState(false);
  const [isHighContrast, setIsHighContrast] = useState(false);
  const [isLineFocus, setIsLineFocus] = useState(false);
  const [isParchmentMode, setIsParchmentMode] = useState(false);
  const [isInteractionLocked, setIsInteractionLocked] = useState(false);
  const [isZenFocus, setIsZenFocus] = useState(false);

  // Type Improvements states
  const [letterSpacing, setLetterSpacing] = useState<'normal' | 'wide'>('normal');
  const [customFontName, setCustomFontName] = useState('');

  // Atmosphere Improvements states
  const [atmosphereVolume, setAtmosphereVolume] = useState(30);
  const [isVignette, setIsVignette] = useState(false);
  const [pageTheme, setPageTheme] = useState<'default' | 'warm' | 'dark' | 'black'>('default');
  
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // High-Velocity Swipe Hub
  const touchStartY = useRef(0);
  const touchStartX = useRef(0);

  const editor = useEditor({
    extensions: [
        StarterKit, 
        TiptapUnderline, 
        TiptapHighlight.configure({ multicolor: true }),
        TextAlign.configure({ types: ['heading', 'paragraph'] }),
        CharacterCount,
    ],
    content: '',
    editable: false,
    immediatelyRender: false,
  });

  const scanParagraphComments = useCallback(async () => {
    if (!activeStoryId || !activeChapterId || isOffline) {
      if (isOffline) setParagraphCommentCounts({});
      return;
    }
    try {
        const q = query(collection(db, 'comments'), where('storyId', '==', activeStoryId), where('chapterId', '==', activeChapterId));
        const snap = await getDocs(q);
        const counts: Record<string, number> = {};
        snap.forEach(d => {
            const comment = d.data() as CommentType;
            if (comment.quote) {
                counts[comment.quote] = (counts[comment.quote] || 0) + 1;
            }
        });
        setParagraphCommentCounts(counts);
    } catch (e) { console.error(e); }
  }, [activeStoryId, activeChapterId, isOffline]);

  useEffect(() => {
    if (editor && currentChapter) {
      const cleanedContent = (currentChapter.content || '').replace(
        /(?:<p(?:\s[^>]*)?>\s*(?:<br\s*\/?>|&nbsp;|\u00a0|\s)*<\/p>\s*)+$/gi,
        ''
      );
      editor.commands.setContent(cleanedContent, false);
      scanParagraphComments();
    }
  }, [editor, currentChapter?.id, currentChapter?.content, scanParagraphComments]);

  useEffect(() => {
    if (!editor) return;
    const readerCommentsEnabled = story?.allowComments !== false;
    
    const scanDOM = () => {
        const paragraphs = document.querySelectorAll('.ProseMirror p');
        paragraphs.forEach(p => {
            const text = p.textContent?.trim() || '';
            if (!text) return;
            
            const count = paragraphCommentCounts[text];
            if (count && !isOffline && readerCommentsEnabled) {
                p.setAttribute('data-has-comments', 'true');
                if (!p.querySelector('.discussion-node')) {
                    const node = document.createElement('div');
                    node.className = 'discussion-node';
                    node.appendChild(document.createTextNode('💬 '));
                    const countSpan = document.createElement('span');
                    countSpan.className = 'text-[9px] font-black';
                    countSpan.textContent = String(Number(count) || 0);
                    node.appendChild(countSpan);
                    node.onclick = (e) => {
                        e.stopPropagation();
                        router.push(`/stories/${activeStoryId}/read/${activeChapterId}/comments?quote=${encodeURIComponent(text)}`);
                    };
                    p.appendChild(node);
                }
            } else {
                p.removeAttribute('data-has-comments');
                p.querySelector('.discussion-node')?.remove();
            }
        });
    };

    scanDOM();
  }, [editor, paragraphCommentCounts, activeStoryId, activeChapterId, router, isOffline, story?.allowComments]);

  const wordCount = useMemo(() => {
    const wordsFn = editor?.storage?.characterCount?.words;
    return typeof wordsFn === 'function' ? wordsFn() || 0 : 0;
  }, [editor]);
  const totalMinutes = useMemo(() => Math.max(1, Math.round(wordCount / 225)), [wordCount]);
  const minutesLeft = useMemo(() => Math.max(0, Math.round(totalMinutes * (1 - readingProgress / 100))), [totalMinutes, readingProgress]);

  useEffect(() => {
    if (isLoading || ambientSound === 'none' || isOffline) {
        if (audioRef.current) audioRef.current.pause();
        return;
    }

    if (!audioRef.current) {
        audioRef.current = new Audio();
        audioRef.current.loop = true;
    }

    const sound = AMBIENT_SOUNDS.find(s => s.id === ambientSound);
    if (sound?.url) {
        audioRef.current.src = sound.url;
        audioRef.current.volume = atmosphereVolume / 100;
        audioRef.current.play().catch(() => console.warn("Audio blocked by browser."));
    }

    return () => {
        if (audioRef.current) audioRef.current.pause();
    };
  }, [ambientSound, isLoading, isOffline]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = Math.max(0, Math.min(1, atmosphereVolume / 100));
    }
  }, [atmosphereVolume]);

  const filteredChapters = useMemo(() => {
    const chapters = [...(story?.chapters || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
    if (!searchTerm.trim()) return chapters;
    const term = searchTerm.toLowerCase();
    return chapters.filter(
      (ch) =>
        (ch.title || '').toLowerCase().includes(term) ||
        (ch.content || '').toLowerCase().includes(term)
    );
  }, [story, searchTerm]);

  const isChapterSearchActive = isSearchFocused || searchTerm.trim().length > 0;

  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = docHeight > 0 ? (currentScrollY / docHeight) * 100 : 100;
      setReadingProgress(Math.min(100, Math.max(0, progress)));

      if (!isTocOpen && !isModesOpen && !isStyleOpen && !isInteractionLocked) {
        const delta = currentScrollY - lastScrollY.current;
        if (delta > 12 && currentScrollY > 80) {
          setControlsVisible(false);
        } else if (currentScrollY <= 16) {
          setControlsVisible(true);
        }
      }
      lastScrollY.current = currentScrollY;
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isTocOpen, isModesOpen, isStyleOpen, isInteractionLocked]);

  const sortedChapters = useMemo(() => {
      if (!story) return [];
      return [...story.chapters].sort((a,b) => a.order - b.order);
  }, [story]);

  const nextChapterId = useMemo(() => {
      if (!currentChapter) return null;
      return sortedChapters.find(c => c.order > (currentChapter.order || 0))?.id;
  }, [sortedChapters, currentChapter]);

  const prevChapterId = useMemo(() => {
      if (!currentChapter) return null;
      return [...sortedChapters].reverse().find(c => c.order < (currentChapter.order || 0))?.id;
  }, [sortedChapters, currentChapter]);

  const navigateToChapter = useCallback((targetChapterId: string) => {
    if (!targetChapterId || !activeStoryId) return;
    const nextPath = `/stories/${activeStoryId}/read/${targetChapterId}`;
    if (isOffline) {
      setResolvedIds({ storyId: activeStoryId, chapterId: targetChapterId });
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', nextPath);
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    } else {
      router.push(nextPath);
    }
  }, [activeStoryId, isOffline, router]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (isInteractionLocked) return;
    touchStartY.current = e.targetTouches[0].clientY;
    touchStartX.current = e.targetTouches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const activeNativeSelection =
      typeof window !== 'undefined' && (window.getSelection()?.toString() || '').trim().length > 0;
    if (isInteractionLocked || dragHandleRef.current || inAppSelection || activeNativeSelection) return;
    const touchEndY = e.changedTouches[0].clientY;
    const touchEndX = e.changedTouches[0].clientX;
    const diffY = touchStartY.current - touchEndY;
    const diffX = touchStartX.current - touchEndX;

    const threshold = 120;
    const isAtBottom = window.innerHeight + window.scrollY >= document.body.offsetHeight - 50;
    const isAtTop = window.scrollY <= 50;

    if (Math.abs(diffY) > Math.abs(diffX) && Math.abs(diffY) > threshold) {
        if (diffY > 0 && isAtBottom && nextChapterId) {
            navigateToChapter(nextChapterId);
        } else if (diffY < 0 && isAtTop && prevChapterId) {
            navigateToChapter(prevChapterId);
        }
    }
  };

  const toggleControls = () => {
      if (isInteractionLocked) return;
      setControlsVisible((prev) => !prev);
  };

  const handleReaderPointerDown = (e: React.PointerEvent) => {
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
    menuOpenAtPointerDownRef.current = isTocOpen || isModesOpen || isStyleOpen;
  };

  const handleManuscriptClick = (e: React.MouseEvent) => {
    if (isInteractionLocked) return;

    if (pointerDownPosRef.current) {
      const dist = Math.hypot(
        e.clientX - pointerDownPosRef.current.x,
        e.clientY - pointerDownPosRef.current.y
      );
      pointerDownPosRef.current = null;
      if (dist > 10) return;
    }

    if (menuOpenAtPointerDownRef.current) {
      menuOpenAtPointerDownRef.current = false;
      return;
    }

    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }

    const target =
      e.target instanceof Element
        ? e.target
        : e.target instanceof Node
          ? e.target.parentElement
          : null;
    if (!target) return;

    if (
      target.closest(
        'header, footer, button, a, input, textarea, [role="dialog"], [role="menuitem"], .tippy-box, .discussion-node, [data-radix-popper-content-wrapper], [data-in-app-action-bar], [data-shield-handle]'
      )
    ) {
      return;
    }

    if (inAppSelection) {
      clearInAppSelection();
      return;
    }

    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) return;
    toggleControls();
  };

  useEffect(() => {
    if (autoScrollSpeed <= 0) return;
    const interval = setInterval(() => { window.scrollBy({ top: 1, behavior: 'auto' }); }, 100 / autoScrollSpeed);
    return () => clearInterval(interval);
  }, [autoScrollSpeed]);

  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;

  const applyStoryData = useCallback((storyData: Story) => {
    const activeUser = currentUserRef.current;
    setStory(storyData);
    setOfflineNotSaved(false);

    const trimmedDisclaimer = (storyData.disclaimer || '').trim();
    if (trimmedDisclaimer && typeof sessionStorage !== 'undefined') {
      const disclaimerKey = `disclaimer-seen-${activeStoryId}-${getDisclaimerHash(trimmedDisclaimer)}`;
      if (!sessionStorage.getItem(disclaimerKey)) {
        setIsDisclaimerOpen(true);
      }
    } else {
      setIsDisclaimerOpen(false);
    }

    const chapters = storyData.chapters || [];
    const chapterData =
      chapters.find(c => c.id === activeChapterId) ||
      [...chapters].sort((a, b) => a.order - b.order)[0];

    if (chapterData) {
      setCurrentChapter(chapterData);
      if (chapterData.hasExternalContent && !chapterData.content && !isOffline) {
        fetchChapterContent(storyData.id, chapterData)
          .then((loadedHtml) => {
            if (!loadedHtml) return;
            setCurrentChapter((prev) =>
              prev && prev.id === chapterData.id ? { ...prev, content: loadedHtml } : prev
            );
          })
          .catch(() => {});
      }
      const authorId = storyData.author?.id;
      const isOwner = activeUser && authorId && (authorId === activeUser.id || storyData.collaboratorIds?.includes(activeUser.id));
      let hasAccess = false;
      let reason: 'locked' | 'scheduled' | 'exclusive' | 'none' = 'none';

      if (isOwner) {
        hasAccess = true;
      } else {
        if (chapterData.scheduledAt) {
          const scheduledTime = parseSafeTimestamp(chapterData.scheduledAt);
          if (scheduledTime && scheduledTime > new Date()) {
            reason = 'scheduled';
          } else {
            hasAccess = true;
          }
        }
        if (chapterData.accessType === 'exclusive') {
          if (activeUser && chapterData.invitedUserIds?.includes(activeUser.id)) {
            hasAccess = true;
          } else {
            hasAccess = false;
            reason = 'exclusive';
          }
        } else if (!chapterData.scheduledAt || reason !== 'scheduled') {
          if (chapterData.status === 'Published' || chapterData.accessType === 'premium') {
            hasAccess = true;
          } else {
            reason = 'locked';
          }
        }
      }

      setIsAccessGranted(hasAccess);
      setAccessReason(reason);

      if (hasAccess) {
        saveReadingProgress({
          storyId: storyData.id,
          chapterId: chapterData.id,
          chapterTitle: chapterData.title,
          chapterOrder: chapterData.order,
          scrollProgress: 0,
        }).catch(() => {});
      }
    } else {
      if (isOffline) {
        setOfflineNotSaved(true);
      } else {
        router.push(`/stories/${activeStoryId}`);
      }
    }
  }, [activeStoryId, activeChapterId, isOffline, router]);

  useEffect(() => {
    if (!activeStoryId || !activeChapterId) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setOfflineNotSaved(false);

    const loadFromOffline = async () => {
      const offlineStory = await getOfflineStory(activeStoryId);
      if (cancelled) return;
      if (offlineStory) {
        applyStoryData(offlineStory);
      } else {
        setStory(null);
        setCurrentChapter(null);
        setOfflineNotSaved(true);
      }
      setIsLoading(false);
    };

    if (isOffline) {
      loadFromOffline();
      return () => {
        cancelled = true;
      };
    }

    const storyDocRef = doc(db, 'stories', activeStoryId);
    const unsubscribeStory = onSnapshot(
      storyDocRef,
      async (docSnap) => {
        if (cancelled) return;
        if (docSnap.exists()) {
          const storyData = { id: docSnap.id, ...docSnap.data() } as Story;
          applyStoryData(storyData);
          // Keep existing offline copy refreshed if already saved to device
          if (await isStorySavedOffline(activeStoryId)) {
            saveStoryOffline(storyData).catch(() => {});
          }
          setIsLoading(false);
        } else {
          await loadFromOffline();
        }
      },
      async () => {
        if (!cancelled) {
          await loadFromOffline();
        }
      }
    );

    return () => {
      cancelled = true;
      unsubscribeStory();
    };
  }, [activeStoryId, activeChapterId, isOffline, applyStoryData]);

  // Fetch author's reader-support & PH donation configuration when online
  useEffect(() => {
    const authorId = story?.author?.id;
    if (!authorId || isOffline || !db) {
      setAuthorSupportProfile(null);
      return;
    }
    let cancelled = false;
    setIsLoadingAuthorSupport(true);
    getDoc(doc(db, 'users', authorId))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          setAuthorSupportProfile({ id: snap.id, ...snap.data() } as AppUser);
        } else {
          setAuthorSupportProfile(null);
        }
      })
      .catch(() => {
        if (!cancelled) setAuthorSupportProfile(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingAuthorSupport(false);
      });
    return () => {
      cancelled = true;
    };
  }, [story?.author?.id, isOffline]);

  // Persist scroll reading progress periodically
  useEffect(() => {
    if (!story || !currentChapter || !isAccessGranted) return;
    const timer = setTimeout(() => {
      saveReadingProgress({
        storyId: story.id,
        chapterId: currentChapter.id,
        chapterTitle: currentChapter.title,
        chapterOrder: currentChapter.order,
        scrollProgress: Math.round(readingProgress),
      }).catch(() => {});
    }, 1000);
    return () => clearTimeout(timer);
  }, [story?.id, currentChapter?.id, currentChapter?.title, currentChapter?.order, readingProgress, isAccessGranted]);

  // Automatically fetch & cache the next chapter in the background when reading a library story online
  useEffect(() => {
    if (isOffline || !story || !currentChapter) return;
    const isStoryInUserLibrary = currentUser?.readingList?.some(item => item && item.id === story.id);
    if (!isStoryInUserLibrary) return;

    prefetchNextChapterForLibraryStory(story, currentChapter.id).catch(() => {});
  }, [isOffline, story, currentChapter?.id, currentUser?.readingList]);

  // Live chapter reads & votes subscription (synchronized across 50–100+ concurrent readers & Studio)
  useEffect(() => {
    const activeDb = db;
    if (isOffline || !activeDb || !activeStoryId || !activeChapterId) {
      setLiveChapterViews(null);
      setLiveChapterVotes(null);
      return;
    }
    const statsRef = doc(activeDb, 'stories', activeStoryId, 'chapterStats', activeChapterId);
    const unsubscribe = onSnapshot(
      statsRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setLiveChapterViews(typeof data.views === 'number' ? data.views : 0);
          setLiveChapterVotes(typeof data.votes === 'number' ? data.votes : 0);
        } else {
          setLiveChapterViews(0);
          setLiveChapterVotes(0);
        }
      },
      () => {
        // Ignore read errors gracefully
      }
    );
    return () => unsubscribe();
  }, [isOffline, activeStoryId, activeChapterId]);

  // Live per-user vote receipt subscription (instant cross-tab/device vote state sync)
  useEffect(() => {
    const activeDb = db;
    if (isOffline || !activeDb || !activeStoryId || !activeChapterId || !currentUser?.id) {
      setHasLiveVote(false);
      return;
    }
    const voteRef = doc(
      activeDb,
      'stories',
      activeStoryId,
      'chapterStats',
      activeChapterId,
      'votes',
      currentUser.id
    );
    const unsubscribe = onSnapshot(
      voteRef,
      (snap) => {
        setHasLiveVote(snap.exists());
      },
      () => {
        // Ignore vote receipt listener errors gracefully
      }
    );
    return () => unsubscribe();
  }, [isOffline, activeStoryId, activeChapterId, currentUser?.id]);

  // Secure engagement-gated atomic +1 read counter:
  // - Signed-in accounts only (including authors & collaborators)
  // - 24h per-account per-chapter server-enforced cooldown (viewReceipts)
  // - Requires 15s active visible tab time + 30% scroll (or short chapter fitting viewport)
  // - Atomic writeBatch with FieldValue.increment(1) for 50–100+ concurrent readers
  useEffect(() => {
    const activeDb = db;
    const viewerId = currentUser?.id;
    if (isOffline || !activeDb || !isAccessGranted || !viewerId || !story || !currentChapter) return;
    const isReadablePublic =
      (story.visibility === 'Public' || story.visibility === 'Unlisted') &&
      currentChapter.status === 'Published';
    if (!isReadablePublic) return;

    const readKey = `${viewerId}:${story.id}:${currentChapter.id}`;
    if (countedReadKeyRef.current === readKey) return;

    if (readEngagementRef.current.key !== readKey) {
      readEngagementRef.current = {
        key: readKey,
        activeSeconds: 0,
        scrollSatisfied: false,
        committing: false,
        committed: false,
      };
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setInterval> | null = null;
    let cleanupScroll: (() => void) | null = null;

    const checkScrollSatisfied = () => {
      if (readEngagementRef.current.key !== readKey || readEngagementRef.current.scrollSatisfied) return;
      const docHeight = document.documentElement.scrollHeight;
      const winHeight = window.innerHeight;
      const scrollable = docHeight - winHeight;
      if (scrollable <= 24) {
        readEngagementRef.current.scrollSatisfied = true;
        return;
      }
      const ratio = window.scrollY / scrollable;
      if (ratio >= READ_SCROLL_RATIO || window.scrollY + winHeight >= docHeight - 60) {
        readEngagementRef.current.scrollSatisfied = true;
      }
    };

    const tryCommitQualifiedRead = async () => {
      const state = readEngagementRef.current;
      if (
        cancelled ||
        state.key !== readKey ||
        state.committed ||
        state.committing ||
        !state.scrollSatisfied ||
        state.activeSeconds < READ_ACTIVE_SECONDS
      ) {
        return;
      }
      state.committing = true;
      countedReadKeyRef.current = readKey;
      try {
        await recordQualifiedChapterRead({
          firestore: activeDb,
          storyId: story.id,
          chapterId: currentChapter.id,
          userId: viewerId,
        });
        state.committed = true;
        if (timerId) {
          clearInterval(timerId);
          timerId = null;
        }
        if (cleanupScroll) {
          cleanupScroll();
          cleanupScroll = null;
        }
      } catch (err: any) {
        const code = err?.code || '';
        // If blocked by 24h cooldown or permission rules, stop retrying for this view session
        if (code === 'permission-denied' || code === 'failed-precondition') {
          state.committed = true;
        } else {
          countedReadKeyRef.current = null;
        }
      } finally {
        state.committing = false;
      }
    };

    const startTracking = async () => {
      try {
        const eligible = await canRecordChapterRead({
          firestore: activeDb,
          storyId: story.id,
          chapterId: currentChapter.id,
          userId: viewerId,
        });
        if (cancelled) return;
        if (!eligible) {
          countedReadKeyRef.current = readKey;
          readEngagementRef.current.committed = true;
          return;
        }
      } catch (err: any) {
        const code = err?.code || '';
        // Stop cleanly if rules reject receipt read (avoids firing a second doomed writeBatch)
        if (code === 'permission-denied' || code === 'failed-precondition') {
          countedReadKeyRef.current = readKey;
          readEngagementRef.current.committed = true;
          return;
        }
        if (cancelled) return;
      }

      const onScroll = () => {
        checkScrollSatisfied();
        void tryCommitQualifiedRead();
      };
      checkScrollSatisfied();
      window.addEventListener('scroll', onScroll, { passive: true });
      cleanupScroll = () => window.removeEventListener('scroll', onScroll);

      timerId = setInterval(() => {
        if (cancelled || document.visibilityState !== 'visible') return;
        const state = readEngagementRef.current;
        if (state.key !== readKey || state.committed) return;
        state.activeSeconds += 1;
        checkScrollSatisfied();
        void tryCommitQualifiedRead();
      }, 1000);
    };

    void startTracking();

    return () => {
      cancelled = true;
      if (timerId) clearInterval(timerId);
      if (cleanupScroll) cleanupScroll();
    };
  }, [
    isOffline,
    isAccessGranted,
    currentUser?.id,
    story?.id,
    story?.visibility,
    currentChapter?.id,
    currentChapter?.status,
  ]);

  const handleAcceptDisclaimer = () => {
      const trimmedDisclaimer = (story?.disclaimer || '').trim();
      if (trimmedDisclaimer && typeof sessionStorage !== 'undefined') {
        const disclaimerKey = `disclaimer-seen-${activeStoryId}-${getDisclaimerHash(trimmedDisclaimer)}`;
        sessionStorage.setItem(disclaimerKey, 'true');
      }
      setIsDisclaimerOpen(false);
  };

  const hasLegacyVote = Boolean(
    currentUser?.id && currentChapter?.voterIds?.includes(currentUser.id)
  );
  const hasVotedCurrentChapter = hasLiveVote || hasLegacyVote;
  const displayedChapterViews = getMergedChapterViews(currentChapter?.views, liveChapterViews);
  const displayedChapterVotes = getMergedChapterVotes(currentChapter?.votes, liveChapterVotes);

  const handleVoteClick = async () => {
    if (isOffline) {
      toast({ title: "Unavailable Offline", description: "You cannot vote while offline.", variant: "destructive" });
      return;
    }
    if (!currentUser?.id) {
      router.push('/auth/signin');
      return;
    }
    if (!story || !currentChapter || isVoting) return;

    const activeDb = db;
    if (!activeDb) return;

    if (hasLegacyVote && !hasLiveVote) {
      const canEditStory =
        story.author?.id === currentUser.id ||
        (Array.isArray(story.collaboratorIds) && story.collaboratorIds.includes(currentUser.id)) ||
        isAppOwner(currentUser);

      if (!canEditStory) {
        toast({
          title: "Vote Already Counted",
          description: "Your earlier vote is already counted for this chapter.",
        });
        return;
      }

      const prevStory = story;
      const prevChapter = currentChapter;
      const updatedChapters = (story.chapters || []).map((ch) => {
        if (ch.id !== currentChapter.id) return ch;
        const prevVoterIds = Array.isArray(ch.voterIds) ? ch.voterIds : [];
        const nextVoterIds = prevVoterIds.filter((id) => id !== currentUser.id);
        const baseVotes = typeof ch.votes === 'number' && Number.isFinite(ch.votes) ? ch.votes : prevVoterIds.length;
        return {
          ...ch,
          voterIds: nextVoterIds,
          votes: Math.max(0, baseVotes - 1),
        };
      });
      const updatedCurrent = updatedChapters.find((ch) => ch.id === currentChapter.id) || currentChapter;

      setIsVoting(true);
      setStory({ ...story, chapters: updatedChapters });
      setCurrentChapter(updatedCurrent);

      try {
        await updateDoc(doc(activeDb, 'stories', story.id), {
          chapters: updatedChapters,
        });
      } catch {
        setStory(prevStory);
        setCurrentChapter(prevChapter);
        toast({
          title: "Could Not Update Vote",
          description: "Please try again in a moment.",
          variant: "destructive",
        });
      } finally {
        setIsVoting(false);
      }
      return;
    }

    const currentlyVoted = hasLiveVote;
    setIsVoting(true);
    setHasLiveVote(!currentlyVoted);
    setLiveChapterVotes((prev) => Math.max(0, (prev ?? 0) + (currentlyVoted ? -1 : 1)));

    try {
      await toggleChapterVote({
        firestore: activeDb,
        storyId: story.id,
        chapterId: currentChapter.id,
        userId: currentUser.id,
        currentlyVoted,
      });

      if (!currentlyVoted && story.author?.id && story.author.id !== currentUser.id) {
        addNotification({
          userId: story.author.id,
          type: 'reaction',
          message: `voted for "${currentChapter.title}" in your story "${story.title}".`,
          link: `/stories/${story.id}/read/${currentChapter.id}`,
          actor: {
            id: currentUser.id,
            username: currentUser.username || 'reader',
            displayName: currentUser.displayName || currentUser.username || 'Reader',
            avatarUrl: currentUser.avatarUrl || '',
          },
        }).catch(() => {});
      }
    } catch {
      setHasLiveVote(currentlyVoted);
      setLiveChapterVotes((prev) => Math.max(0, (prev ?? 0) + (currentlyVoted ? 1 : -1)));
      toast({
        title: "Could Not Update Vote",
        description: "Please try again in a moment.",
        variant: "destructive",
      });
    } finally {
      setIsVoting(false);
    }
  };

  const handleLibraryAction = () => {
    if (isOffline) {
      toast({ title: "Unavailable Offline", description: "Library changes require an internet connection.", variant: "destructive" });
      return;
    }
    if (!story || !currentUser) { router.push('/auth/signin'); return; }
    const isInLib = currentUser.readingList?.some(item => item && item.id === story.id);
    if (isInLib) removeFromLibrary(story.id);
    else addToLibrary(story);
  };

  const isCopyProtected = Boolean(story?.protectCopying);
  const commentsEnabled = story?.allowComments !== false;
  const highlightsEnabled = story?.allowHighlights !== false;

  const compareShieldCarets = (
    a: { node: Text; offset: number },
    b: { node: Text; offset: number }
  ): number => {
    if (a.node === b.node) return a.offset - b.offset;
    const pos = a.node.compareDocumentPosition(b.node);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  };

  const clearInAppSelection = useCallback(() => {
    dragHandleRef.current = null;
    mouseDragPendingRef.current = null;
    pendingDragPointRef.current = null;
    if (rafSelectionFrameRef.current !== null) {
      cancelAnimationFrame(rafSelectionFrameRef.current);
      rafSelectionFrameRef.current = null;
    }
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    shieldAnchorCaretRef.current = null;
    shieldFocusCaretRef.current = null;
    shieldOrderedRangeRef.current = null;
    setInAppSelection(null);
  }, []);

  const syncShieldOverlay = useCallback(() => {
    const container = proseOverlayRef.current;
    const anchor = shieldAnchorCaretRef.current;
    const focus = shieldFocusCaretRef.current;
    if (!container || !anchor || !focus || !anchor.node.isConnected || !focus.node.isConnected) {
      setInAppSelection(null);
      return;
    }

    const cmp = compareShieldCarets(anchor, focus);
    const lo = cmp <= 0 ? anchor : focus;
    const hi = cmp <= 0 ? focus : anchor;
    if (lo.node === hi.node && lo.offset === hi.offset) {
      setInAppSelection(null);
      return;
    }

    const range = document.createRange();
    try {
      range.setStart(lo.node, Math.max(0, Math.min(lo.offset, lo.node.length)));
      range.setEnd(hi.node, Math.max(0, Math.min(hi.offset, hi.node.length)));
    } catch {
      return;
    }

    const text = range.toString().replace(/[ \t]+/g, ' ').trim();
    if (!text) return;

    const rawRects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 0.5 && r.height > 1
    );
    if (rawRects.length === 0) return;

    // Merge all inline rects on the same visual line into one continuous highlight bar (never word-chopped)
    const mergedViewportRects: Array<{ left: number; top: number; right: number; bottom: number }> = [];
    for (const r of rawRects) {
      const cy = r.top + r.height / 2;
      const last = mergedViewportRects[mergedViewportRects.length - 1];
      if (last) {
        const lastHeight = last.bottom - last.top;
        const lastCy = last.top + lastHeight / 2;
        const sameLineThreshold = Math.max(8, Math.min(r.height, lastHeight) * 0.65);
        if (Math.abs(cy - lastCy) <= sameLineThreshold) {
          last.left = Math.min(last.left, r.left);
          last.right = Math.max(last.right, r.right);
          last.top = Math.min(last.top, r.top);
          last.bottom = Math.max(last.bottom, r.bottom);
          continue;
        }
      }
      mergedViewportRects.push({
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
      });
    }

    if (mergedViewportRects.length === 0) return;

    const containerRect = container.getBoundingClientRect();
    const localRects = mergedViewportRects.map((r) => ({
      left: r.left - containerRect.left,
      top: r.top - containerRect.top,
      width: Math.max(2, r.right - r.left),
      height: Math.max(12, r.bottom - r.top),
    }));

    const firstLocal = localRects[0];
    const lastLocal = localRects[localRects.length - 1];
    const firstViewport = mergedViewportRects[0];
    const lastViewport = mergedViewportRects[mergedViewportRects.length - 1];

    const minTop = Math.min(...mergedViewportRects.map((r) => r.top));
    const maxBottom = Math.max(...mergedViewportRects.map((r) => r.bottom));
    const minLeft = Math.min(...mergedViewportRects.map((r) => r.left));
    const maxRight = Math.max(...mergedViewportRects.map((r) => r.right));

    const pillTop =
      minTop > 124
        ? minTop - 56
        : Math.min(window.innerHeight - 110, maxBottom + 16);
    const halfBarClamp = Math.min(168, Math.max(84, window.innerWidth / 2 - 10));
    const pillLeft = Math.max(
      halfBarClamp,
      Math.min(window.innerWidth - halfBarClamp, (minLeft + maxRight) / 2)
    );

    shieldOrderedRangeRef.current = { lo, hi };
    setInAppSelection({
      rects: localRects,
      startHandle: {
        x: firstLocal.left,
        y: firstLocal.top,
        height: firstLocal.height,
      },
      endHandle: {
        x: lastLocal.left + lastLocal.width,
        y: lastLocal.top,
        height: lastLocal.height,
      },
      text,
      top: firstViewport && lastViewport ? pillTop : 96,
      left: pillLeft,
    });
  }, []);

  const resolveCaretInProse = useCallback(
    (clientX: number, clientY: number): { node: Text; offset: number } | null => {
      const container = proseOverlayRef.current;
      const proseRoot = container?.querySelector('.ProseMirror') as HTMLElement | null;
      if (!proseRoot) return null;

      // Fast path via browser caret API
      try {
        let hitNode: Node | null = null;
        let hitOffset = 0;
        const doc = document as Document & {
          caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
          caretRangeFromPoint?: (x: number, y: number) => Range | null;
        };
        if (typeof doc.caretRangeFromPoint === 'function') {
          const r = doc.caretRangeFromPoint(clientX, clientY);
          if (r) {
            hitNode = r.startContainer;
            hitOffset = r.startOffset;
          }
        } else if (typeof doc.caretPositionFromPoint === 'function') {
          const pos = doc.caretPositionFromPoint(clientX, clientY);
          if (pos) {
            hitNode = pos.offsetNode;
            hitOffset = pos.offset;
          }
        }
        if (
          hitNode &&
          hitNode.nodeType === Node.TEXT_NODE &&
          proseRoot.contains(hitNode) &&
          !hitNode.parentElement?.closest('.discussion-node, a, button')
        ) {
          const txt = hitNode as Text;
          if (txt.length > 0) {
            const probe = document.createRange();
            const probeIdx = Math.min(Math.max(0, hitOffset), txt.length - 1);
            probe.setStart(txt, probeIdx);
            probe.setEnd(txt, Math.min(txt.length, probeIdx + 1));
            const pr = probe.getBoundingClientRect();
            if (pr.height > 0 && clientY >= pr.top - 12 && clientY <= pr.bottom + 12) {
              return { node: txt, offset: Math.max(0, Math.min(txt.length, hitOffset)) };
            }
          }
        }
      } catch {
        // Fall through to geometric caret lookup
      }

      // Geometric fallback: tracks smoothly even across margins, spaces, and wrapped line gaps
      const blocks = Array.from(
        proseRoot.querySelectorAll('p, blockquote, li, h1, h2, h3')
      ) as HTMLElement[];
      if (blocks.length === 0) return null;

      let bestBlock: HTMLElement | null = null;
      let bestBlockDist = Infinity;
      for (const b of blocks) {
        const br = b.getBoundingClientRect();
        if (br.height <= 0 || br.width <= 0) continue;
        const dy = clientY < br.top ? br.top - clientY : clientY > br.bottom ? clientY - br.bottom : 0;
        if (dy < bestBlockDist) {
          bestBlockDist = dy;
          bestBlock = b;
          if (dy === 0) break;
        }
      }
      if (!bestBlock) return null;

      const walker = document.createTreeWalker(bestBlock, NodeFilter.SHOW_TEXT, {
        acceptNode(n) {
          const parent = n.parentElement;
          if (!parent || parent.closest('.discussion-node, a, button')) {
            return NodeFilter.FILTER_REJECT;
          }
          if (!(n.nodeValue || '').trim()) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });

      const textNodes: Text[] = [];
      let cur: Node | null;
      while ((cur = walker.nextNode())) {
        textNodes.push(cur as Text);
      }
      if (textNodes.length === 0) return null;

      const probe = document.createRange();
      let bestCaret: { node: Text; offset: number } | null = null;
      let bestScore = Infinity;

      for (const tn of textNodes) {
        const len = tn.length;
        if (len === 0) continue;
        const step = len > 48 ? 6 : 2;
        let roughIdx = 0;
        let roughScore = Infinity;

        for (let i = 0; i < len; i += step) {
          probe.setStart(tn, i);
          probe.setEnd(tn, Math.min(len, i + 1));
          const r = probe.getBoundingClientRect();
          if (r.height <= 0) continue;
          const dy = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
          const dx = clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0;
          const score = dy * 1000 + dx;
          if (score < roughScore) {
            roughScore = score;
            roughIdx = i;
          }
        }

        const refineStart = Math.max(0, roughIdx - step);
        const refineEnd = Math.min(len - 1, roughIdx + step);
        for (let i = refineStart; i <= refineEnd; i++) {
          probe.setStart(tn, i);
          probe.setEnd(tn, i + 1);
          const r = probe.getBoundingClientRect();
          if (r.height <= 0) continue;
          const dy = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
          const dx = clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0;
          const score = dy * 1000 + dx;
          if (score < bestScore) {
            bestScore = score;
            const midX = r.left + r.width / 2;
            bestCaret = { node: tn, offset: clientX > midX ? i + 1 : i };
          }
        }
      }

      return bestCaret;
    },
    []
  );

  const expandCaretToWord = (caret: {
    node: Text;
    offset: number;
  }): { lo: { node: Text; offset: number }; hi: { node: Text; offset: number } } => {
    const raw = caret.node.nodeValue || '';
    const len = raw.length;
    if (len === 0) return { lo: caret, hi: caret };
    let idx = Math.max(0, Math.min(len - 1, caret.offset === len ? len - 1 : caret.offset));
    const isWordChar = (ch: string | undefined) => Boolean(ch && /[\p{L}\p{N}'’_-]/u.test(ch));

    if (!isWordChar(raw[idx]) && idx > 0 && isWordChar(raw[idx - 1])) {
      idx -= 1;
    }

    if (!isWordChar(raw[idx])) {
      // Nearest non-whitespace span
      let l = idx;
      let r = idx;
      while (l > 0 && /\S/.test(raw[l - 1])) l--;
      while (r < len && /\S/.test(raw[r])) r++;
      if (l === r) {
        return { lo: { node: caret.node, offset: 0 }, hi: { node: caret.node, offset: len } };
      }
      return { lo: { node: caret.node, offset: l }, hi: { node: caret.node, offset: r } };
    }

    let start = idx;
    let end = idx + 1;
    while (start > 0 && isWordChar(raw[start - 1])) start--;
    while (end < len && isWordChar(raw[end])) end++;
    return {
      lo: { node: caret.node, offset: start },
      hi: { node: caret.node, offset: end },
    };
  };

  const selectShieldWordOrBlock = useCallback(
    (clientX: number, clientY: number, mode: 'word' | 'drag' | 'block', targetEl?: HTMLElement | null) => {
      if (!isCopyProtected || isOffline || (!highlightsEnabled && !commentsEnabled)) return;
      if (typeof window !== 'undefined') {
        window.getSelection()?.removeAllRanges();
      }

      if (mode === 'block' && targetEl) {
        const block = targetEl.closest('.ProseMirror p, .ProseMirror blockquote, .ProseMirror li, .ProseMirror h1, .ProseMirror h2, .ProseMirror h3') as HTMLElement | null;
        if (block) {
          const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
            acceptNode(n) {
              const p = n.parentElement;
              if (!p || p.closest('.discussion-node, a, button') || !(n.nodeValue || '').trim()) {
                return NodeFilter.FILTER_REJECT;
              }
              return NodeFilter.FILTER_ACCEPT;
            },
          });
          const first = walker.nextNode() as Text | null;
          let last = first;
          let cur: Node | null;
          while ((cur = walker.nextNode())) {
            last = cur as Text;
          }
          if (first && last) {
            shieldAnchorCaretRef.current = { node: first, offset: 0 };
            shieldFocusCaretRef.current = { node: last, offset: last.length };
            syncShieldOverlay();
            return;
          }
        }
      }

      const caret = resolveCaretInProse(clientX, clientY);
      if (!caret) return;

      if (mode === 'drag') {
        longPressWordBoundsRef.current = null;
        shieldAnchorCaretRef.current = caret;
        shieldFocusCaretRef.current = caret;
        dragHandleRef.current = 'longpress';
        return;
      }

      const { lo, hi } = expandCaretToWord(caret);
      shieldAnchorCaretRef.current = lo;
      shieldFocusCaretRef.current = hi;
      syncShieldOverlay();
    },
    [isCopyProtected, isOffline, highlightsEnabled, commentsEnabled, resolveCaretInProse, syncShieldOverlay]
  );

  const scheduleShieldMove = useCallback(
    (clientX: number, clientY: number) => {
      const activeHandle = dragHandleRef.current;
      if (!activeHandle) return;
      const sampleY = activeHandle === 'start' || activeHandle === 'end' ? clientY - 18 : clientY;
      pendingDragPointRef.current = { x: clientX, y: sampleY };

      if (rafSelectionFrameRef.current !== null) return;
      rafSelectionFrameRef.current = requestAnimationFrame(() => {
        rafSelectionFrameRef.current = null;
        const pt = pendingDragPointRef.current;
        if (!pt || !dragHandleRef.current) return;
        const nextCaret = resolveCaretInProse(pt.x, pt.y);
        if (!nextCaret) return;

        const lpBounds = dragHandleRef.current === 'longpress' ? longPressWordBoundsRef.current : null;
        if (lpBounds) {
          if (compareShieldCarets(nextCaret, lpBounds.lo) < 0) {
            shieldAnchorCaretRef.current = lpBounds.hi;
            shieldFocusCaretRef.current = nextCaret;
          } else if (compareShieldCarets(nextCaret, lpBounds.hi) > 0) {
            shieldAnchorCaretRef.current = lpBounds.lo;
            shieldFocusCaretRef.current = nextCaret;
          } else {
            shieldAnchorCaretRef.current = lpBounds.lo;
            shieldFocusCaretRef.current = lpBounds.hi;
          }
        } else {
          shieldFocusCaretRef.current = nextCaret;
        }
        syncShieldOverlay();
      });
    },
    [resolveCaretInProse, syncShieldOverlay]
  );

  const inAppSelectedText = inAppSelection?.text || '';

  useEffect(() => {
    clearInAppSelection();
    return () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      if (rafSelectionFrameRef.current !== null) {
        cancelAnimationFrame(rafSelectionFrameRef.current);
        rafSelectionFrameRef.current = null;
      }
    };
  }, [activeStoryId, activeChapterId, isCopyProtected, clearInAppSelection]);

  // Persistent non-passive touchmove guard while Copy Shield is active so mobile long-press drag & handle drags never scroll-hijack
  useEffect(() => {
    const el = proseOverlayRef.current;
    if (!el || !isCopyProtected) return;
    const onNativeTouchMove = (e: TouchEvent) => {
      if (!dragHandleRef.current) return;
      e.preventDefault();
      const t = e.touches[0];
      if (t) {
        scheduleShieldMove(t.clientX, t.clientY);
      }
    };
    el.addEventListener('touchmove', onNativeTouchMove, { passive: false });
    return () => {
      el.removeEventListener('touchmove', onNativeTouchMove);
    };
  }, [isCopyProtected, scheduleShieldMove]);

  useEffect(() => {
    if (!inAppSelection) return;
    const onScrollOrResize = () => {
      syncShieldOverlay();
    };
    const onWindowPointerMove = (e: PointerEvent) => {
      if (!dragHandleRef.current) return;
      e.preventDefault();
      scheduleShieldMove(e.clientX, e.clientY);
    };
    const onWindowTouchMove = (e: TouchEvent) => {
      if (!dragHandleRef.current) return;
      e.preventDefault();
      const touch = e.touches[0];
      if (touch) {
        scheduleShieldMove(touch.clientX, touch.clientY);
      }
    };
    const onWindowPointerEnd = () => {
      mouseDragPendingRef.current = null;
      if (dragHandleRef.current) {
        dragHandleRef.current = null;
        suppressNextClickRef.current = true;
        setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 90);
      }
    };
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    window.addEventListener('pointermove', onWindowPointerMove, { passive: false });
    window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
    window.addEventListener('pointerup', onWindowPointerEnd);
    window.addEventListener('pointercancel', onWindowPointerEnd);
    window.addEventListener('touchend', onWindowPointerEnd);
    window.addEventListener('touchcancel', onWindowPointerEnd);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('touchmove', onWindowTouchMove);
      window.removeEventListener('pointerup', onWindowPointerEnd);
      window.removeEventListener('pointercancel', onWindowPointerEnd);
      window.removeEventListener('touchend', onWindowPointerEnd);
      window.removeEventListener('touchcancel', onWindowPointerEnd);
    };
  }, [inAppSelection, syncShieldOverlay, scheduleShieldMove]);

  useEffect(() => {
    const activeDb = db;
    if (isOffline || !activeDb || !currentUser?.id || !activeStoryId || !activeChapterId) {
      setSavedChapterHighlights([]);
      return;
    }

    const q = query(collection(activeDb, 'annotations'), where('userId', '==', currentUser.id), limit(100));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items: Array<{ id: string; text: string; color: string }> = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as Annotation;
          if (
            data.storyId === activeStoryId &&
            data.chapterId === activeChapterId &&
            data.highlightedText
          ) {
            items.push({
              id: docSnap.id,
              text: data.highlightedText,
              color: data.highlightColor || HIGHLIGHT_COLORS[0].value,
            });
          }
        });
        setSavedChapterHighlights(items);
      },
      () => {
        // Ignore transient highlight listener errors
      }
    );

    return () => unsubscribe();
  }, [isOffline, currentUser?.id, activeStoryId, activeChapterId]);

  const hiddenHighlightsStorageKey = useMemo(() => {
    if (!activeStoryId || !activeChapterId) return '';
    return `dv_hidden_highlight_overlays_${currentUser?.id || 'guest'}_${activeStoryId}_${activeChapterId}`;
  }, [currentUser?.id, activeStoryId, activeChapterId]);

  useEffect(() => {
    if (!hiddenHighlightsStorageKey || typeof window === 'undefined') {
      setHiddenHighlightIds([]);
      return;
    }
    try {
      const raw = window.localStorage.getItem(hiddenHighlightsStorageKey);
      if (!raw) {
        setHiddenHighlightIds([]);
        return;
      }
      const parsed = JSON.parse(raw);
      setHiddenHighlightIds(
        Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
      );
    } catch {
      setHiddenHighlightIds([]);
    }
  }, [hiddenHighlightsStorageKey]);

  const persistHiddenHighlightIds = useCallback(
    (nextIds: string[]) => {
      const unique = Array.from(new Set(nextIds));
      setHiddenHighlightIds(unique);
      if (hiddenHighlightsStorageKey && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(hiddenHighlightsStorageKey, JSON.stringify(unique));
        } catch {
          // Ignore storage quota errors
        }
      }
    },
    [hiddenHighlightsStorageKey]
  );

  const findMatchingVisibleHighlightIds = useCallback(
    (text: string): string[] => {
      const normSelected = normalizeHighlightMatchText(text);
      if (normSelected.length < 2) return [];
      const hiddenSet = new Set(hiddenHighlightIds);
      return savedChapterHighlights
        .filter((item) => {
          if (hiddenSet.has(item.id)) return false;
          const normSaved = normalizeHighlightMatchText(item.text);
          if (!normSaved) return false;
          return normSaved.includes(normSelected) || normSelected.includes(normSaved);
        })
        .map((item) => item.id);
    },
    [savedChapterHighlights, hiddenHighlightIds]
  );

  const recomputeHighlightOverlays = useCallback(() => {
    const container = proseOverlayRef.current;
    const proseRoot = container?.querySelector('.ProseMirror') as HTMLElement | null;
    if (!container || !proseRoot) return;

    const hiddenSet = new Set(hiddenHighlightIds);
    const nextSaved: Array<{ id: string; color: string; rects: HighlightRect[] }> = [];
    for (const item of savedChapterHighlights) {
      if (hiddenSet.has(item.id)) continue;
      const rects = findQuoteRectsInProse(proseRoot, container, item.text, !isCopyProtected);
      if (rects.length > 0) {
        nextSaved.push({ id: item.id, color: item.color, rects });
      }
    }
    setSavedOverlayRects(nextSaved);

    setActivePreviewHighlight((prev) => {
      if (!prev) return prev;
      if (prev.lo && prev.hi && prev.lo.node.isConnected && prev.hi.node.isConnected) {
        try {
          const range = document.createRange();
          range.setStart(prev.lo.node, Math.max(0, Math.min(prev.lo.offset, prev.lo.node.length)));
          range.setEnd(prev.hi.node, Math.max(0, Math.min(prev.hi.offset, prev.hi.node.length)));
          const rects = mergeClientRectsIntoContainer(Array.from(range.getClientRects()), container);
          if (rects.length > 0) return { ...prev, rects };
        } catch {
          // Fall back to text search
        }
      }
      const fallbackRects = findQuoteRectsInProse(proseRoot, container, prev.text, false);
      return fallbackRects.length > 0 ? { ...prev, rects: fallbackRects } : prev;
    });
  }, [savedChapterHighlights, hiddenHighlightIds, isCopyProtected]);

  useEffect(() => {
    if (isLoading || !currentChapter?.id) return;
    const rafId = requestAnimationFrame(() => {
      recomputeHighlightOverlays();
    });
    const onResize = () => recomputeHighlightOverlays();
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, [
    isLoading,
    currentChapter?.id,
    currentChapter?.content,
    fontSize,
    fontFamily,
    lineHeight,
    layoutWidth,
    letterSpacing,
    customFontName,
    recomputeHighlightOverlays,
  ]);

  const handleQuickHighlightColor = useCallback(
    (colorValue: string, explicitText?: string) => {
      if (isOffline) {
        toast({
          title: 'Unavailable Offline',
          description: 'Highlighting and commenting require an internet connection.',
          variant: 'destructive',
        });
        return;
      }
      if (!highlightsEnabled) {
        toast({
          title: 'Highlights Disabled',
          description: 'The author has turned off quote highlights for this story.',
        });
        return;
      }

      let text = (explicitText || '').trim();
      let editorRange: { from: number; to: number } | null = null;
      if (!isCopyProtected && editor) {
        const { from, to } = editor.state.selection;
        if (from !== to) {
          editorRange = { from, to };
          if (!text) {
            text = editor.state.doc.textBetween(from, to, ' ').trim();
          }
        }
      }
      if (!text && typeof window !== 'undefined') {
        text = (window.getSelection()?.toString() || '').trim();
      }
      if (!text) return;

      highlightSavedRef.current = false;
      setSelectedColor(colorValue);
      setSelectedText(text);
      setAnnotationNote('');
      setAnnotationVisibility('public');

      if (isCopyProtected) {
        const ordered = shieldOrderedRangeRef.current;
        const previewRects = inAppSelection?.rects || [];
        setActivePreviewHighlight({
          text,
          color: colorValue,
          rects: previewRects,
          lo: ordered?.lo || null,
          hi: ordered?.hi || null,
        });
        pendingEditorRangeRef.current = null;
        clearInAppSelection();
      } else if (editor && editorRange) {
        pendingEditorRangeRef.current = editorRange;
        editor
          .chain()
          .setTextSelection(editorRange)
          .setHighlight({ color: colorValue })
          .setTextSelection(editorRange.to)
          .run();
        if (typeof window !== 'undefined') {
          window.getSelection()?.removeAllRanges();
        }
      }

      setIsAnnotationDialogOpen(true);
    },
    [
      isOffline,
      highlightsEnabled,
      isCopyProtected,
      editor,
      inAppSelection,
      toast,
      clearInAppSelection,
    ]
  );

  const handleChangeDialogColor = useCallback(
    (colorValue: string) => {
      setSelectedColor(colorValue);
      if (isCopyProtected) {
        setActivePreviewHighlight((prev) => (prev ? { ...prev, color: colorValue } : prev));
      } else if (editor && pendingEditorRangeRef.current) {
        const range = pendingEditorRangeRef.current;
        editor
          .chain()
          .setTextSelection(range)
          .setHighlight({ color: colorValue })
          .setTextSelection(range.to)
          .run();
      }
    },
    [isCopyProtected, editor]
  );

  const handleAnnotationDialogOpenChange = useCallback(
    (open: boolean) => {
      if (!open) {
        if (!highlightSavedRef.current) {
          if (!isCopyProtected && editor && pendingEditorRangeRef.current) {
            const range = pendingEditorRangeRef.current;
            editor
              .chain()
              .setTextSelection(range)
              .unsetHighlight()
              .setTextSelection(range.to)
              .run();
          }
          setActivePreviewHighlight(null);
        } else {
          setActivePreviewHighlight(null);
        }
        pendingEditorRangeRef.current = null;
      }
      setIsAnnotationDialogOpen(open);
    },
    [isCopyProtected, editor]
  );

  const handleRemoveHighlightColor = useCallback(
    (explicitText?: string) => {
      let text = (explicitText || '').trim();
      let clearedMark = false;

      if (!isCopyProtected && editor) {
        const range =
          pendingEditorRangeRef.current ||
          (editor.state.selection.from !== editor.state.selection.to
            ? { from: editor.state.selection.from, to: editor.state.selection.to }
            : null);
        if (range) {
          if (!text) {
            text = editor.state.doc.textBetween(range.from, range.to, ' ').trim();
          }
          if (editor.isActive('highlight')) {
            clearedMark = true;
          }
          editor
            .chain()
            .setTextSelection(range)
            .unsetHighlight()
            .setTextSelection(range.to)
            .run();
          if (typeof window !== 'undefined') {
            window.getSelection()?.removeAllRanges();
          }
        }
      }

      if (!text && typeof window !== 'undefined') {
        text = (window.getSelection()?.toString() || '').trim();
      }

      const matchingIds = findMatchingVisibleHighlightIds(text || selectedText);
      if (matchingIds.length > 0) {
        persistHiddenHighlightIds([...hiddenHighlightIds, ...matchingIds]);
      }

      const hadPreview = Boolean(activePreviewHighlight);
      highlightSavedRef.current = false;
      pendingEditorRangeRef.current = null;
      setActivePreviewHighlight(null);
      clearInAppSelection();
      setIsAnnotationDialogOpen(false);

      if (matchingIds.length > 0 || clearedMark || hadPreview) {
        showIsland({
          title: 'Highlight color removed',
          description: 'Your posted highlights remain saved.',
          type: 'info',
        });
      }
    },
    [
      isCopyProtected,
      editor,
      selectedText,
      activePreviewHighlight,
      hiddenHighlightIds,
      findMatchingVisibleHighlightIds,
      persistHiddenHighlightIds,
      clearInAppSelection,
      showIsland,
    ]
  );

  const handleAnnotationAction = useCallback((type: 'highlight' | 'comment', explicitText?: string) => {
    if (isOffline) {
      toast({ title: "Unavailable Offline", description: "Highlighting and commenting require an internet connection.", variant: "destructive" });
      return;
    }
    if (type === 'highlight' && !highlightsEnabled) {
      toast({ title: "Highlights Disabled", description: "The author has turned off quote highlights for this story." });
      return;
    }
    if (type === 'comment' && !commentsEnabled) {
      toast({ title: "Comments Paused", description: "The author has turned off comments for this story." });
      return;
    }
    if (type === 'highlight') {
      handleQuickHighlightColor(selectedColor, explicitText);
      return;
    }
    let text = (explicitText || '').trim();
    if (!text && editor) {
      const { from, to } = editor.state.selection;
      if (from !== to) {
        text = editor.state.doc.textBetween(from, to, ' ').trim();
      }
    }
    if (!text && typeof window !== 'undefined') {
      text = (window.getSelection()?.toString() || '').trim();
    }
    if (!text) return;
    setSelectedText(text);
    setAnnotationNote('');
    clearInAppSelection();
    const targetStoryId = story?.id || activeStoryId;
    const targetChapterId = currentChapter?.id || activeChapterId;
    router.push(`/stories/${targetStoryId}/read/${targetChapterId}/comments?quote=${encodeURIComponent(text)}`);
  }, [editor, story?.id, currentChapter?.id, activeStoryId, activeChapterId, router, isOffline, highlightsEnabled, commentsEnabled, toast, clearInAppSelection, handleQuickHighlightColor, selectedColor]);

  const saveAnnotation = async () => {
    if (isOffline || !highlightsEnabled || !story || !currentChapter || !selectedText.trim()) return;
    if (!currentUser) {
      toast({
        title: 'Sign in required',
        description: 'Please sign in to save highlights to your collection.',
      });
      return;
    }
    setIsSavingAnnotation(true);
    const trimmedQuote = selectedText.trim();
    const annotationData: Omit<Annotation, 'id'> = {
        userId: currentUser.id,
        authorInfo: {
          id: currentUser.id,
          username: currentUser.username || 'reader',
          displayName: currentUser.displayName || currentUser.username || 'Reader',
          avatarUrl: currentUser.avatarUrl || '',
        },
        storyId: story.id,
        chapterId: currentChapter.id,
        storyTitle: story.title,
        chapterTitle: currentChapter.title,
        highlightedText: trimmedQuote,
        highlightColor: selectedColor,
        note: annotationNote.trim(),
        timestamp: serverTimestamp(),
        visibility: annotationVisibility,
        reactionsCount: 0,
        commentsCount: 0
    };
    try {
        const docRef = await addDoc(collection(db, 'annotations'), annotationData);
        highlightSavedRef.current = true;
        if (!isCopyProtected && editor && pendingEditorRangeRef.current) {
          const range = pendingEditorRangeRef.current;
          editor
            .chain()
            .setTextSelection(range)
            .setHighlight({ color: selectedColor })
            .setTextSelection(range.to)
            .run();
        }
        setSavedChapterHighlights((prev) =>
          prev.some((item) => item.id === docRef.id)
            ? prev
            : [...prev, { id: docRef.id, text: trimmedQuote, color: selectedColor }]
        );
        pendingEditorRangeRef.current = null;
        setActivePreviewHighlight(null);
        clearInAppSelection();
        setIsAnnotationDialogOpen(false);
        showIsland({ title: 'Highlight Saved', type: 'success' });
    } catch {
      toast({ title: "Failed to save highlight", variant: "destructive" });
    } finally {
      setIsSavingAnnotation(false);
    }
  };

  useEffect(() => {
    if (!isCopyProtected) return;
    if (typeof window !== 'undefined') {
      window.getSelection()?.removeAllRanges();
    }
    editor?.commands.blur();

    const isTextField = (target: EventTarget | null): boolean => {
      const el =
        target instanceof HTMLElement
          ? target
          : target instanceof Node
            ? target.parentElement
            : null;
      if (!el) return false;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return true;
      if (el.closest('input, textarea')) return true;
      return Boolean(el.isContentEditable && !el.closest('.ProseMirror'));
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTextField(e.target)) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && ['c', 'x', 'a', 's'].includes(key)) {
        e.preventDefault();
        e.stopPropagation();
        window.getSelection()?.removeAllRanges();
      }
    };

    const handleCopyOrCut = (e: ClipboardEvent) => {
      if (isTextField(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        e.clipboardData?.setData('text/plain', '');
      } catch {
        // Ignore clipboard errors in restricted contexts
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (isTextField(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
    };

    const handleDragStart = (e: DragEvent) => {
      if (isTextField(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
    };

    document.addEventListener('keydown', handleKeyDown, { capture: true });
    document.addEventListener('copy', handleCopyOrCut, { capture: true });
    document.addEventListener('cut', handleCopyOrCut, { capture: true });
    document.addEventListener('contextmenu', handleContextMenu, { capture: true });
    document.addEventListener('dragstart', handleDragStart, { capture: true });
    return () => {
      document.removeEventListener('keydown', handleKeyDown, { capture: true });
      document.removeEventListener('copy', handleCopyOrCut, { capture: true });
      document.removeEventListener('cut', handleCopyOrCut, { capture: true });
      document.removeEventListener('contextmenu', handleContextMenu, { capture: true });
      document.removeEventListener('dragstart', handleDragStart, { capture: true });
    };
  }, [isCopyProtected, editor]);

  const chapterEndCardOverride = currentChapter ? story?.chapterSpotlights?.[currentChapter.id] : undefined;
  const activeEndCard = chapterEndCardOverride?.enabled
    ? chapterEndCardOverride
    : story?.authorSpotlight?.enabled && story?.authorSpotlight?.applyToAll !== false
      ? story.authorSpotlight
      : null;

  const articleClasses = cn(
      "prose dark:prose-invert max-w-none pt-8 pb-4 px-4 sm:px-6 md:px-12 selection:bg-primary/40 transition-all duration-500",
      isCopyProtected && "copy-shield-active select-none",
      isZenFocus && "zen-mode",
      isParchmentMode && "parchment-mode",
      isVignette && "vignette-fx",
      isEyeStrainGuard && "eye-guard-active",
      isHighContrast && "high-contrast-active",
      isLineFocus && "line-focus-active",
      {
        'prose-sm': fontSize === 'sm', 'prose-base': fontSize === 'base', 'prose-lg': fontSize === 'lg', 'prose-xl': fontSize === 'xl',
        'font-body': fontFamily === 'sans', 'font-serif': fontFamily === 'serif',
        'leading-tight': lineHeight === 'tight', 'leading-normal': lineHeight === 'normal', 'leading-loose': lineHeight === 'loose',
        'tracking-normal': letterSpacing === 'normal', 'tracking-wide': letterSpacing === 'wide',
        'max-w-3xl mx-auto': layoutWidth === 'normal', 'max-w-5xl mx-auto': layoutWidth === 'wide',
      }
  );

  const zenFocusStyles = `
    .zen-mode .ProseMirror p {
        opacity: 0.15;
        transition: opacity 0.5s ease, filter 0.5s ease, transform 0.3s ease;
        filter: blur(4px);
    }
    .zen-mode .ProseMirror p:hover,
    .zen-mode .ProseMirror p:focus-within,
    .zen-mode .ProseMirror p:active {
        opacity: 1;
        filter: blur(0);
        transform: scale(1.02);
    }
    .line-focus-active .ProseMirror p {
        background: transparent;
        transition: background 0.3s;
    }
    .line-focus-active .ProseMirror p:hover {
        background: hsla(var(--primary), 0.05);
        border-radius: 0.5rem;
    }
    .eye-guard-active { filter: sepia(0.2) saturate(0.8); }
    .high-contrast-active { filter: contrast(1.25) saturate(1.1); }
    .vignette-fx::before {
        content: '';
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 5;
        box-shadow: inset 0 0 150px rgba(0,0,0,0.5);
        transition: opacity 0.5s;
    }
    
    /* Discuss node at the end of paragraphs */
    .ProseMirror p { position: relative; padding-right: 1.5rem; }
    .discussion-node {
        position: absolute;
        bottom: 0;
        right: 0;
        opacity: 0.3;
        cursor: pointer;
        transition: opacity 0.3s, transform 0.3s;
        font-size: 14px;
        z-index: 10;
        pointer-events: auto;
    }
    .discussion-node:hover { opacity: 1; transform: scale(1.2); }
  `;

  if (isLoading || !editor) return <div className="flex justify-center items-center h-screen bg-background"><Loader2 className="h-12 w-12 animate-spin text-primary" /></div>;

  if (offlineNotSaved) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background p-6 text-center space-y-6">
        <div className="p-6 rounded-3xl bg-muted/30 border border-border/40">
          <WifiOff className="h-12 w-12 text-muted-foreground/50 mx-auto" />
        </div>
        <div className="space-y-2 max-w-sm">
          <h1 className="text-2xl font-headline font-bold">Story Not Saved Offline</h1>
          <p className="text-sm text-muted-foreground">
            This story hasn&apos;t been saved to your device yet. Return to your Library to read your saved offline stories.
          </p>
        </div>
        <Link href="/library">
          <Button className="rounded-full px-8 h-12 font-bold gap-2">
            <Library className="h-4 w-4" />
            Back to Library
          </Button>
        </Link>
      </div>
    );
  }

  if (!story || !currentChapter) return null;

  const isInLibrary = currentUser?.readingList?.some(item => item && item.id === story.id);

  return (
    <TooltipProvider delayDuration={300}>
    <div className={cn(
        "relative min-h-screen w-full min-w-0 transition-colors duration-300 overflow-x-clip",
        pageTheme === 'default' && "bg-background text-foreground",
        pageTheme === 'warm' && "bg-[#f6efe2] text-[#3a2f22]",
        pageTheme === 'dark' && "dark bg-[#141418] text-[#e7e5e4]",
        pageTheme === 'black' && "dark bg-black text-[#e4e4e7]",
        isNightPortalActive && "dark night-portal"
    )} onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
      
      {/* Top Reading Progress Bar */}
      <div className="fixed top-0 left-0 right-0 z-50 h-[3px] bg-transparent pointer-events-none">
        <div
          className="h-full bg-primary transition-[width] duration-150 ease-out"
          style={{ width: `${readingProgress}%` }}
        />
      </div>

      {/* Floating Unlock Pill when Screen is Locked */}
      {isInteractionLocked && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 animate-in fade-in zoom-in-95 duration-200">
          <Button
            type="button"
            onClick={() => {
              setIsInteractionLocked(false);
              setControlsVisible(true);
            }}
            className="rounded-full px-5 h-11 shadow-2xl font-bold text-xs gap-2 bg-card/95 text-foreground border border-border hover:bg-card"
          >
            <Lock className="h-4 w-4 text-primary" />
            Unlock Screen
          </Button>
        </div>
      )}

      {/* Floating Pill Header */}
      <header className={cn(
        'fixed top-3 sm:top-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-1rem)] sm:w-[95%] max-w-xl md:max-w-2xl bg-card/90 text-foreground backdrop-blur-3xl border border-border/60 p-2 sm:p-2.5 flex items-center justify-between transition-all duration-300 ease-out transform-gpu rounded-full shadow-2xl',
        controlsVisible && !isInteractionLocked ? 'translate-y-0 opacity-100 pointer-events-auto' : '-translate-y-24 opacity-0 scale-95 pointer-events-none'
      )}>
        <div className="flex items-center ml-1 gap-1">
            <Link href={isOffline ? '/library' : '/'} passHref>
              <Button variant="ghost" size="icon" className="rounded-full h-10 w-10 hover:bg-primary/10" title={isOffline ? 'Back to Offline Library' : 'Home'}>
                {isOffline ? <Library className="h-5 w-5" /> : <Home className="h-5 w-5" />}
              </Button>
            </Link>
        </div>
        
        <div className="truncate text-center mx-2 flex-1 flex flex-col items-center min-w-0">
            <div className="flex items-center justify-center gap-2 max-w-full min-w-0">
              <h1 className="text-[10px] font-black uppercase tracking-[0.2em] text-primary mb-0.5 truncate min-w-0">{story.title}</h1>
              {isOffline && (
                <Badge
                  variant="outline"
                  className="h-5 px-2 text-[9px] font-black uppercase tracking-widest bg-amber-500/15 text-amber-500 border-amber-500/30 rounded-full shrink-0 gap-1 shadow-sm"
                  title="You are currently reading in offline mode"
                >
                  <WifiOff className="h-2.5 w-2.5 animate-pulse" />
                  <span className="hidden sm:inline">Offline Mode</span>
                  <span className="sm:hidden">Offline</span>
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2">
                <span className="text-[9px] font-bold text-muted-foreground/60 uppercase truncate max-w-[150px]">{currentChapter.title}</span>
                <span className="w-1 h-1 bg-muted-foreground/20 rounded-full" />
                <span className="text-[9px] font-black text-accent uppercase tracking-widest">{minutesLeft} MIN LEFT</span>
            </div>
        </div>

        <div className="flex items-center gap-1 mr-1">
            <Button
              variant="ghost"
              size="icon"
              className="rounded-full h-10 w-10 hover:bg-primary/10"
              title="Chapter List, Characters & About"
              onClick={() => {
                setReaderDrawerTab('chapters');
                setIsTocOpen(true);
              }}
            >
              <ListOrdered className="h-5 w-5" />
            </Button>
            
            <Popover open={isModesOpen} onOpenChange={setIsModesOpen}>
                <PopoverTrigger asChild>
                    <Button variant="ghost" size="icon" className="rounded-full h-10 w-10 hover:bg-primary/10 relative">
                        <Zap className="h-5 w-5" />
                        {(isZenFocus || isEyeStrainGuard || isHighContrast || isLineFocus || isParchmentMode) && <div className="absolute top-2 right-2 w-1.5 h-1.5 bg-primary rounded-full" />}
                    </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[260px] p-3 bg-card/95 text-foreground backdrop-blur-3xl border border-border/60 shadow-2xl rounded-3xl mt-3 flex flex-col gap-2" align="center">
                    <p className="text-[11px] font-bold text-muted-foreground px-1">Reading Modes</p>
                    <div className="grid grid-cols-3 gap-2">
                        <button type="button" onClick={() => setIsZenFocus(!isZenFocus)} className={cn("flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl text-[10px] font-bold transition-all", isZenFocus ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted/40 hover:bg-muted/70 text-foreground")}>
                          <Sparkles className="h-4 w-4" />
                          <span>Focus</span>
                        </button>
                        <button type="button" onClick={() => setIsEyeStrainGuard(!isEyeStrainGuard)} className={cn("flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl text-[10px] font-bold transition-all", isEyeStrainGuard ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted/40 hover:bg-muted/70 text-foreground")}>
                          <ShieldCheck className="h-4 w-4" />
                          <span>Warm</span>
                        </button>
                        <button type="button" onClick={() => setIsHighContrast(!isHighContrast)} className={cn("flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl text-[10px] font-bold transition-all", isHighContrast ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted/40 hover:bg-muted/70 text-foreground")}>
                          <Contrast className="h-4 w-4" />
                          <span>Contrast</span>
                        </button>
                        <button type="button" onClick={() => setIsLineFocus(!isLineFocus)} className={cn("flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl text-[10px] font-bold transition-all", isLineFocus ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted/40 hover:bg-muted/70 text-foreground")}>
                          <Scaling className="h-4 w-4" />
                          <span>Ruler</span>
                        </button>
                        <button type="button" onClick={() => setIsParchmentMode(!isParchmentMode)} className={cn("flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl text-[10px] font-bold transition-all", isParchmentMode ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted/40 hover:bg-muted/70 text-foreground")}>
                          <BookOpen className="h-4 w-4" />
                          <span>Paper</span>
                        </button>
                        <button type="button" onClick={() => { const next = !isInteractionLocked; setIsInteractionLocked(next); if (next) setControlsVisible(false); }} className={cn("flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-2xl text-[10px] font-bold transition-all", isInteractionLocked ? "bg-rose-500 text-white shadow-sm" : "bg-muted/40 hover:bg-muted/70 text-rose-500")}>
                          <Lock className="h-4 w-4" />
                          <span>Lock</span>
                        </button>
                    </div>
                </PopoverContent>
            </Popover>

            <Popover open={isStyleOpen} onOpenChange={setIsStyleOpen}>
                <PopoverTrigger asChild>
                    <Button variant="ghost" size="icon" className="rounded-full h-10 w-10 hover:bg-primary/10" title="Text & Sounds"><Palette className="h-5 w-5" /></Button>
                </PopoverTrigger>
                <PopoverContent className="w-[90vw] max-w-sm p-5 bg-card/95 text-foreground backdrop-blur-3xl border border-border/60 shadow-2xl rounded-[2rem] mt-3" align="center">
                    <Tabs defaultValue="type" className="w-full">
                        <TabsList className="grid w-full grid-cols-2 bg-muted/50 p-1 rounded-2xl h-11 mb-5">
                            <TabsTrigger value="type" className="rounded-xl text-xs font-bold">Text &amp; Theme</TabsTrigger>
                            <TabsTrigger value="sound" className="rounded-xl text-xs font-bold">Sounds</TabsTrigger>
                        </TabsList>
                        
                        <TabsContent value="type" className="space-y-4">
                            <div className="space-y-3">
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-bold text-muted-foreground ml-1">Page Color</Label>
                                    <div className="grid grid-cols-4 gap-2">
                                        {([
                                          { id: 'default', label: 'Auto', swatch: 'bg-background border-border' },
                                          { id: 'warm', label: 'Warm', swatch: 'bg-[#f6efe2] border-[#d6c4a5]' },
                                          { id: 'dark', label: 'Dark', swatch: 'bg-[#1f1f24] border-zinc-700' },
                                          { id: 'black', label: 'Black', swatch: 'bg-black border-zinc-800' },
                                        ] as const).map((t) => (
                                          <button
                                            key={t.id}
                                            type="button"
                                            onClick={() => setPageTheme(t.id)}
                                            className={cn(
                                              "flex flex-col items-center gap-1 py-2 rounded-xl border text-[10px] font-bold transition-all",
                                              pageTheme === t.id ? "border-primary bg-primary/10 text-primary" : "border-border/50 hover:bg-muted/40"
                                            )}
                                          >
                                            <span className={cn("h-5 w-5 rounded-full border", t.swatch)} />
                                            <span>{t.label}</span>
                                          </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <Label className="text-xs font-bold text-muted-foreground ml-1">Font Style</Label>
                                    <RadioGroup value={fontFamily} onValueChange={(v: any) => { setFontFamily(v); setCustomFontName(''); }} className="flex gap-2">
                                        {['sans', 'serif'].map(f => (
                                            <Label key={f} htmlFor={`font-${f}`} className={cn("flex-1 flex items-center justify-center h-9 rounded-xl border transition-all cursor-pointer text-xs font-bold capitalize", fontFamily === f && !customFontName ? "bg-primary text-primary-foreground border-primary" : "bg-muted/30 border-transparent hover:bg-muted/50")}>
                                                <RadioGroupItem value={f} id={`font-${f}`} className="sr-only" />
                                                {f === 'sans' ? 'Modern' : 'Classic Serif'}
                                            </Label>
                                        ))}
                                    </RadioGroup>
                                </div>

                                <div className="space-y-1.5">
                                    <Label className="text-xs font-bold text-muted-foreground ml-1">Custom Font (Optional)</Label>
                                    <div className="flex gap-2">
                                        <Input 
                                            placeholder="e.g. Georgia, Merriweather..." 
                                            value={customFontName} 
                                            onChange={e => setCustomFontName(e.target.value)}
                                            className="h-9 rounded-xl bg-muted/30 border-none text-xs"
                                        />
                                        <div className="flex items-center justify-center h-9 w-9 rounded-xl bg-primary/10 text-primary shrink-0"><Type className="h-4 w-4" /></div>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <Label className="text-xs font-bold text-muted-foreground ml-1">Text Size</Label>
                                    <RadioGroup value={fontSize} onValueChange={(v: any) => setFontSize(v)} className="grid grid-cols-4 gap-1.5">
                                        {([
                                          { id: 'sm', label: 'Small' },
                                          { id: 'base', label: 'Normal' },
                                          { id: 'lg', label: 'Large' },
                                          { id: 'xl', label: 'XL' },
                                        ] as const).map(s => (
                                            <Label key={s.id} htmlFor={`size-${s.id}`} className={cn("flex items-center justify-center h-9 rounded-xl border transition-all cursor-pointer text-[11px] font-bold", fontSize === s.id ? "bg-primary text-primary-foreground border-primary" : "bg-muted/30 border-transparent hover:bg-muted/50")}>
                                                <RadioGroupItem value={s.id} id={`size-${s.id}`} className="sr-only" />
                                                {s.label}
                                            </Label>
                                        ))}
                                    </RadioGroup>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-bold text-muted-foreground ml-1">Line Spacing</Label>
                                        <div className="grid grid-cols-3 gap-1">
                                          {(['tight', 'normal', 'loose'] as const).map((lh) => (
                                            <button
                                              key={lh}
                                              type="button"
                                              onClick={() => setLineHeight(lh)}
                                              className={cn(
                                                "h-8 rounded-lg text-[10px] font-bold capitalize transition-all",
                                                lineHeight === lh ? "bg-primary text-primary-foreground" : "bg-muted/30 hover:bg-muted/60"
                                              )}
                                            >
                                              {lh === 'tight' ? 'Cozy' : lh === 'normal' ? 'Mid' : 'Airy'}
                                            </button>
                                          ))}
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-bold text-muted-foreground ml-1">Page Width</Label>
                                        <div className="grid grid-cols-2 gap-1">
                                          {(['normal', 'wide'] as const).map((w) => (
                                            <button
                                              key={w}
                                              type="button"
                                              onClick={() => setLayoutWidth(w)}
                                              className={cn(
                                                "h-8 rounded-lg text-[10px] font-bold capitalize transition-all",
                                                layoutWidth === w ? "bg-primary text-primary-foreground" : "bg-muted/30 hover:bg-muted/60"
                                              )}
                                            >
                                              {w}
                                            </button>
                                          ))}
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-2 pt-1">
                                    <div className="flex justify-between items-center"><Label className="text-xs font-bold text-muted-foreground">Letter Spacing</Label><span className="text-[11px] font-bold capitalize text-primary">{letterSpacing}</span></div>
                                    <Slider value={[letterSpacing === 'wide' ? 100 : 0]} onValueChange={([v]) => setLetterSpacing(v > 50 ? 'wide' : 'normal')} max={100} step={1} />
                                </div>
                            </div>
                        </TabsContent>

                        <TabsContent value="sound" className="space-y-4">
                            {isOffline ? (
                              <div className="py-8 text-center space-y-2">
                                <WifiOff className="h-6 w-6 text-muted-foreground/40 mx-auto" />
                                <p className="text-xs text-muted-foreground">Background sounds are unavailable offline.</p>
                              </div>
                            ) : (
                              <>
                                <RadioGroup value={ambientSound} onValueChange={setAmbientSound} className="grid grid-cols-3 gap-2">
                                    {AMBIENT_SOUNDS.map(s => (
                                        <Label key={s.id} htmlFor={`sound-${s.id}`} className={cn("flex flex-col items-center justify-center p-3 rounded-2xl border-2 transition-all cursor-pointer gap-1.5 shadow-sm", ambientSound === s.id ? "border-primary bg-primary/10" : "border-transparent bg-muted/30 hover:bg-muted/50")}>
                                            <RadioGroupItem value={s.id} id={`sound-${s.id}`} className="sr-only" />
                                            <s.icon className={cn("h-4 w-4", ambientSound === s.id ? "text-primary" : "text-muted-foreground")} />
                                            <span className="text-[10px] font-bold text-center leading-none">{s.label}</span>
                                        </Label>
                                    ))}
                                </RadioGroup>
                                <div className="pt-2 space-y-3">
                                    <div className="flex justify-between items-center"><Label className="text-xs font-bold text-muted-foreground">Volume</Label><span className="text-xs font-bold tabular-nums">{atmosphereVolume}%</span></div>
                                    <Slider value={[atmosphereVolume]} onValueChange={([v]) => setAtmosphereVolume(v)} max={100} step={1} className="py-2" />
                                </div>
                              </>
                            )}
                        </TabsContent>
                    </Tabs>
                </PopoverContent>
            </Popover>
        </div>
      </header>

      <Sheet
        open={isTocOpen}
        onOpenChange={(open) => {
          setIsTocOpen(open);
          if (!open) {
            setIsSearchFocused(false);
          }
        }}
      >
          <SheetContent side="right" className="w-[92vw] sm:w-[440px] h-[100dvh] max-h-[100dvh] p-0 gap-0 border-l border-border/60 shadow-3xl bg-background/95 backdrop-blur-3xl flex flex-col overflow-hidden">
              <SheetHeader className="sr-only">
                <SheetTitle>{story.title} Navigation</SheetTitle>
                <SheetDescription>Browse Chapter List, Character Profiles, and Story Info</SheetDescription>
              </SheetHeader>

              <div className="px-4 py-3.5 pr-12 border-b border-border/60 bg-muted/25 shrink-0 flex items-center gap-2 min-h-[56px]">
                {readerDrawerTab === 'chapters' ? (
                  <div className="flex items-baseline gap-2 min-w-0">
                    <h2 className="text-sm font-bold text-foreground truncate">Chapter List</h2>
                    <span className="text-[11px] font-medium text-muted-foreground shrink-0 tabular-nums">
                      {(story.chapters || []).length} {(story.chapters || []).length === 1 ? 'part' : 'parts'}
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setReaderDrawerTab('chapters')}
                    className="inline-flex items-center gap-2 text-sm font-bold text-foreground hover:text-primary transition-colors min-w-0"
                  >
                    <ArrowLeft className="h-4 w-4 shrink-0" />
                    <span className="truncate">
                      {readerDrawerTab === 'characters' ? 'Characters' : 'About Story'}
                    </span>
                  </button>
                )}
              </div>

              {readerDrawerTab === 'chapters' && (
                <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                  <div className="p-3.5 bg-muted/10 border-b border-border/50 shrink-0">
                    <div className="flex items-center w-full min-w-0">
                      <div className="relative flex-1 min-w-0 group">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/50 group-focus-within:text-primary transition-colors pointer-events-none" />
                        <Input
                          placeholder="Search chapters..."
                          value={searchTerm}
                          onFocus={() => setIsSearchFocused(true)}
                          onBlur={() => setIsSearchFocused(false)}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          className={cn(
                            "pl-9 h-10 rounded-xl bg-background border border-border/60 text-sm focus-visible:ring-primary/25 transition-all",
                            searchTerm ? "pr-9" : "pr-3"
                          )}
                        />
                        {searchTerm && (
                          <button
                            type="button"
                            aria-label="Clear search"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setSearchTerm('');
                              setIsSearchFocused(false);
                            }}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div
                        className={cn(
                          "flex items-center gap-1.5 shrink-0 overflow-hidden transition-all duration-200 ease-out",
                          isChapterSearchActive
                            ? "w-0 ml-0 opacity-0 scale-75 pointer-events-none"
                            : "w-[86px] ml-2 opacity-100 scale-100"
                        )}
                        aria-hidden={isChapterSearchActive}
                      >
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          tabIndex={isChapterSearchActive ? -1 : 0}
                          onClick={() => setReaderDrawerTab('characters')}
                          title="Characters"
                          aria-label="Characters"
                          className="h-10 w-10 rounded-xl border-border/60 bg-background hover:bg-primary/10 hover:text-primary shrink-0"
                        >
                          <Users className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          tabIndex={isChapterSearchActive ? -1 : 0}
                          onClick={() => setReaderDrawerTab('about')}
                          title="About"
                          aria-label="About"
                          className="h-10 w-10 rounded-xl border-border/60 bg-background hover:bg-primary/10 hover:text-primary shrink-0"
                        >
                          <Info className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
                    <div className="p-3.5 pb-10 space-y-1.5">
                      {filteredChapters.map((ch) => (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => {
                            setIsTocOpen(false);
                            setIsSearchFocused(false);
                            navigateToChapter(ch.id);
                          }}
                          className={cn(
                            "w-full text-left flex items-center gap-3 p-3 rounded-2xl transition-all border",
                            ch.id === activeChapterId
                              ? "bg-primary/10 text-primary border-primary/25 shadow-sm"
                              : "border-transparent hover:bg-primary/5"
                          )}
                        >
                          <span
                            className={cn(
                              "text-[11px] font-black w-8 h-8 rounded-xl flex items-center justify-center shrink-0 tabular-nums",
                              ch.id === activeChapterId ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                            )}
                          >
                            {ch.order}
                          </span>
                          <div className="flex-1 min-w-0">
                            <span
                              className={cn(
                                "text-sm font-semibold truncate block",
                                ch.id === activeChapterId ? "text-primary" : "text-foreground"
                              )}
                            >
                              {ch.title || 'Untitled Chapter'}
                            </span>
                          </div>
                        </button>
                      ))}
                      {filteredChapters.length === 0 && (
                        <p className="text-center py-12 text-xs text-muted-foreground">No chapters found</p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {readerDrawerTab === 'characters' && (
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
                  <div className="p-4 pb-10 space-y-4">
                    {publishedCharacters.length === 0 ? (
                      <div className="py-12 text-center space-y-3">
                        <Users className="h-9 w-9 mx-auto text-muted-foreground/40" />
                        <p className="text-xs font-semibold text-muted-foreground">No published character profiles yet.</p>
                      </div>
                    ) : (
                      <>
                        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                          {publishedCharacters.map((ch) => (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => setSelectedDrawerCharId(ch.id)}
                              className={cn(
                                "px-3 py-1.5 rounded-xl border text-xs font-bold shrink-0 transition-all",
                                activeDrawerCharacter?.id === ch.id
                                  ? "border-primary bg-primary/10 text-primary"
                                  : "border-border bg-card hover:bg-muted/50"
                              )}
                            >
                              {ch.name || 'Unnamed'}
                            </button>
                          ))}
                        </div>
                        {activeDrawerCharacter && (
                          <CharacterProfileView
                            character={activeDrawerCharacter}
                            allCharacters={publishedCharacters}
                            onSelectCharacter={(id) => setSelectedDrawerCharId(id)}
                            compact
                          />
                        )}
                        <Button asChild variant="outline" size="sm" className="w-full rounded-xl font-bold">
                          <Link href={`/stories/${story.id}/characters`} onClick={() => setIsTocOpen(false)}>
                            Open Full Character Profiles Page
                          </Link>
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {readerDrawerTab === 'about' && (
                <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
                  <div className="p-5 pb-10 space-y-4">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-primary">{story.genre || 'Story'}</p>
                      <h3 className="font-headline text-xl font-bold mt-1">{story.title}</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        by {story.author?.displayName || story.author?.username || 'Author'}
                      </p>
                    </div>
                    <Separator className="opacity-50" />
                    <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
                      {story.summary || 'No synopsis provided for this story yet.'}
                    </p>
                    <div className="pt-2 flex flex-col gap-2">
                      <Button asChild variant="outline" className="w-full rounded-xl font-bold">
                        <Link href={`/stories/${story.id}`} onClick={() => setIsTocOpen(false)}>
                          Go to Story Details
                        </Link>
                      </Button>
                      <Button asChild className="w-full rounded-xl font-bold">
                        <Link href={`/stories/${story.id}/characters`} onClick={() => setIsTocOpen(false)}>
                          View Character Profiles
                        </Link>
                      </Button>
                    </div>
                  </div>
                </div>
              )}
          </SheetContent>
      </Sheet>

      <main
        className="pt-24 sm:pt-28 pb-0 min-h-screen w-full min-w-0"
        onPointerDown={handleReaderPointerDown}
        onClick={handleManuscriptClick}
      >
        <AlertDialog open={isDisclaimerOpen} onOpenChange={(open) => { if (open) setIsDisclaimerOpen(true); }}>
            <AlertDialogContent className="max-w-xl rounded-2xl border border-border shadow-2xl p-0 overflow-hidden bg-background">
                <AlertDialogHeader className="p-6 sm:p-8 bg-muted/40 border-b border-border">
                    <div className="flex items-center gap-3 sm:gap-4">
                        <div className="p-3 bg-primary/10 rounded-xl shrink-0"><ShieldCheck className="h-6 w-6 sm:h-7 sm:w-7 text-primary" /></div>
                        <div className="min-w-0">
                            <AlertDialogTitle className="font-headline text-2xl font-bold">Disclaimer</AlertDialogTitle>
                            <AlertDialogDescription className="text-xs text-muted-foreground">Author note before you begin reading</AlertDialogDescription>
                        </div>
                    </div>
                </AlertDialogHeader>
                <div className="p-5 sm:p-8"><ScrollArea className="max-h-[42vh] pr-2 sm:pr-4"><p className="whitespace-pre-line text-sm sm:text-base text-foreground/90 leading-relaxed">{(story.disclaimer || '').trim()}</p></ScrollArea></div>
                <AlertDialogFooter className="p-4 sm:p-6 bg-muted/20 border-t border-border"><Button onClick={handleAcceptDisclaimer} className="rounded-xl px-8 h-11 bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs uppercase tracking-wider w-full sm:w-auto">I Understand & Continue</Button></AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>

        {isAccessGranted ? (
            <div
              className={cn(
                "relative w-full min-w-0",
                isCopyProtected && "copy-shield-active select-none"
              )}
              onPointerDown={(e) => {
                if (!isCopyProtected || isOffline || (!highlightsEnabled && !commentsEnabled)) return;
                const el =
                  e.target instanceof HTMLElement
                    ? e.target
                    : e.target instanceof Node
                      ? e.target.parentElement
                      : null;
                if (el?.closest('[data-shield-handle], [data-in-app-action-bar]')) return;
                if (!el?.closest('.ProseMirror') || el.closest('a, button, .discussion-node')) return;
                const startX = e.clientX;
                const startY = e.clientY;
                pointerDownPosRef.current = { x: startX, y: startY };

                if (e.pointerType === 'mouse' && e.button === 0) {
                  mouseDragPendingRef.current = { x: startX, y: startY };
                  return;
                }

                if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = setTimeout(() => {
                  suppressNextClickRef.current = true;
                  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                    try {
                      navigator.vibrate(10);
                    } catch {
                      // Ignore unsupported vibration
                    }
                  }
                  selectShieldWordOrBlock(startX, startY, 'word');
                  if (shieldOrderedRangeRef.current) {
                    longPressWordBoundsRef.current = {
                      lo: shieldOrderedRangeRef.current.lo,
                      hi: shieldOrderedRangeRef.current.hi,
                    };
                    shieldAnchorCaretRef.current = shieldOrderedRangeRef.current.lo;
                    shieldFocusCaretRef.current = shieldOrderedRangeRef.current.hi;
                  }
                  dragHandleRef.current = 'longpress';
                }, 220);
              }}
              onPointerMove={(e) => {
                if (mouseDragPendingRef.current && !dragHandleRef.current) {
                  const { x, y } = mouseDragPendingRef.current;
                  if (Math.hypot(e.clientX - x, e.clientY - y) > 4) {
                    mouseDragPendingRef.current = null;
                    suppressNextClickRef.current = true;
                    selectShieldWordOrBlock(x, y, 'drag');
                    scheduleShieldMove(e.clientX, e.clientY);
                    return;
                  }
                }
                if (dragHandleRef.current) {
                  e.preventDefault();
                  scheduleShieldMove(e.clientX, e.clientY);
                  return;
                }
                if (!longPressTimerRef.current) return;
                if (pointerDownPosRef.current) {
                  const dist = Math.hypot(
                    e.clientX - pointerDownPosRef.current.x,
                    e.clientY - pointerDownPosRef.current.y
                  );
                  if (dist <= 10) return;
                }
                clearTimeout(longPressTimerRef.current);
                longPressTimerRef.current = null;
              }}
              onPointerUp={() => {
                mouseDragPendingRef.current = null;
                if (dragHandleRef.current) {
                  dragHandleRef.current = null;
                  longPressWordBoundsRef.current = null;
                  suppressNextClickRef.current = true;
                  setTimeout(() => {
                    suppressNextClickRef.current = false;
                  }, 90);
                }
                if (longPressTimerRef.current) {
                  clearTimeout(longPressTimerRef.current);
                  longPressTimerRef.current = null;
                }
              }}
              onPointerCancel={() => {
                mouseDragPendingRef.current = null;
                if (dragHandleRef.current) {
                  dragHandleRef.current = null;
                }
                if (longPressTimerRef.current) {
                  clearTimeout(longPressTimerRef.current);
                  longPressTimerRef.current = null;
                }
              }}
              onClick={(e) => {
                if (!isCopyProtected || isOffline || (!highlightsEnabled && !commentsEnabled)) return;
                if (e.detail >= 3) {
                  const el =
                    e.target instanceof HTMLElement
                      ? e.target
                      : e.target instanceof Node
                        ? e.target.parentElement
                        : null;
                  if (el?.closest('.ProseMirror') && !el.closest('[data-in-app-action-bar], a, button, .discussion-node')) {
                    suppressNextClickRef.current = true;
                    selectShieldWordOrBlock(e.clientX, e.clientY, 'block', el);
                  }
                }
              }}
              onDoubleClick={(e) => {
                if (!isCopyProtected || isOffline || (!highlightsEnabled && !commentsEnabled)) return;
                const el =
                  e.target instanceof HTMLElement
                    ? e.target
                    : e.target instanceof Node
                      ? e.target.parentElement
                      : null;
                if (el?.closest('.ProseMirror') && !el.closest('[data-in-app-action-bar], a, button, .discussion-node')) {
                  suppressNextClickRef.current = true;
                  selectShieldWordOrBlock(e.clientX, e.clientY, 'word');
                }
              }}
              onContextMenu={(e) => {
                if (isCopyProtected) {
                  e.preventDefault();
                }
              }}
              onDragStart={(e) => {
                if (isCopyProtected) e.preventDefault();
              }}
              onCopy={(e) => {
                if (isCopyProtected) {
                  e.preventDefault();
                  try {
                    e.clipboardData?.setData('text/plain', '');
                  } catch {
                    // Ignore clipboard errors in restricted contexts
                  }
                }
              }}
              onCut={(e) => {
                if (isCopyProtected) {
                  e.preventDefault();
                  try {
                    e.clipboardData?.setData('text/plain', '');
                  } catch {
                    // Ignore clipboard errors in restricted contexts
                  }
                }
              }}
            >
                {/* Compact floating color-first Highlight + Comment pill over continuous chapter selection */}
                {isCopyProtected && inAppSelection && !isOffline && (highlightsEnabled || commentsEnabled) && (
                  <div
                    data-in-app-action-bar="true"
                    style={{ top: `${inAppSelection.top}px`, left: `${inAppSelection.left}px` }}
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="fixed z-[60] -translate-x-1/2 max-w-[calc(100vw-16px)] flex flex-nowrap items-center gap-1 px-2 py-1.5 bg-card/95 text-foreground backdrop-blur-xl border border-border rounded-full shadow-2xl animate-in zoom-in-95 fade-in duration-150 select-none"
                  >
                    {highlightsEnabled && (
                      <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Pick highlight color">
                        {HIGHLIGHT_COLORS.map((color) => (
                          <button
                            key={color.value}
                            type="button"
                            title={`Highlight ${color.name}`}
                            aria-label={`Highlight in ${color.name}`}
                            onClick={() => handleQuickHighlightColor(color.value, inAppSelectedText)}
                            className="h-8 w-8 rounded-full flex items-center justify-center hover:bg-muted/60 active:scale-90 transition-transform"
                          >
                            <span
                              className={cn(
                                "h-5 w-5 rounded-full ring-1 ring-black/15 dark:ring-white/25 transition-transform",
                                selectedColor === color.value && "ring-2 ring-foreground scale-110"
                              )}
                              style={{ backgroundColor: color.value }}
                            />
                          </button>
                        ))}
                        {findMatchingVisibleHighlightIds(inAppSelectedText).length > 0 && (
                          <button
                            type="button"
                            title="Remove highlight color (keeps posted highlight)"
                            aria-label="Remove highlight color"
                            onClick={() => handleRemoveHighlightColor(inAppSelectedText)}
                            className="h-8 w-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 active:scale-90 transition-all"
                          >
                            <Eraser className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    )}
                    {highlightsEnabled && commentsEnabled && (
                      <div className="w-px h-5 shrink-0 bg-border mx-0.5" />
                    )}
                    {commentsEnabled && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title="Comment on text"
                        aria-label="Comment on selected text"
                        onClick={() => handleAnnotationAction('comment', inAppSelectedText)}
                        className="h-8 w-8 shrink-0 rounded-full text-foreground hover:text-primary hover:bg-primary/10 transition-all"
                      >
                        <MessageSquare className="h-4 w-4" />
                      </Button>
                    )}
                    <div className="w-px h-5 shrink-0 bg-border mx-0.5" />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Close"
                      aria-label="Clear selection"
                      onClick={clearInAppSelection}
                      className="h-8 w-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-all"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                )}

                {editor && !isOffline && !isCopyProtected && (highlightsEnabled || commentsEnabled) && (
                    <BubbleMenu
                      key={`reader-bubble-${highlightsEnabled ? 'h' : ''}${commentsEnabled ? 'c' : ''}`}
                      editor={editor}
                      tippyOptions={{
                        duration: 150,
                        zIndex: 60,
                        placement: 'top',
                        interactive: true,
                        maxWidth: 'calc(100vw - 16px)',
                        appendTo: () => document.body,
                      }}
                      shouldShow={({ editor: activeEditor }) =>
                        Boolean(
                          !isAnnotationDialogOpen &&
                          activeEditor &&
                          !activeEditor.state.selection.empty &&
                          (highlightsEnabled || commentsEnabled)
                        )
                      }
                      className="max-w-[calc(100vw-16px)] flex flex-nowrap items-center gap-1 px-2 py-1.5 bg-card/95 text-foreground backdrop-blur-xl border border-border rounded-full shadow-2xl transform-gpu"
                    >
                        {highlightsEnabled && (
                          <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Pick highlight color">
                            {HIGHLIGHT_COLORS.map((color) => (
                              <button
                                key={color.value}
                                type="button"
                                title={`Highlight ${color.name}`}
                                aria-label={`Highlight in ${color.name}`}
                                onMouseDown={(e) => e.preventDefault()}
                                onTouchStart={(e) => e.stopPropagation()}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={() => handleQuickHighlightColor(color.value)}
                                className="h-8 w-8 rounded-full flex items-center justify-center hover:bg-muted/60 active:scale-90 transition-transform"
                              >
                                <span
                                  className={cn(
                                    "h-5 w-5 rounded-full ring-1 ring-black/15 dark:ring-white/25 transition-transform",
                                    selectedColor === color.value && "ring-2 ring-foreground scale-110"
                                  )}
                                  style={{ backgroundColor: color.value }}
                                />
                              </button>
                            ))}
                            {(editor.isActive('highlight') ||
                              (!editor.state.selection.empty &&
                                findMatchingVisibleHighlightIds(
                                  editor.state.doc.textBetween(
                                    editor.state.selection.from,
                                    editor.state.selection.to,
                                    ' '
                                  )
                                ).length > 0)) && (
                              <button
                                type="button"
                                title="Remove highlight color (keeps posted highlight)"
                                aria-label="Remove highlight color"
                                onMouseDown={(e) => e.preventDefault()}
                                onTouchStart={(e) => e.stopPropagation()}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={() => handleRemoveHighlightColor()}
                                className="h-8 w-8 rounded-full flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 active:scale-90 transition-all"
                              >
                                <Eraser className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        )}
                        {highlightsEnabled && commentsEnabled && (
                          <div className="w-px h-5 shrink-0 bg-border mx-0.5" />
                        )}
                        {commentsEnabled && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="Comment on line"
                            aria-label="Comment on selected line"
                            onMouseDown={(e) => e.preventDefault()}
                            onTouchStart={(e) => e.stopPropagation()}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => handleAnnotationAction('comment')}
                            className="h-8 w-8 shrink-0 rounded-full text-foreground hover:text-primary hover:bg-primary/10 transition-all"
                          >
                            <MessageSquare className="h-4 w-4" />
                          </Button>
                        )}
                    </BubbleMenu>
                )}
                <article className={articleClasses} style={customFontName.trim() ? { fontFamily: customFontName.trim() } : undefined}>
                    <div className="text-center mb-12 sm:mb-20 space-y-4 px-4 sm:px-6 animate-in slide-in-from-top-6 duration-1000">
                        <Badge variant="outline" className="rounded-full px-5 py-1.5 font-black text-[10px] uppercase tracking-[0.4em] bg-primary/5 text-primary border-primary/20 shadow-sm">Part {currentChapter?.order}</Badge>
                        <h2 className="font-headline text-3xl sm:text-5xl md:text-8xl font-bold tracking-tighter leading-none text-foreground [overflow-wrap:anywhere]">{currentChapter?.title}</h2>
                        <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-8 mt-6 text-[10px] md:text-xs font-black uppercase tracking-widest text-muted-foreground/40">
                            <div className="flex items-center gap-2"><Eye className="h-4 w-4 text-primary/30" /><span>{formatCompactNumber(displayedChapterViews)} Reads</span></div>
                            <div className="flex items-center gap-2"><ThumbsUp className="h-4 w-4 text-primary/30" /><span>{formatCompactNumber(displayedChapterVotes)} Votes</span></div>
                            <div className="flex items-center gap-2"><Timer className="h-4 w-4 text-primary/30" /><span>{totalMinutes} MIN READ</span></div>
                        </div>
                    </div>
                    <div ref={proseOverlayRef} className="relative w-full min-w-0">
                        {savedOverlayRects.map((item) =>
                          item.rects.map((r, idx) => (
                            <div
                              key={`${item.id}-${idx}`}
                              aria-hidden="true"
                              style={{
                                left: `${r.left}px`,
                                top: `${r.top}px`,
                                width: `${r.width}px`,
                                height: `${r.height}px`,
                                backgroundColor: hexToRgba(
                                  item.color,
                                  pageTheme === 'dark' || pageTheme === 'black' ? 0.24 : 0.4
                                ),
                                borderBottom: `2px solid ${hexToRgba(item.color, 0.85)}`,
                              }}
                              className="pointer-events-none absolute z-[12] rounded-[3px]"
                            />
                          ))
                        )}
                        {isCopyProtected && activePreviewHighlight && activePreviewHighlight.rects.map((r, idx) => (
                          <div
                            key={`preview-${idx}`}
                            aria-hidden="true"
                            style={{
                              left: `${r.left}px`,
                              top: `${r.top}px`,
                              width: `${r.width}px`,
                              height: `${r.height}px`,
                              backgroundColor: hexToRgba(
                                activePreviewHighlight.color,
                                pageTheme === 'dark' || pageTheme === 'black' ? 0.3 : 0.48
                              ),
                              borderBottom: `2px solid ${activePreviewHighlight.color}`,
                            }}
                            className="pointer-events-none absolute z-[14] rounded-[3px] transition-colors duration-150"
                          />
                        ))}
                        {isCopyProtected && inAppSelection && inAppSelection.rects.map((r, idx) => (
                          <div
                            key={idx}
                            aria-hidden="true"
                            style={{
                              left: `${r.left}px`,
                              top: `${r.top}px`,
                              width: `${r.width}px`,
                              height: `${r.height}px`,
                            }}
                            className="pointer-events-none absolute z-[15] bg-primary/25 rounded-[3px]"
                          />
                        ))}
                        {isCopyProtected && inAppSelection && (
                          <>
                            <div
                              data-shield-handle="start"
                              aria-hidden="true"
                              style={{
                                left: `${inAppSelection.startHandle.x}px`,
                                top: `${inAppSelection.startHandle.y}px`,
                                height: `${inAppSelection.startHandle.height}px`,
                              }}
                              onPointerDown={(ev) => {
                                ev.preventDefault();
                                ev.stopPropagation();
                                pointerDownPosRef.current = { x: ev.clientX, y: ev.clientY };
                                suppressNextClickRef.current = true;
                                if (shieldOrderedRangeRef.current) {
                                  shieldAnchorCaretRef.current = shieldOrderedRangeRef.current.hi;
                                  shieldFocusCaretRef.current = shieldOrderedRangeRef.current.lo;
                                }
                                dragHandleRef.current = 'start';
                                try {
                                  ev.currentTarget.setPointerCapture?.(ev.pointerId);
                                } catch {
                                  // Ignore unsupported pointer capture states
                                }
                              }}
                              className="absolute z-[30] w-0 touch-none cursor-ew-resize select-none"
                            >
                              <div className="absolute -top-3 -bottom-7 -left-6 -right-6" />
                              <div className="absolute -left-[1.5px] top-0 bottom-0 w-[2.5px] rounded-full bg-primary" />
                              <div className="absolute -left-[7px] -bottom-[14px] h-[14px] w-[14px] rounded-full bg-primary border-2 border-background shadow-md pointer-events-none" />
                            </div>
                            <div
                              data-shield-handle="end"
                              aria-hidden="true"
                              style={{
                                left: `${inAppSelection.endHandle.x}px`,
                                top: `${inAppSelection.endHandle.y}px`,
                                height: `${inAppSelection.endHandle.height}px`,
                              }}
                              onPointerDown={(ev) => {
                                ev.preventDefault();
                                ev.stopPropagation();
                                pointerDownPosRef.current = { x: ev.clientX, y: ev.clientY };
                                suppressNextClickRef.current = true;
                                if (shieldOrderedRangeRef.current) {
                                  shieldAnchorCaretRef.current = shieldOrderedRangeRef.current.lo;
                                  shieldFocusCaretRef.current = shieldOrderedRangeRef.current.hi;
                                }
                                dragHandleRef.current = 'end';
                                try {
                                  ev.currentTarget.setPointerCapture?.(ev.pointerId);
                                } catch {
                                  // Ignore unsupported pointer capture states
                                }
                              }}
                              className="absolute z-[30] w-0 touch-none cursor-ew-resize select-none"
                            >
                              <div className="absolute -top-3 -bottom-7 -left-6 -right-6" />
                              <div className="absolute -left-[1px] top-0 bottom-0 w-[2.5px] rounded-full bg-primary" />
                              <div className="absolute -left-[7px] -bottom-[14px] h-[14px] w-[14px] rounded-full bg-primary border-2 border-background shadow-md pointer-events-none" />
                            </div>
                          </>
                        )}
                        <EditorContent editor={editor} />
                    </div>
                    {(currentChapter?.authorNote || currentChapter?.atmosphere || currentChapter?.featuredCast) && (
                        <aside className="mt-14 rounded-3xl bg-card/60 backdrop-blur-xl border border-border/50 p-6 sm:p-8 space-y-4 text-sm">
                            {currentChapter.authorNote && (
                                <div className="space-y-1">
                                    <p className="text-xs font-semibold text-primary">Author&apos;s Note</p>
                                    <p className="text-foreground/90 whitespace-pre-line leading-relaxed">{currentChapter.authorNote}</p>
                                </div>
                            )}
                            {(currentChapter.atmosphere || currentChapter.featuredCast) && (
                                <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground pt-2 border-t border-border/40">
                                    {currentChapter.atmosphere && <span>Atmosphere: {currentChapter.atmosphere}</span>}
                                    {currentChapter.featuredCast && <span>Cast: {currentChapter.featuredCast}</span>}
                                </div>
                            )}
                        </aside>
                    )}

                    {activeEndCard && (activeEndCard.message || activeEndCard.prompt || activeEndCard.title) && (
                        <aside className="not-prose mt-10 rounded-3xl bg-primary/5 border border-primary/20 p-6 sm:p-8 space-y-4 shadow-sm">
                            <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="h-9 w-9 rounded-2xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                                        <Sparkles className="h-4 w-4" />
                                    </div>
                                    <div className="min-w-0">
                                        <h3 className="font-headline font-bold text-base sm:text-lg text-foreground truncate">
                                            {activeEndCard.title || 'Thanks for reading!'}
                                        </h3>
                                        <p className="text-xs text-muted-foreground">by @{story.author?.username || 'author'}</p>
                                    </div>
                                </div>
                            </div>

                            {activeEndCard.message && (
                                <p className="text-sm text-foreground/90 whitespace-pre-line leading-relaxed">
                                    {activeEndCard.message}
                                </p>
                            )}

                            {activeEndCard.prompt && (
                                <div className="p-3.5 rounded-2xl bg-background/70 border border-border/60">
                                    <p className="text-xs font-semibold uppercase tracking-wider text-primary mb-1">Reader Prompt</p>
                                    <p className="text-sm italic text-foreground/90">“{activeEndCard.prompt}”</p>
                                </div>
                            )}

                            {!isOffline && activeEndCard.ctaType && activeEndCard.ctaType !== 'none' && (
                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                    {activeEndCard.ctaType === 'comment' && commentsEnabled && (
                                        <Button
                                            size="sm"
                                            className="rounded-full px-5 gap-2"
                                            onClick={() => {
                                              const q = activeEndCard.prompt ? `?quote=${encodeURIComponent(activeEndCard.prompt)}` : '';
                                              router.push(`/stories/${activeStoryId}/read/${activeChapterId}/comments${q}`);
                                            }}
                                        >
                                            <MessageSquare className="h-4 w-4" /> Answer in Comments
                                        </Button>
                                    )}
                                    {activeEndCard.ctaType === 'vote' && (
                                        <Button
                                            size="sm"
                                            className="rounded-full px-5 gap-2"
                                            onClick={handleVoteClick}
                                            disabled={isVoting}
                                        >
                                            <ThumbsUp className="h-4 w-4" />
                                            {hasVotedCurrentChapter ? 'Voted' : 'Support with a Vote'}
                                        </Button>
                                    )}
                                    {activeEndCard.ctaType === 'follow' && story.author?.id && (
                                        <Link href={`/profile/${story.author.id}`}>
                                            <Button size="sm" className="rounded-full px-5 gap-2">
                                                <Users className="h-4 w-4" /> Join @{story.author.username}&apos;s Circle
                                            </Button>
                                        </Link>
                                    )}
                                    {hasConfiguredAuthorSupport(authorSupportProfile?.supportSettings) && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="rounded-full px-5 gap-2 border-primary/35 text-primary hover:bg-primary/10"
                                            onClick={() => {
                                                setSupportInitialTab('support');
                                                setIsSupportSheetOpen(true);
                                            }}
                                        >
                                            <HeartHandshake className="h-4 w-4" /> Support Writer
                                        </Button>
                                    )}
                                </div>
                            )}
                        </aside>
                    )}

                </article>
            </div>
        ) : (
            <div className="flex flex-col items-center justify-center min-h-[70vh] p-6 sm:p-8 text-center animate-in fade-in zoom-in-95 duration-500">
              <div className="h-20 w-20 rounded-3xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center mb-6">
                <Lock className="h-10 w-10 text-amber-500" />
              </div>
              <h2 className="text-2xl sm:text-3xl font-headline font-bold mb-2">
                {accessReason === 'exclusive' ? 'Special Access Chapter' : 'Chapter Locked'}
              </h2>
              <p className="text-sm text-muted-foreground max-w-md mb-4 leading-relaxed">
                {accessReason === 'exclusive'
                  ? currentChapter?.supportUnlockEnabled
                    ? `Support @${story.author?.username || 'the author'} with a voluntary in-kind contribution via GCash, Maya, Philippine Bank, or their external tip website to request unlock access.`
                    : `This exclusive chapter is available to invited readers and supporters of @${story.author?.username || 'the author'}.`
                  : 'This chapter is currently locked or scheduled for a later release.'}
              </p>
              {accessReason === 'exclusive' && (currentChapter?.supportSuggestedAmount || currentChapter?.supportPerksNote) && (
                <div className="max-w-md w-full rounded-2xl border border-primary/25 bg-primary/5 p-4 mb-6 text-left space-y-1">
                  {currentChapter.supportSuggestedAmount && (
                    <p className="text-xs font-bold text-primary tabular-nums">
                      Suggested In-Kind Contribution: {currentChapter.supportSuggestedAmount}
                    </p>
                  )}
                  {currentChapter.supportPerksNote && (
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {currentChapter.supportPerksNote}
                    </p>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-center gap-3">
                {!isOffline && accessReason === 'exclusive' && (
                  <Button
                    type="button"
                    className="rounded-full px-7 h-12 sm:h-13 font-bold text-xs sm:text-sm gap-2 shadow-lg shadow-primary/25"
                    onClick={() => {
                      setSupportInitialTab(hasConfiguredAuthorSupport(authorSupportProfile?.supportSettings) ? 'support' : 'unlock');
                      setIsSupportSheetOpen(true);
                    }}
                  >
                    <HeartHandshake className="h-4 w-4" />
                    Donate / Request Access
                  </Button>
                )}
                <Button
                  variant="outline"
                  className="rounded-full px-8 h-12 sm:h-13 font-bold text-xs border-border/50"
                  onClick={() => router.push(isOffline ? '/library' : `/stories/${activeStoryId}`)}
                >
                  {isOffline ? 'Back to Library' : 'Back to Story'}
                </Button>
              </div>
            </div>
        )}
      </main>

      <footer className={cn(
        'fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-1rem)] sm:w-[95%] max-w-xl md:max-w-3xl px-1 sm:px-4 transition-all duration-300 ease-out transform-gpu',
        controlsVisible && !isInteractionLocked ? 'translate-y-0 opacity-100 pointer-events-auto' : 'translate-y-24 opacity-0 scale-95 pointer-events-none'
      )}>
        <div className="bg-card/90 text-foreground backdrop-blur-3xl border border-border/60 shadow-[0_25px_60px_rgba(0,0,0,0.35)] rounded-[2.5rem] p-2 flex items-center justify-between">
            <Button variant="ghost" size="icon" className="h-12 w-12 rounded-full transition-all active:scale-90 shrink-0" onClick={() => prevChapterId && navigateToChapter(prevChapterId)} disabled={!prevChapterId}><ArrowLeft className="h-6 w-6" /></Button>
            <div className="flex items-center gap-0.5 sm:gap-1 bg-muted/40 rounded-full p-1 border border-white/5 shadow-inner">
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn("rounded-full h-10 md:h-12 px-3.5 sm:px-5 gap-2 transition-all", isOffline && "opacity-40 cursor-not-allowed")}
                  onClick={handleVoteClick}
                  disabled={isVoting || isOffline}
                  title={isOffline ? "Voting unavailable offline" : "Vote for this chapter"}
                >
                  <ThumbsUp className={cn("h-5 w-5", hasVotedCurrentChapter && "fill-primary text-primary")} />
                  <span className="text-xs font-black tabular-nums">{formatCompactNumber(displayedChapterVotes)}</span>
                </Button>

                {isOffline || !commentsEnabled ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled
                    className="rounded-full h-10 md:h-12 px-3.5 sm:px-5 gap-2 opacity-40 cursor-not-allowed"
                    title={isOffline ? "Comments unavailable offline" : "Comments paused by author"}
                  >
                    <MessageSquare className="h-5 w-5" />
                    <span className="text-xs font-black tabular-nums">{formatCompactNumber(currentChapter?.commentsCount || 0)}</span>
                  </Button>
                ) : (
                  <Link href={`/stories/${activeStoryId}/read/${activeChapterId}/comments`} passHref>
                    <Button variant="ghost" size="sm" className="rounded-full h-10 md:h-12 px-3.5 sm:px-5 gap-2">
                      <MessageSquare className="h-5 w-5" />
                      <span className="text-xs font-black tabular-nums">{formatCompactNumber(currentChapter?.commentsCount || 0)}</span>
                    </Button>
                  </Link>
                )}

                <div className="w-px h-6 bg-border/40 mx-0.5 sm:mx-1" />

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={isOffline}
                  className={cn(
                    "rounded-full h-10 md:h-12 w-10 md:w-12 transition-all",
                    hasConfiguredAuthorSupport(authorSupportProfile?.supportSettings)
                      ? "text-primary bg-primary/10 hover:bg-primary/20"
                      : "text-foreground/80 hover:bg-muted/60",
                    isOffline && "opacity-40 cursor-not-allowed"
                  )}
                  onClick={() => {
                    setSupportInitialTab(!isAccessGranted && accessReason === 'exclusive' ? 'unlock' : 'support');
                    setIsSupportSheetOpen(true);
                  }}
                  aria-label="Support author with GCash, Maya, Bank, or external donation site"
                  title={
                    isOffline
                      ? "Support options unavailable offline"
                      : "Support author (GCash, Maya, PH Bank, QR or external site)"
                  }
                >
                  <HeartHandshake className="h-5 w-5" />
                </Button>

                <Button
                  variant="ghost"
                  size="icon"
                  disabled={isOffline}
                  className={cn("rounded-full h-10 md:h-12 w-10 md:w-12", isInLibrary ? "text-primary bg-primary/5" : "", isOffline && "opacity-40 cursor-not-allowed")}
                  onClick={handleLibraryAction}
                  title={isOffline ? "Library sync unavailable offline" : isInLibrary ? "Remove from Library" : "Add to Library"}
                >
                  {isInLibrary ? <BookmarkCheck className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
                </Button>
            </div>
            <Button variant="ghost" size="icon" className="h-12 w-12 rounded-full transition-all active:scale-90 shrink-0" onClick={() => nextChapterId && navigateToChapter(nextChapterId)} disabled={!nextChapterId}><ArrowRight className="h-6 w-6" /></Button>
        </div>
      </footer>

      {story && currentChapter && (
        <ChapterSupportSheet
          open={isSupportSheetOpen}
          onOpenChange={setIsSupportSheetOpen}
          story={story}
          chapter={currentChapter}
          authorProfile={authorSupportProfile}
          isLoadingAuthor={isLoadingAuthorSupport}
          isOffline={isOffline}
          isLockedExclusive={!isAccessGranted && accessReason === 'exclusive'}
          initialTab={supportInitialTab}
        />
      )}
      
      <Sheet open={isAnnotationDialogOpen} onOpenChange={handleAnnotationDialogOpenChange}>
          <SheetContent
            side="bottom"
            className="max-h-[78dvh] flex flex-col p-0 gap-0 rounded-t-3xl border-t border-border/60 border-x-0 border-b-0 shadow-2xl bg-background/95 backdrop-blur-2xl overflow-hidden"
          >
              <div className="shrink-0 px-4 pt-2.5 pb-2.5 border-b border-border/40">
                <div className="mx-auto w-10 h-1 rounded-full bg-muted-foreground/25 mb-2.5" />
                <SheetHeader className="text-left space-y-0 pr-9">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3.5 w-3.5 rounded-full shrink-0 ring-1 ring-black/15 dark:ring-white/25"
                      style={{ backgroundColor: selectedColor }}
                    />
                    <SheetTitle className="font-headline text-base font-bold leading-tight">
                      Save Highlight
                    </SheetTitle>
                    <span className="text-xs font-medium text-muted-foreground">
                      · {HIGHLIGHT_COLORS.find((c) => c.value === selectedColor)?.name || 'Custom'}
                    </span>
                  </div>
                  <SheetDescription className="sr-only">
                    Add a note or adjust color and visibility for your saved highlight
                  </SheetDescription>
                </SheetHeader>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
                  <div className="rounded-2xl px-3.5 py-2.5 bg-muted/25 border border-border/50 max-h-24 overflow-y-auto">
                    <p className="italic text-sm leading-relaxed font-serif text-foreground">
                      <span
                        className="px-1 py-0.5 rounded-sm [box-decoration-break:clone] [-webkit-box-decoration-break:clone]"
                        style={{
                          backgroundColor: hexToRgba(selectedColor, 0.38),
                          borderBottom: `2px solid ${selectedColor}`,
                        }}
                      >
                        &ldquo;{selectedText}&rdquo;
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-1.5" role="group" aria-label="Change highlight color">
                      {HIGHLIGHT_COLORS.map((color) => {
                        const isActive = selectedColor === color.value;
                        return (
                          <button
                            key={color.value}
                            type="button"
                            title={color.name}
                            aria-label={`Use ${color.name} highlight`}
                            aria-pressed={isActive}
                            onClick={() => handleChangeDialogColor(color.value)}
                            className={cn(
                              "h-9 w-9 rounded-full flex items-center justify-center border-2 transition-all",
                              isActive
                                ? "border-foreground scale-105 shadow-sm"
                                : "border-transparent opacity-75 hover:opacity-100"
                            )}
                            style={{ backgroundColor: color.value }}
                          >
                            {isActive && <Check className="h-4 w-4 text-zinc-900 stroke-[2.75]" />}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        title="Remove highlight color (keeps posted highlight)"
                        aria-label="Remove highlight color"
                        onClick={() => handleRemoveHighlightColor(selectedText)}
                        className="h-9 w-9 rounded-full flex items-center justify-center border border-border/70 bg-muted/40 text-muted-foreground hover:text-destructive hover:border-destructive/40 hover:bg-destructive/10 transition-all"
                      >
                        <Eraser className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="inline-flex items-center rounded-xl bg-muted/50 p-1 border border-border/50" role="group" aria-label="Highlight visibility">
                      <button
                        type="button"
                        onClick={() => setAnnotationVisibility('public')}
                        aria-pressed={annotationVisibility === 'public'}
                        className={cn(
                          "h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all",
                          annotationVisibility === 'public'
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <Globe className="h-3.5 w-3.5" />
                        Public
                      </button>
                      <button
                        type="button"
                        onClick={() => setAnnotationVisibility('private')}
                        aria-pressed={annotationVisibility === 'private'}
                        className={cn(
                          "h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all",
                          annotationVisibility === 'private'
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Private
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="highlight-note-input" className="text-xs font-semibold text-muted-foreground">
                      Note (optional)
                    </Label>
                    <Textarea
                      id="highlight-note-input"
                      value={annotationNote}
                      onChange={(e) => setAnnotationNote(e.target.value)}
                      placeholder="Add a thought about this passage..."
                      className="bg-muted/30 border border-border/50 rounded-xl text-sm p-3 min-h-[70px] max-h-[120px] resize-none focus-visible:ring-primary/25"
                    />
                  </div>
              </div>

              <div className="shrink-0 px-4 py-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] border-t border-border/50 bg-background/95 flex items-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleAnnotationDialogOpenChange(false)}
                  className="h-11 rounded-xl px-4 text-sm font-semibold"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={saveAnnotation}
                  disabled={isSavingAnnotation || isOffline}
                  className="h-11 flex-1 rounded-xl bg-primary text-primary-foreground font-semibold text-sm shadow-md gap-2"
                >
                  {isSavingAnnotation ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  Save Highlight
                </Button>
              </div>
          </SheetContent>
      </Sheet>
      
      <style dangerouslySetInnerHTML={{ __html: zenFocusStyles + `
        /* Remove any trailing blank spacing at the end of chapter text */
        .ProseMirror { margin-bottom: 0 !important; padding-bottom: 0 !important; }
        .ProseMirror > *:last-child { margin-bottom: 0 !important; padding-bottom: 0 !important; }
        .ProseMirror mark {
            color: #18181b !important;
            border-radius: 0.25rem;
            padding: 0.04em 0.14em;
            box-decoration-break: clone;
            -webkit-box-decoration-break: clone;
        }
        /* Dynamic Discussion Node Visibility */
        .ProseMirror p { cursor: pointer; }
        .discussion-node {
            position: absolute;
            bottom: 4px;
            right: -24px;
            font-size: 14px;
            opacity: 0;
            pointer-events: none;
            transition: all 0.3s;
            transform: scale(0.8);
        }
        .ProseMirror p[data-has-comments="true"] .discussion-node {
            opacity: 0.4;
            pointer-events: auto;
        }
        .ProseMirror p[data-has-comments="true"]:hover .discussion-node {
            opacity: 1;
            transform: scale(1.1);
            right: -28px;
        }
      ` }} />
    </div>
    </TooltipProvider>
  );
}