'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import CharacterCount from '@tiptap/extension-character-count';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Highlight from '@tiptap/extension-highlight';
import {
  Save,
  Sparkles,
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Highlighter,
  Undo2,
  Redo2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Type,
  X,
  Loader2,
  CheckCircle2,
  MessageSquare,
  Music,
  Users,
  Eraser,
  SeparatorHorizontal,
  Eye,
  ArrowLeft,
  Camera,
  Heading2,
  Heading3,
  Quote,
  List,
  ListOrdered,
  Pilcrow,
  Search,
  Maximize2,
  Minimize2,
  History,
  Trash2,
  ChevronDown,
  Target,
  AlertCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { db } from '@/lib/firebase';
import { doc, onSnapshot, Timestamp } from 'firebase/firestore';
import Image from 'next/image';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { Textarea } from '@/components/ui/textarea';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { fetchChapterContent, saveChapterWithSubcollectionFallback } from '@/lib/chapter-storage';
import type { Chapter, Story } from '@/types';
import { canWriteStories, getAccountRoleLabel, isAppOwner } from '@/lib/ownership';

const SUGGESTED_FONTS = [
  { name: 'Plus Jakarta Sans', value: '"Plus Jakarta Sans", var(--font-inter), sans-serif' },
  { name: 'Lora Editorial', value: 'Lora, Georgia, serif' },
  { name: 'Merriweather', value: 'Merriweather, Georgia, serif' },
  { name: 'Playfair Display', value: '"Playfair Display", Georgia, serif' },
  { name: 'DM Sans', value: '"DM Sans", sans-serif' },
  { name: 'System Sans', value: 'system-ui, sans-serif' },
  { name: 'System Serif', value: 'Georgia, serif' },
  { name: 'JetBrains Mono', value: '"JetBrains Mono", monospace' },
];

const WORD_GOAL_PRESETS = [0, 500, 1000, 2000, 3000];

const LINE_HEIGHT_OPTIONS: { id: 'cozy' | 'relaxed' | 'airy'; label: string; value: number }[] = [
  { id: 'cozy', label: 'Cozy', value: 1.6 },
  { id: 'relaxed', label: 'Relaxed', value: 1.85 },
  { id: 'airy', label: 'Airy', value: 2.1 },
];

function escapeRegExp(str: string) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function saveVersionSnapshot(storyId: string, chapterId: string, chapterTitle: string, content: string) {
  if (typeof window === 'undefined' || !storyId || !chapterId) return;
  try {
    const key = `versionHistory-${storyId}-${chapterId}`;
    const raw = sessionStorage.getItem(key);
    const existing: Array<{ timestamp: number; content: string; chapterTitle: string }> = raw
      ? JSON.parse(raw)
      : [];
    const last = existing[0];
    if (last && last.content === content && last.chapterTitle === chapterTitle) {
      return;
    }
    const next = [
      {
        timestamp: Date.now(),
        content,
        chapterTitle: chapterTitle || 'Untitled Part',
      },
      ...existing,
    ].slice(0, 20);
    sessionStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export default function ChapterEditorClient({
  storyId,
  chapterId,
}: {
  storyId: string;
  chapterId: string;
}) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();

  const [storyDetails, setStoryDetails] = useState<Story | null>(null);
  const [isLoadingStory, setIsLoadingStory] = useState(true);
  const [storyLoadError, setStoryLoadError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [newTag, setNewTag] = useState('');
  const [headerImage, setHeaderImage] = useState<string | null>(null);
  const [isUploadingCover, setIsUploadingCover] = useState(false);

  // Reader Experience Metadata (persisted to Firestore)
  const [authorNote, setAuthorNote] = useState('');
  const [atmosphere, setAtmosphere] = useState('');
  const [featuredCast, setFeaturedCast] = useState('');

  // Studio UI & Typography States
  const [customFont, setCustomFont] = useState(SUGGESTED_FONTS[0].value);
  const [fontSize, setFontSize] = useState('18');
  const [lineSpacing, setLineSpacing] = useState<'cozy' | 'relaxed' | 'airy'>('relaxed');
  const [wordGoal, setWordGoal] = useState<number>(1000);
  const [focusMode, setFocusMode] = useState(false);

  // Save & Publish States
  const [saveState, setSaveState] = useState<'saved' | 'unsaved' | 'saving' | 'error'>('saved');
  const [isSaving, setIsSaving] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  // Find & Replace State
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);

  // Hydration & Autosave refs
  const hydratedKeyRef = useRef<string | null>(null);
  const latestStoryRef = useRef<Story | null>(null);
  const latestTitleRef = useRef(title);
  const latestTagsRef = useRef(tags);
  const latestHeaderImageRef = useRef(headerImage);
  const latestAuthorNoteRef = useRef(authorNote);
  const latestAtmosphereRef = useRef(atmosphere);
  const latestFeaturedCastRef = useRef(featuredCast);
  const latestWordGoalRef = useRef(wordGoal);
  const latestCustomFontRef = useRef(customFont);
  const latestFontSizeRef = useRef(fontSize);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  latestStoryRef.current = storyDetails;
  latestTitleRef.current = title;
  latestTagsRef.current = tags;
  latestHeaderImageRef.current = headerImage;
  latestAuthorNoteRef.current = authorNote;
  latestAtmosphereRef.current = atmosphere;
  latestFeaturedCastRef.current = featuredCast;
  latestWordGoalRef.current = wordGoal;
  latestCustomFontRef.current = customFont;
  latestFontSizeRef.current = fontSize;

  const [, setEditorTick] = useState(0);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
      }),
      Underline,
      Highlight.configure({ multicolor: true }),
      CharacterCount,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
    ],
    content: '',
    editorProps: {
      attributes: {
        'data-placeholder': 'Begin your chapter here...',
        class:
          'focus:outline-none prose prose-lg dark:prose-invert max-w-none min-h-[55vh] text-foreground dark:text-white leading-relaxed selection:bg-primary/30',
      },
    },
    onUpdate: () => {
      setEditorTick((t) => t + 1);
      if (hydratedKeyRef.current === `${storyId}:${chapterId}`) {
        setSaveState('unsaved');
      }
    },
    onSelectionUpdate: () => {
      setEditorTick((t) => t + 1);
    },
  });

  // Load Story & Chapter
  useEffect(() => {
    if (!storyId || !chapterId) {
      setIsLoadingStory(false);
      setStoryLoadError('Missing story or chapter identifier.');
      return;
    }
    if (!db) {
      setIsLoadingStory(false);
      setStoryLoadError('Database connection is unavailable.');
      return;
    }

    setIsLoadingStory(true);
    setStoryLoadError(null);

    const unsub = onSnapshot(
      doc(db, 'stories', storyId),
      (docSnap) => {
        if (!docSnap.exists()) {
          setStoryDetails(null);
          setStoryLoadError('Story could not be found.');
          setIsLoadingStory(false);
          return;
        }

        const data = { id: docSnap.id, ...docSnap.data() } as Story;
        setStoryDetails(data);
        const chapter = data.chapters?.find((c) => c.id === chapterId);
        if (!chapter) {
          setStoryLoadError('This chapter could not be found in the story.');
          setIsLoadingStory(false);
          return;
        }

        const hydrationKey = `${storyId}:${chapterId}`;
        if (hydratedKeyRef.current !== hydrationKey) {
          setTitle(chapter.title || '');
          setTags(chapter.warningTags || []);
          setHeaderImage(chapter.headerImage || null);
          setAuthorNote(chapter.authorNote || '');
          setAtmosphere(chapter.atmosphere || '');
          setFeaturedCast(chapter.featuredCast || '');
          if (typeof chapter.wordGoal === 'number') setWordGoal(chapter.wordGoal);
          if (chapter.editorFont) setCustomFont(chapter.editorFont);
          if (chapter.editorFontSize) setFontSize(chapter.editorFontSize);

          if (editor) {
            hydratedKeyRef.current = hydrationKey;
            if (chapter.hasExternalContent && !chapter.content) {
              fetchChapterContent(storyId, chapter)
                .then((loadedHtml) => {
                  if (hydratedKeyRef.current !== hydrationKey) return;
                  editor.commands.setContent(loadedHtml || '', false);
                  setSaveState('saved');
                })
                .catch(() => {
                  setSaveState('saved');
                });
            } else {
              const initialHtml = chapter.content || '';
              editor.commands.setContent(initialHtml, false);
              setSaveState('saved');
            }
          }
        }

        setIsLoadingStory(false);
      },
      (err) => {
        console.error('Error loading chapter:', err);
        setStoryLoadError('Failed to load chapter from cloud.');
        setIsLoadingStory(false);
      }
    );

    return () => unsub();
  }, [storyId, chapterId, editor]);

  // If editor initializes slightly after Firestore snapshot arrived
  useEffect(() => {
    const hydrationKey = `${storyId}:${chapterId}`;
    if (!editor || !storyDetails || hydratedKeyRef.current === hydrationKey) return;
    const chapter = storyDetails.chapters?.find((c) => c.id === chapterId);
    if (chapter) {
      hydratedKeyRef.current = hydrationKey;
      if (chapter.hasExternalContent && !chapter.content) {
        fetchChapterContent(storyId, chapter)
          .then((loadedHtml) => {
            if (hydratedKeyRef.current !== hydrationKey) return;
            editor.commands.setContent(loadedHtml || '', false);
            setSaveState('saved');
          })
          .catch(() => {
            setSaveState('saved');
          });
      } else {
        editor.commands.setContent(chapter.content || '', false);
        setSaveState('saved');
      }
    }
  }, [editor, storyDetails, storyId, chapterId]);

  const wordCount = editor?.storage.characterCount.words() || 0;
  const charCount = editor?.storage.characterCount.characters() || 0;
  const estimatedReadMinutes = Math.max(1, Math.round(wordCount / 225));
  const goalProgress = wordGoal > 0 ? Math.min(100, Math.round((wordCount / wordGoal) * 100)) : 0;

  const persistChapterFields = useCallback(
    async (
      overrides: Partial<Chapter> = {},
      options: { silent?: boolean; snapshot?: boolean } = {}
    ) => {
      const currentStory = latestStoryRef.current;
      if (!db || !storyId || !chapterId || !currentStory) return false;

      if (!options.silent) setIsSaving(true);
      setSaveState('saving');

      try {
        const htmlContent = editor ? editor.getHTML() : '';
        const currentWords = editor ? editor.storage.characterCount.words() : 0;

        const updatedChapters = (currentStory.chapters || []).map((c) => {
          if (c.id !== chapterId) return c;
          return {
            ...c,
            title: latestTitleRef.current.trim() || c.title || 'Untitled Part',
            content: htmlContent,
            wordCount: currentWords,
            warningTags: latestTagsRef.current,
            headerImage: latestHeaderImageRef.current,
            authorNote: latestAuthorNoteRef.current,
            atmosphere: latestAtmosphereRef.current,
            featuredCast: latestFeaturedCastRef.current,
            wordGoal: latestWordGoalRef.current,
            editorFont: latestCustomFontRef.current,
            editorFontSize: latestFontSizeRef.current,
            ...overrides,
          };
        });

        await saveChapterWithSubcollectionFallback({
          storyId,
          chapterId,
          htmlContent,
          updatedChapters,
        });

        if (options.snapshot && htmlContent) {
          saveVersionSnapshot(
            storyId,
            chapterId,
            latestTitleRef.current.trim() || 'Untitled Part',
            htmlContent
          );
        }

        setSaveState('saved');
        return true;
      } catch (err) {
        console.error('Save chapter error:', err);
        setSaveState('error');
        if (!options.silent) {
          toast({ title: 'Could not save draft', variant: 'destructive' });
        }
        return false;
      } finally {
        if (!options.silent) setIsSaving(false);
      }
    },
    [storyId, chapterId, editor, toast]
  );

  // Debounced autosave when unsaved
  useEffect(() => {
    if (saveState !== 'unsaved') return;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);

    autosaveTimerRef.current = setTimeout(() => {
      void persistChapterFields({}, { silent: true, snapshot: false });
    }, 2400);

    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, [saveState, title, tags, authorNote, atmosphere, featuredCast, wordGoal, customFont, fontSize, persistChapterFields]);

  // Warn before unloading if unsaved changes remain
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saveState === 'unsaved' || saveState === 'saving') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [saveState]);

  const handleManualSave = async () => {
    const ok = await persistChapterFields({}, { silent: false, snapshot: true });
    if (ok) {
      toast({ title: 'Draft Saved', description: `${wordCount.toLocaleString()} words synced to cloud.` });
    }
  };

  const handlePublish = async () => {
    if (!db || !storyId || !chapterId || !storyDetails || !user) return;
    setIsPublishing(true);
    try {
      const existingChapter = storyDetails.chapters?.find((c) => c.id === chapterId);
      const wasAlreadyPublished = existingChapter?.status === 'Published';
      const htmlContent = editor?.getHTML() ?? existingChapter?.content ?? '';

      const updatedChapters = (storyDetails.chapters || []).map((c) => {
        if (c.id !== chapterId) return c;
        return {
          ...c,
          title: title.trim() || c.title || 'Untitled Part',
          content: htmlContent,
          status: 'Published' as const,
          publishedAt: c.publishedAt || Timestamp.now(),
          wordCount,
          warningTags: tags,
          headerImage,
          authorNote,
          atmosphere,
          featuredCast,
          wordGoal,
          editorFont: customFont,
          editorFontSize: fontSize,
        };
      });

      const nextStoryStatus = storyDetails.status === 'Draft' ? 'Ongoing' : storyDetails.status;
      await saveChapterWithSubcollectionFallback({
        storyId,
        chapterId,
        htmlContent,
        updatedChapters,
        extraStoryFields: { status: nextStoryStatus },
      });

      saveVersionSnapshot(storyId, chapterId, title.trim() || 'Untitled Part', htmlContent);
      setSaveState('saved');

      const { notifyFollowersOnPublish } = await import('@/lib/notifyFollowers');
      if (storyDetails.visibility !== 'Private' && !wasAlreadyPublished) {
        await notifyFollowersOnPublish({
          author: {
            id: storyDetails.author?.id || user.id,
            username: storyDetails.author?.username || user.username,
            displayName: storyDetails.author?.displayName || user.displayName,
            avatarUrl: storyDetails.author?.avatarUrl || user.avatarUrl,
          },
          storyId,
          storyTitle: storyDetails.title || 'Untitled',
          chapterId,
          chapterTitle: title.trim() || existingChapter?.title || 'New Chapter',
          kind: storyDetails.status === 'Draft' ? 'book_published' : 'new_chapter',
        });
      }

      setShowSuccess(true);
    } catch (error) {
      console.error('Publish chapter error:', error);
      toast({ title: 'Failed to publish chapter', variant: 'destructive' });
    } finally {
      setIsPublishing(false);
    }
  };

  const handleAddTag = () => {
    const clean = newTag.trim();
    if (clean && !tags.includes(clean)) {
      const updated = [...tags, clean];
      setTags(updated);
      setNewTag('');
      setSaveState('unsaved');
    }
  };

  const handleRemoveTag = (tag: string) => {
    setTags((prev) => prev.filter((t) => t !== tag));
    setSaveState('unsaved');
  };

  const handleHeaderImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Please choose an image file', variant: 'destructive' });
      return;
    }

    setIsUploadingCover(true);
    try {
      const uploadedUrl = await uploadToCloudinary(file, 'image');
      setHeaderImage(uploadedUrl);
      latestHeaderImageRef.current = uploadedUrl;
      await persistChapterFields({ headerImage: uploadedUrl }, { silent: true });
      toast({ title: 'Chapter cover updated' });
    } catch (err) {
      console.error('Cover upload error:', err);
      toast({ title: 'Cover upload failed', description: 'Please try a smaller image.', variant: 'destructive' });
    } finally {
      setIsUploadingCover(false);
      e.target.value = '';
    }
  };

  const handleRemoveHeaderImage = async () => {
    setHeaderImage(null);
    latestHeaderImageRef.current = null;
    await persistChapterFields({ headerImage: null }, { silent: true });
    toast({ title: 'Chapter cover removed' });
  };

  const clearFormatting = () => {
    editor?.chain().focus().unsetAllMarks().clearNodes().run();
    toast({ title: 'Formatting Cleared' });
  };

  const addSceneBreak = () => {
    editor?.chain().focus().setHorizontalRule().run();
  };

  // Find & Replace Helpers
  const findMatchesCount = useMemo(() => {
    if (!editor || !findQuery) return 0;
    const text = editor.getText();
    if (!text) return 0;
    const regex = new RegExp(escapeRegExp(findQuery), caseSensitive ? 'g' : 'gi');
    const matches = text.match(regex);
    return matches ? matches.length : 0;
  }, [editor, findQuery, caseSensitive, charCount]);

  const handleSelectNextMatch = () => {
    if (!editor || !findQuery) return;
    const docText = editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n', ' ');
    const flags = caseSensitive ? 'g' : 'gi';
    const regex = new RegExp(escapeRegExp(findQuery), flags);
    const currentTo = editor.state.selection.to;

    let matchPos: { from: number; to: number } | null = null;
    let firstPos: { from: number; to: number } | null = null;

    editor.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return true;
      regex.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(node.text)) !== null) {
        const from = pos + m.index;
        const to = from + m[0].length;
        if (!firstPos) firstPos = { from, to };
        if (from >= currentTo && !matchPos) {
          matchPos = { from, to };
          return false;
        }
      }
      return true;
    });

    const target = matchPos || firstPos;
    if (target) {
      editor.chain().focus().setTextSelection(target).scrollIntoView().run();
    } else if (docText) {
      toast({ title: 'No matches found' });
    }
  };

  const handleReplaceCurrent = () => {
    if (!editor || !findQuery) return;
    const { from, to } = editor.state.selection;
    const selectedText = editor.state.doc.textBetween(from, to);
    const matchesCurrent = caseSensitive
      ? selectedText === findQuery
      : selectedText.toLowerCase() === findQuery.toLowerCase();

    if (matchesCurrent) {
      editor.chain().focus().insertContentAt({ from, to }, replaceQuery).run();
      setTimeout(() => handleSelectNextMatch(), 20);
    } else {
      handleSelectNextMatch();
    }
  };

  const handleReplaceAll = () => {
    if (!editor || !findQuery) return;
    const regex = new RegExp(escapeRegExp(findQuery), caseSensitive ? 'g' : 'gi');
    const replacements: Array<{ from: number; to: number; text: string }> = [];

    editor.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return true;
      regex.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(node.text)) !== null) {
        replacements.push({
          from: pos + m.index,
          to: pos + m.index + m[0].length,
          text: replaceQuery,
        });
      }
      return true;
    });

    if (replacements.length === 0) {
      toast({ title: 'No matches found' });
      return;
    }

    const tr = editor.state.tr;
    for (let i = replacements.length - 1; i >= 0; i--) {
      const r = replacements[i];
      tr.insertText(r.text, r.from, r.to);
    }
    editor.view.dispatch(tr);
    toast({ title: `Replaced ${replacements.length} occurrence${replacements.length === 1 ? '' : 's'}` });
  };

  const openPreview = async () => {
    if (saveState === 'unsaved') {
      await persistChapterFields({}, { silent: true, snapshot: true });
    }
    router.push(`/stories/${storyId}/read/${chapterId}?preview=true`);
  };

  const openHistory = async () => {
    if (editor) {
      saveVersionSnapshot(storyId, chapterId, title.trim() || 'Untitled Part', editor.getHTML());
    }
    router.push(`/write/history/${storyId}/${chapterId}`);
  };

  const switchToChapter = async (targetChapterId: string) => {
    if (targetChapterId === chapterId) return;
    if (saveState === 'unsaved') {
      await persistChapterFields({}, { silent: true, snapshot: true });
    }
    hydratedKeyRef.current = null;
    router.push(`/write/edit?storyId=${storyId}&chapterId=${targetChapterId}`);
  };

  const AlignmentIcon = () => {
    if (editor?.isActive({ textAlign: 'center' })) return <AlignCenter className="h-4 w-4" />;
    if (editor?.isActive({ textAlign: 'right' })) return <AlignRight className="h-4 w-4" />;
    if (editor?.isActive({ textAlign: 'justify' })) return <AlignJustify className="h-4 w-4" />;
    return <AlignLeft className="h-4 w-4" />;
  };

  const activeLineHeightValue =
    LINE_HEIGHT_OPTIONS.find((opt) => opt.id === lineSpacing)?.value || 1.85;

  const currentChapterIndex = storyDetails?.chapters?.findIndex((c) => c.id === chapterId) ?? -1;

  if (authLoading || isLoadingStory) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center gap-3 bg-background text-foreground">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm font-medium text-muted-foreground">Opening Chapter Studio...</p>
      </div>
    );
  }

  const hasChapterEditRights =
    Boolean(user) &&
    canWriteStories(user) &&
    Boolean(
      storyDetails &&
        (isAppOwner(user) ||
          storyDetails.author?.id === user?.id ||
          storyDetails.collaboratorIds?.includes(user?.id || ''))
    );

  if (!user || !canWriteStories(user)) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center gap-4 px-6 bg-background text-center">
        <h1 className="text-xl font-headline font-bold text-foreground">Writer Access Required</h1>
        <p className="text-sm text-muted-foreground max-w-sm">
          {user
            ? `Your account tier (${getAccountRoleLabel(user)}) currently has Reader permissions only. Apply for Writer Access on your profile to edit and publish chapters.`
            : 'Please sign in with an approved Writer account to edit chapters.'}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          {user ? (
            <Button onClick={() => router.push(`/profile/${user.id}?tab=works`)} className="min-h-[44px] rounded-xl px-6">
              Apply for Writer Access
            </Button>
          ) : (
            <Button onClick={() => router.push('/auth/signin')} className="min-h-[44px] rounded-xl px-6">
              Sign In
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (storyLoadError || !storyDetails || !hasChapterEditRights) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center gap-4 px-6 bg-background text-center">
        <div className="h-14 w-14 rounded-2xl bg-destructive/10 border border-destructive/20 flex items-center justify-center text-destructive">
          <AlertCircle className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-headline font-bold text-foreground">Unable to open chapter</h1>
        <p className="text-sm text-muted-foreground max-w-sm">
          {storyLoadError || 'You do not have permission to edit this chapter.'}
        </p>
        <Button onClick={() => router.push('/write')} className="min-h-[44px] rounded-xl px-6">
          Back to Writing Desk
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full min-w-0 bg-background text-foreground pb-36 relative">
      {/* Subtle ambient background depth for glassmorphism layers */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,hsl(var(--primary)/0.08),transparent_55%),radial-gradient(ellipse_at_bottom_right,hsl(var(--accent)/0.06),transparent_50%)]"
      />

      {/* Top Glass Studio Bar */}
      <header className="sticky top-0 z-40 w-full bg-background/75 dark:bg-zinc-950/75 backdrop-blur-2xl border-b border-border/50 dark:border-white/10">
        <div className="w-full max-w-5xl xl:max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 min-h-14 flex items-center justify-between gap-3">
          {/* Left: Back + Chapter Switcher */}
          <div className="flex items-center gap-2 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => router.push(`/write/edit-details?storyId=${storyId}`)}
              className="rounded-xl h-10 w-10 shrink-0 hover:bg-muted/60"
              aria-label="Back to story details"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  className="h-10 px-2.5 sm:px-3 rounded-xl gap-1.5 font-medium text-sm text-foreground hover:bg-muted/60 min-w-0 max-w-[190px] sm:max-w-[260px]"
                >
                  <span className="truncate">
                    {currentChapterIndex >= 0
                      ? `Part ${currentChapterIndex + 1}${title ? `: ${title}` : ''}`
                      : title || 'Chapter Studio'}
                  </span>
                  <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="w-64 rounded-2xl bg-card/95 backdrop-blur-2xl border border-border/50 dark:border-white/10 p-1.5 shadow-2xl"
              >
                {storyDetails.chapters?.map((ch, idx) => (
                  <DropdownMenuItem
                    key={ch.id}
                    onClick={() => switchToChapter(ch.id)}
                    className={cn(
                      'rounded-xl px-3 py-2.5 text-sm cursor-pointer flex items-center justify-between gap-2',
                      ch.id === chapterId && 'bg-primary/15 text-primary font-semibold'
                    )}
                  >
                    <span className="truncate">
                      {idx + 1}. {ch.title || 'Untitled Part'}
                    </span>
                    <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                      {ch.wordCount || 0}w
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Center: Clean unboxed tabular stats & save state */}
          <div className="hidden md:flex items-center gap-2 text-xs text-muted-foreground tabular-nums whitespace-nowrap">
            <span className="text-foreground font-medium">
              {wordCount.toLocaleString()} {wordCount === 1 ? 'word' : 'words'}
            </span>
            {wordGoal > 0 && (
              <>
                <span aria-hidden="true">/</span>
                <span>{wordGoal.toLocaleString()} goal ({goalProgress}%)</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{estimatedReadMinutes} min read</span>
            <span aria-hidden="true">·</span>
            <span>
              {saveState === 'saving'
                ? 'Saving...'
                : saveState === 'unsaved'
                  ? 'Unsaved edits'
                  : saveState === 'error'
                    ? 'Save retry needed'
                    : 'Saved'}
            </span>
          </div>

          {/* Right: Focus, Version History & Preview */}
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setFocusMode((v) => !v)}
              className={cn(
                'h-10 w-10 rounded-xl hover:bg-muted/60',
                focusMode && 'bg-primary/15 text-primary'
              )}
              title={focusMode ? 'Exit focus mode' : 'Focus mode'}
              aria-label={focusMode ? 'Exit focus mode' : 'Enter focus mode'}
            >
              {focusMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={openHistory}
              className="h-10 w-10 rounded-xl hover:bg-muted/60"
              title="Version History"
              aria-label="Version History"
            >
              <History className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl gap-1.5 bg-background/50 backdrop-blur-md border-border/60 dark:border-white/15 font-semibold text-xs h-10 px-3.5 shrink-0 whitespace-nowrap"
              onClick={openPreview}
            >
              <Eye className="h-4 w-4" />
              <span className="hidden xs:inline">Preview</span>
            </Button>
          </div>
        </div>

        {/* Slim Word Goal Progress Track */}
        {wordGoal > 0 && (
          <div className="w-full h-0.5 bg-border/30">
            <div
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${goalProgress}%` }}
            />
          </div>
        )}
      </header>

      {/* Hero Title Section with Frosted Glass Controls */}
      {!focusMode && (
        <section className="relative w-full min-h-[240px] sm:min-h-[280px] flex flex-col items-center justify-center overflow-hidden border-b border-border/30 dark:border-white/10">
          {headerImage ? (
            <>
              <Image
                src={headerImage}
                alt="Chapter Background"
                fill
                className="object-cover scale-105 opacity-50 blur-[2px]"
                unoptimized
              />
              <div className="absolute inset-0 bg-gradient-to-t from-background via-background/75 to-background/35" />
            </>
          ) : (
            <div className="absolute inset-0 bg-gradient-to-b from-primary/10 via-background/80 to-background" />
          )}

          <div className="relative z-10 w-full min-w-0 max-w-3xl px-4 sm:px-6 flex flex-col items-center text-center py-8 sm:py-10">
            <div className="flex items-center gap-2 mb-5">
              <label className="cursor-pointer group">
                <div className="h-12 px-4 rounded-2xl bg-card/70 dark:bg-zinc-900/70 backdrop-blur-xl border border-border/60 dark:border-white/15 flex items-center gap-2 group-hover:border-primary/50 transition-all shadow-lg text-xs font-medium text-foreground">
                  {isUploadingCover ? (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  ) : (
                    <Camera className="h-4 w-4 text-primary" />
                  )}
                  <span>{headerImage ? 'Change cover' : 'Add chapter cover'}</span>
                </div>
                <input
                  type="file"
                  className="hidden"
                  accept="image/*"
                  disabled={isUploadingCover}
                  onChange={handleHeaderImageUpload}
                />
              </label>

              {headerImage && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={handleRemoveHeaderImage}
                  className="h-12 w-12 rounded-2xl bg-card/70 dark:bg-zinc-900/70 backdrop-blur-xl border border-border/60 dark:border-white/15 text-muted-foreground hover:text-destructive"
                  title="Remove cover photo"
                  aria-label="Remove cover photo"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>

            <Input
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setSaveState('unsaved');
              }}
              onBlur={() => {
                if (saveState === 'unsaved') {
                  void persistChapterFields({}, { silent: true });
                }
              }}
              placeholder="Chapter Title..."
              className="rounded-none border-0 border-transparent bg-transparent text-center text-3xl sm:text-4xl md:text-5xl font-headline font-bold text-foreground dark:text-white h-auto p-0 mb-3 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 placeholder:text-muted-foreground/45 shadow-none"
            />

            {/* Compact mobile stats line */}
            <div className="flex md:hidden items-center gap-2 text-xs text-muted-foreground tabular-nums mb-4">
              <span className="text-foreground font-medium">{wordCount.toLocaleString()} words</span>
              <span aria-hidden="true">·</span>
              <span>{estimatedReadMinutes} min read</span>
              <span aria-hidden="true">·</span>
              <span>
                {saveState === 'saving'
                  ? 'Saving...'
                  : saveState === 'unsaved'
                    ? 'Unsaved'
                    : 'Saved'}
              </span>
            </div>

            {/* Content Warnings Row */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl bg-card/70 dark:bg-zinc-900/70 backdrop-blur-md border border-border/50 dark:border-white/10 text-xs font-medium text-foreground"
                >
                  <span>{tag}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    aria-label={`Remove warning ${tag}`}
                    className="p-0.5 text-muted-foreground hover:text-destructive rounded-md transition-colors"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
              <Input
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddTag())}
                placeholder="+ Content warning"
                className="h-9 w-36 text-center text-xs rounded-xl bg-card/60 dark:bg-zinc-900/60 backdrop-blur-md border border-border/40 dark:border-white/10 px-3 text-foreground placeholder:text-muted-foreground/70 focus-visible:ring-primary/30"
              />
            </div>
          </div>
        </section>
      )}

      {/* Main Glassmorphism Manuscript Sheet */}
      <main className="w-full min-w-0 max-w-4xl xl:max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 pt-6 sm:pt-8">
        <div
          className={cn(
            'chapter-studio-editor rounded-[2rem] bg-card/70 dark:bg-zinc-950/65 backdrop-blur-2xl border border-border/50 dark:border-white/10 shadow-[0_24px_60px_rgba(0,0,0,0.28)] px-5 sm:px-10 md:px-14 py-8 sm:py-12 transition-all',
            focusMode && 'mt-2'
          )}
          style={{
            fontFamily: customFont,
            fontSize: `${fontSize}px`,
            lineHeight: activeLineHeightValue,
          }}
        >
          <EditorContent editor={editor} />
        </div>

        {/* Quiet bottom manuscript summary */}
        <div className="mt-4 px-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
          <span>
            {wordCount.toLocaleString()} words · {charCount.toLocaleString()} characters
          </span>
          {(authorNote || atmosphere || featuredCast) && (
            <span>
              Reader extras attached
              {authorNote ? ' · Note' : ''}
              {atmosphere ? ' · Mood' : ''}
              {featuredCast ? ' · Cast' : ''}
            </span>
          )}
        </div>
      </main>

      {/* Upgraded Floating Glassmorphism Bottom Toolbar */}
      <div className="fixed bottom-4 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-1rem)] overflow-x-auto scrollbar-none flex items-center gap-1.5 sm:gap-2 p-1.5 sm:p-2 bg-card/80 dark:bg-zinc-900/80 backdrop-blur-2xl border border-border/60 dark:border-white/15 rounded-full shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
        {/* 1. Undo / Redo */}
        <div className="flex items-center gap-0.5 bg-muted/40 dark:bg-white/5 rounded-full p-1 border border-border/30 dark:border-white/10 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={!editor?.can().undo()}
            onClick={() => editor?.chain().focus().undo().run()}
            className="h-9 w-9 rounded-full text-foreground disabled:opacity-35"
            title="Undo"
            aria-label="Undo"
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={!editor?.can().redo()}
            onClick={() => editor?.chain().focus().redo().run()}
            className="h-9 w-9 rounded-full text-foreground disabled:opacity-35"
            title="Redo"
            aria-label="Redo"
          >
            <Redo2 className="h-4 w-4" />
          </Button>
        </div>

        {/* 2. Inline Formatting (Bold, Italic, Underline, Strike, Highlight) */}
        <div className="flex items-center gap-0.5 bg-muted/40 dark:bg-white/5 rounded-full p-1 border border-border/30 dark:border-white/10 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              'h-9 w-9 rounded-full text-foreground',
              editor?.isActive('bold') && 'text-primary bg-primary/15'
            )}
            onClick={() => editor?.chain().focus().toggleBold().run()}
            title="Bold"
            aria-label="Bold"
          >
            <Bold className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              'h-9 w-9 rounded-full text-foreground',
              editor?.isActive('italic') && 'text-primary bg-primary/15'
            )}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
            title="Italic"
            aria-label="Italic"
          >
            <Italic className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              'h-9 w-9 rounded-full text-foreground',
              editor?.isActive('underline') && 'text-primary bg-primary/15'
            )}
            onClick={() => editor?.chain().focus().toggleUnderline().run()}
            title="Underline"
            aria-label="Underline"
          >
            <UnderlineIcon className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              'h-9 w-9 rounded-full text-foreground',
              editor?.isActive('strike') && 'text-primary bg-primary/15'
            )}
            onClick={() => editor?.chain().focus().toggleStrike().run()}
            title="Strikethrough"
            aria-label="Strikethrough"
          >
            <Strikethrough className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              'h-9 w-9 rounded-full text-foreground',
              editor?.isActive('highlight') && 'text-amber-400 bg-amber-500/15'
            )}
            onClick={() => editor?.chain().focus().toggleHighlight().run()}
            title="Highlight Text"
            aria-label="Highlight Text"
          >
            <Highlighter className="h-4 w-4" />
          </Button>
        </div>

        {/* 3. Block Style & Structure Hub (Headings, Quote, Lists, Scene Break) */}
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                'h-10 w-10 rounded-full border border-border/40 dark:border-white/10 bg-background/50 text-foreground shrink-0',
                (editor?.isActive('heading') ||
                  editor?.isActive('blockquote') ||
                  editor?.isActive('bulletList') ||
                  editor?.isActive('orderedList')) &&
                  'text-primary border-primary/40 bg-primary/10'
              )}
              title="Blocks & Headings"
              aria-label="Blocks and Headings"
            >
              <Heading2 className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            sideOffset={12}
            className="w-60 p-2 rounded-2xl bg-card/90 dark:bg-zinc-900/90 backdrop-blur-2xl border border-border/50 dark:border-white/15 shadow-2xl space-y-1"
          >
            <Button
              type="button"
              variant="ghost"
              className={cn(
                'w-full justify-start gap-2.5 h-10 rounded-xl text-sm',
                editor?.isActive('paragraph') && 'bg-primary/15 text-primary'
              )}
              onClick={() => editor?.chain().focus().setParagraph().run()}
            >
              <Pilcrow className="h-4 w-4" />
              <span>Body Paragraph</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              className={cn(
                'w-full justify-start gap-2.5 h-10 rounded-xl text-sm',
                editor?.isActive('heading', { level: 2 }) && 'bg-primary/15 text-primary'
              )}
              onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
            >
              <Heading2 className="h-4 w-4" />
              <span>Section Heading</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              className={cn(
                'w-full justify-start gap-2.5 h-10 rounded-xl text-sm',
                editor?.isActive('heading', { level: 3 }) && 'bg-primary/15 text-primary'
              )}
              onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
            >
              <Heading3 className="h-4 w-4" />
              <span>Subheading</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              className={cn(
                'w-full justify-start gap-2.5 h-10 rounded-xl text-sm',
                editor?.isActive('blockquote') && 'bg-primary/15 text-primary'
              )}
              onClick={() => editor?.chain().focus().toggleBlockquote().run()}
            >
              <Quote className="h-4 w-4" />
              <span>Blockquote / Dialogue</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              className={cn(
                'w-full justify-start gap-2.5 h-10 rounded-xl text-sm',
                editor?.isActive('bulletList') && 'bg-primary/15 text-primary'
              )}
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
            >
              <List className="h-4 w-4" />
              <span>Bullet List</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              className={cn(
                'w-full justify-start gap-2.5 h-10 rounded-xl text-sm',
                editor?.isActive('orderedList') && 'bg-primary/15 text-primary'
              )}
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            >
              <ListOrdered className="h-4 w-4" />
              <span>Numbered List</span>
            </Button>
            <Separator className="my-1 opacity-30" />
            <Button
              type="button"
              variant="ghost"
              className="w-full justify-start gap-2.5 h-10 rounded-xl text-sm"
              onClick={addSceneBreak}
            >
              <SeparatorHorizontal className="h-4 w-4" />
              <span>Insert Scene Break</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="w-full justify-start gap-2.5 h-10 rounded-xl text-sm text-muted-foreground"
              onClick={clearFormatting}
            >
              <Eraser className="h-4 w-4" />
              <span>Clear Formatting</span>
            </Button>
          </PopoverContent>
        </Popover>

        {/* 4. Alignment Hub */}
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-10 w-10 rounded-full text-foreground hover:bg-primary/10 border border-border/40 dark:border-white/10 bg-background/50 shrink-0"
              title="Text Alignment"
              aria-label="Text Alignment"
            >
              <AlignmentIcon />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            sideOffset={12}
            className="w-auto p-1.5 flex gap-1 rounded-full bg-card/90 dark:bg-zinc-900/90 backdrop-blur-2xl border border-border/50 dark:border-white/15 shadow-2xl"
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                'h-9 w-9 rounded-full',
                editor?.isActive({ textAlign: 'left' }) && 'bg-primary/15 text-primary'
              )}
              onClick={() => editor?.chain().focus().setTextAlign('left').run()}
              aria-label="Align left"
            >
              <AlignLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                'h-9 w-9 rounded-full',
                editor?.isActive({ textAlign: 'center' }) && 'bg-primary/15 text-primary'
              )}
              onClick={() => editor?.chain().focus().setTextAlign('center').run()}
              aria-label="Align center"
            >
              <AlignCenter className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                'h-9 w-9 rounded-full',
                editor?.isActive({ textAlign: 'right' }) && 'bg-primary/15 text-primary'
              )}
              onClick={() => editor?.chain().focus().setTextAlign('right').run()}
              aria-label="Align right"
            >
              <AlignRight className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                'h-9 w-9 rounded-full',
                editor?.isActive({ textAlign: 'justify' }) && 'bg-primary/15 text-primary'
              )}
              onClick={() => editor?.chain().focus().setTextAlign('justify').run()}
              aria-label="Justify"
            >
              <AlignJustify className="h-4 w-4" />
            </Button>
          </PopoverContent>
        </Popover>

        {/* 5. Find & Replace Popover */}
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                'h-10 w-10 rounded-full text-foreground hover:bg-primary/10 border border-border/40 dark:border-white/10 bg-background/50 shrink-0',
                findQuery && 'text-primary border-primary/40 bg-primary/10'
              )}
              title="Find & Replace"
              aria-label="Find and Replace"
            >
              <Search className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            sideOffset={12}
            className="w-80 p-4 rounded-3xl bg-card/90 dark:bg-zinc-900/90 backdrop-blur-2xl border border-border/50 dark:border-white/15 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-foreground">Find &amp; Replace</Label>
              {findQuery && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {findMatchesCount} {findMatchesCount === 1 ? 'match' : 'matches'}
                </span>
              )}
            </div>
            <Input
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSelectNextMatch()}
              placeholder="Find word or phrase..."
              className="h-10 rounded-xl bg-muted/40 dark:bg-white/5 border border-border/40 dark:border-white/10 text-sm text-foreground"
            />
            <Input
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              placeholder="Replace with..."
              className="h-10 rounded-xl bg-muted/40 dark:bg-white/5 border border-border/40 dark:border-white/10 text-sm text-foreground"
            />
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCaseSensitive((v) => !v)}
                className={cn(
                  'px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors',
                  caseSensitive
                    ? 'bg-primary/15 text-primary border-primary/40'
                    : 'bg-muted/30 text-muted-foreground border-border/30'
                )}
              >
                Match case
              </button>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleSelectNextMatch}
                  disabled={!findQuery}
                  className="h-9 rounded-xl text-xs"
                >
                  Next
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleReplaceCurrent}
                  disabled={!findQuery}
                  className="h-9 rounded-xl text-xs"
                >
                  Replace
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleReplaceAll}
                  disabled={!findQuery || findMatchesCount === 0}
                  className="h-9 rounded-xl text-xs"
                >
                  All
                </Button>
              </div>
            </div>
          </PopoverContent>
        </Popover>

        {/* 6. Typography, Spacing & Word Goal Hub */}
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-10 w-10 rounded-full text-foreground hover:bg-primary/10 border border-border/40 dark:border-white/10 bg-background/50 shrink-0"
              title="Typography & Writing Goal"
              aria-label="Typography and Writing Goal"
            >
              <Type className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            sideOffset={12}
            className="w-72 p-4 rounded-3xl bg-card/90 dark:bg-zinc-900/90 backdrop-blur-2xl border border-border/50 dark:border-white/15 shadow-2xl space-y-4"
          >
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-muted-foreground">Typeface</Label>
              <ScrollArea className="h-40 rounded-2xl border border-border/30 dark:border-white/10 p-1.5 bg-background/30">
                <div className="space-y-1">
                  {SUGGESTED_FONTS.map((f) => (
                    <Button
                      key={f.name}
                      type="button"
                      variant="ghost"
                      className={cn(
                        'w-full justify-start h-9 text-xs rounded-xl',
                        customFont === f.value && 'bg-primary/15 text-primary font-semibold'
                      )}
                      style={{ fontFamily: f.value }}
                      onClick={() => {
                        setCustomFont(f.value);
                        setSaveState('unsaved');
                      }}
                    >
                      {f.name}
                    </Button>
                  ))}
                </div>
              </ScrollArea>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-muted-foreground">Text Size</Label>
                <div className="flex items-center gap-1 bg-muted/40 dark:bg-white/5 rounded-xl p-1 border border-border/30 dark:border-white/10">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 flex-1 rounded-lg text-xs"
                    onClick={() => {
                      setFontSize((s) => String(Math.max(14, Number(s) - 1)));
                      setSaveState('unsaved');
                    }}
                  >
                    A-
                  </Button>
                  <span className="text-xs font-semibold tabular-nums px-1.5">{fontSize}px</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 flex-1 rounded-lg text-xs"
                    onClick={() => {
                      setFontSize((s) => String(Math.min(26, Number(s) + 1)));
                      setSaveState('unsaved');
                    }}
                  >
                    A+
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-muted-foreground">Line Spacing</Label>
                <div className="flex items-center gap-1 bg-muted/40 dark:bg-white/5 rounded-xl p-1 border border-border/30 dark:border-white/10">
                  {LINE_HEIGHT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLineSpacing(opt.id)}
                      className={cn(
                        'flex-1 h-8 rounded-lg text-[11px] font-medium transition-colors',
                        lineSpacing === opt.id
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                  <Target className="h-3.5 w-3.5 text-primary" />
                  <span>Chapter Word Goal</span>
                </Label>
                <span className="text-xs font-medium text-foreground tabular-nums">
                  {wordGoal > 0 ? `${wordGoal.toLocaleString()}w` : 'Off'}
                </span>
              </div>
              <div className="flex items-center gap-1 bg-muted/40 dark:bg-white/5 rounded-xl p-1 border border-border/30 dark:border-white/10">
                {WORD_GOAL_PRESETS.map((goal) => (
                  <button
                    key={goal}
                    type="button"
                    onClick={() => {
                      setWordGoal(goal);
                      setSaveState('unsaved');
                    }}
                    className={cn(
                      'flex-1 h-8 rounded-lg text-[11px] font-medium tabular-nums transition-colors',
                      wordGoal === goal
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {goal === 0 ? 'Off' : `${goal >= 1000 ? `${goal / 1000}k` : goal}`}
                  </button>
                ))}
              </div>
            </div>
          </PopoverContent>
        </Popover>

        {/* 7. Reader Experience Hub (Persisted Author's Notes, Atmosphere, Cast) */}
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                'h-10 w-10 rounded-full text-foreground hover:bg-primary/10 border border-border/40 dark:border-white/10 bg-background/50 shrink-0',
                (authorNote || atmosphere || featuredCast) && 'text-primary border-primary/40 bg-primary/10'
              )}
              title="Reader Extras (Notes, Mood & Cast)"
              aria-label="Reader Extras"
            >
              <Sparkles className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            sideOffset={12}
            className="w-80 p-5 rounded-3xl bg-card/90 dark:bg-zinc-900/90 backdrop-blur-2xl border border-border/50 dark:border-white/15 shadow-2xl space-y-4"
          >
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-primary">
                <MessageSquare className="h-4 w-4" />
                <Label className="text-xs font-semibold">Author&apos;s Note</Label>
              </div>
              <Textarea
                value={authorNote}
                onChange={(e) => {
                  setAuthorNote(e.target.value);
                  setSaveState('unsaved');
                }}
                placeholder="Share a note with your readers..."
                className="rounded-2xl bg-muted/40 dark:bg-white/5 border border-border/40 dark:border-white/10 text-xs text-foreground min-h-[84px]"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2 text-primary">
                <Music className="h-4 w-4" />
                <Label className="text-xs font-semibold">Atmosphere / Soundtrack</Label>
              </div>
              <Input
                value={atmosphere}
                onChange={(e) => {
                  setAtmosphere(e.target.value);
                  setSaveState('unsaved');
                }}
                placeholder="Rainy midnight loft, soft piano..."
                className="rounded-xl bg-muted/40 dark:bg-white/5 border border-border/40 dark:border-white/10 h-10 text-xs text-foreground"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2 text-primary">
                <Users className="h-4 w-4" />
                <Label className="text-xs font-semibold">Featured Cast</Label>
              </div>
              <Input
                value={featuredCast}
                onChange={(e) => {
                  setFeaturedCast(e.target.value);
                  setSaveState('unsaved');
                }}
                placeholder="Characters appearing in this chapter..."
                className="rounded-xl bg-muted/40 dark:bg-white/5 border border-border/40 dark:border-white/10 h-10 text-xs text-foreground"
              />
            </div>
          </PopoverContent>
        </Popover>

        <Separator orientation="vertical" className="h-6 mx-0.5 opacity-25 shrink-0" />

        {/* 8. Save Draft & Publish Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-10 w-10 rounded-full text-foreground hover:bg-muted/60"
            onClick={handleManualSave}
            disabled={isSaving}
            title="Save Draft"
            aria-label="Save Draft"
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          </Button>
          <Button
            type="button"
            className="rounded-full px-5 h-10 font-semibold text-xs whitespace-nowrap shadow-lg shadow-primary/25"
            onClick={handlePublish}
            disabled={isPublishing}
          >
            {isPublishing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
            ) : null}
            <span>Publish</span>
          </Button>
        </div>
      </div>

      {/* Success Celebration Overlay */}
      {showSuccess && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/85 backdrop-blur-xl animate-in fade-in duration-300">
          <div className="max-w-lg w-full mx-4 p-8 sm:p-10 bg-card/85 dark:bg-zinc-950/85 backdrop-blur-2xl rounded-[2.5rem] shadow-[0_24px_60px_rgba(0,0,0,0.45)] border border-border/50 dark:border-white/15 text-center flex flex-col items-center">
            <CheckCircle2 className="h-16 w-16 text-primary mb-5" />
            <h2 className="text-2xl sm:text-3xl font-headline font-bold text-foreground mb-1.5 leading-tight">
              {storyDetails?.title}
            </h2>
            <p className="text-sm font-medium text-muted-foreground mb-8">
              {title || 'Chapter'} is now published ({wordCount.toLocaleString()} words).
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                type="button"
                variant="outline"
                className="rounded-xl px-6 h-11 font-semibold text-sm"
                onClick={() => {
                  setShowSuccess(false);
                  openPreview();
                }}
              >
                Read Chapter
              </Button>
              <Button
                type="button"
                className="rounded-xl px-8 h-11 font-semibold text-sm shadow-lg shadow-primary/25"
                onClick={() => {
                  setShowSuccess(false);
                  router.push(`/write/edit-details?storyId=${storyId}`);
                }}
              >
                Back to Story
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
