'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  PanelLeft,
  User,
  FileText,
  Network,
  Undo2,
  Redo2,
  Save,
  Plus,
  ExternalLink,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ImagePlus,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { db } from '@/lib/firebase';
import { doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore';
import { cn } from '@/lib/utils';
import {
  createEmptyCharacter,
  createEmptyNote,
  createEmptyPhotoNoteCard,
  createEmptyStructureNode,
  normalizeStoryCompendium,
  sanitizeForFirestore,
} from '@/lib/compendium';
import type { Story, StoryCompendiumData } from '@/types';
import CharacterInfoWorkspace from '@/components/compendium/CharacterInfoWorkspace';
import NotesWorkspace from '@/components/compendium/NotesWorkspace';
import StoryStructureWorkspace from '@/components/compendium/StoryStructureWorkspace';

type CompendiumTab = 'characters' | 'notes' | 'structure';

export default function CompendiumStudioClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const storyId = searchParams.get('storyId') || '';
  const initialTabParam = searchParams.get('tab');

  const { user, authLoading } = useAuth();
  const { toast } = useToast();

  const [story, setStory] = useState<Story | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<CompendiumTab>(
    initialTabParam === 'notes' || initialTabParam === 'structure'
      ? initialTabParam
      : 'characters'
  );
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  const [compendium, setCompendium] = useState<StoryCompendiumData>(() =>
    normalizeStoryCompendium(null)
  );
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);
  const [selectedFolderId, setSelectedFolderId] = useState<string>('folder_general');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);

  const [saveState, setSaveState] = useState<'idle' | 'unsaved' | 'saving' | 'saved' | 'error'>('idle');
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const latestCompendiumRef = useRef<StoryCompendiumData>(compendium);
  const hasUnsavedChangesRef = useRef(false);
  const isInitializedRef = useRef(false);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const undoStackRef = useRef<StoryCompendiumData[]>([]);
  const redoStackRef = useRef<StoryCompendiumData[]>([]);

  useEffect(() => {
    if (!storyId) {
      setIsLoading(false);
      return;
    }

    const storyRef = doc(db, 'stories', storyId);
    const unsub = onSnapshot(
      storyRef,
      (snap) => {
        if (!snap.exists()) {
          setStory(null);
          setIsLoading(false);
          return;
        }
        const data = { id: snap.id, ...snap.data() } as Story;
        setStory(data);

        if (!isInitializedRef.current || !hasUnsavedChangesRef.current) {
          const normalized = normalizeStoryCompendium(data.compendium, data.notes);
          latestCompendiumRef.current = normalized;
          setCompendium(normalized);

          if (!isInitializedRef.current) {
            isInitializedRef.current = true;
            if (normalized.characters[0]) {
              setSelectedCharacterId(normalized.characters[0].id);
            }
            const firstNote = normalized.notes.find((n) => !n.isArchived);
            if (firstNote) {
              setSelectedFolderId(firstNote.folderId);
              setSelectedNoteId(firstNote.id);
            }
          }
        }
        setIsLoading(false);
      },
      (err) => {
        console.error('Failed loading Compendium story:', err);
        setIsLoading(false);
      }
    );

    return () => unsub();
  }, [storyId]);

  const persistCompendium = useCallback(
    async (dataToSave: StoryCompendiumData) => {
      if (!storyId) return;
      setSaveState('saving');
      try {
        const payload = sanitizeForFirestore({
          ...dataToSave,
          updatedAt: new Date().toISOString(),
        });
        await updateDoc(doc(db, 'stories', storyId), {
          compendium: payload,
          lastUpdated: serverTimestamp(),
        });
        hasUnsavedChangesRef.current = false;
        setSaveState('saved');
      } catch (err: any) {
        console.error('Compendium save error:', err);
        setSaveState('error');
        toast({
          title: 'Save Error',
          description: err?.message || 'Could not sync Compendium changes.',
          variant: 'destructive',
        });
      }
    },
    [storyId, toast]
  );

  const scheduleAutosave = useCallback(
    (nextData: StoryCompendiumData) => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
      }
      autosaveTimerRef.current = setTimeout(() => {
        persistCompendium(nextData);
      }, 1200);
    },
    [persistCompendium]
  );

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChangesRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
      }
    };
  }, []);

  const applyCompendiumChange = useCallback(
    (nextData: StoryCompendiumData) => {
      const previous = latestCompendiumRef.current;
      undoStackRef.current = [...undoStackRef.current.slice(-29), previous];
      redoStackRef.current = [];
      setCanUndo(true);
      setCanRedo(false);

      const stamped = {
        ...nextData,
        updatedAt: new Date().toISOString(),
      };
      latestCompendiumRef.current = stamped;
      hasUnsavedChangesRef.current = true;
      setCompendium(stamped);
      setSaveState('unsaved');
      scheduleAutosave(stamped);
    },
    [scheduleAutosave]
  );

  const handleUndo = () => {
    if (undoStackRef.current.length === 0) return;
    const prev = undoStackRef.current[undoStackRef.current.length - 1];
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    redoStackRef.current = [...redoStackRef.current, latestCompendiumRef.current];
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(true);

    latestCompendiumRef.current = prev;
    hasUnsavedChangesRef.current = true;
    setCompendium(prev);
    setSaveState('unsaved');
    scheduleAutosave(prev);
  };

  const handleRedo = () => {
    if (redoStackRef.current.length === 0) return;
    const next = redoStackRef.current[redoStackRef.current.length - 1];
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    undoStackRef.current = [...undoStackRef.current, latestCompendiumRef.current];
    setCanUndo(true);
    setCanRedo(redoStackRef.current.length > 0);

    latestCompendiumRef.current = next;
    hasUnsavedChangesRef.current = true;
    setCompendium(next);
    setSaveState('unsaved');
    scheduleAutosave(next);
  };

  const handleBackToStoryDetails = async () => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (hasUnsavedChangesRef.current) {
      await persistCompendium(latestCompendiumRef.current);
    }
    router.push(storyId ? `/write/edit-details?storyId=${encodeURIComponent(storyId)}` : '/write');
  };

  const handleQuickCreateCharacter = () => {
    const char = createEmptyCharacter(latestCompendiumRef.current.characters.length);
    char.name = `Character ${latestCompendiumRef.current.characters.length + 1}`;
    applyCompendiumChange({
      ...latestCompendiumRef.current,
      characters: [...latestCompendiumRef.current.characters, char],
    });
    setActiveTab('characters');
    setSelectedCharacterId(char.id);
  };

  const handleQuickCreateNote = () => {
    const destFolder = selectedFolderId === 'folder_archive' ? 'folder_general' : selectedFolderId;
    const note = createEmptyNote(destFolder, latestCompendiumRef.current.notes.length, 'Untitled Note', '<p></p>');
    applyCompendiumChange({
      ...latestCompendiumRef.current,
      notes: [note, ...latestCompendiumRef.current.notes],
    });
    setActiveTab('notes');
    setSelectedFolderId(destFolder);
    setSelectedNoteId(note.id);
  };

  const handleQuickCreateStructureNode = () => {
    const nodes = latestCompendiumRef.current.structure.nodes;
    const node = createEmptyStructureNode({
      name: `Character ${nodes.length + 1}`,
      x: 110 + (nodes.length % 4) * 230,
      y: 100 + Math.floor(nodes.length / 4) * 180,
    });
    applyCompendiumChange({
      ...latestCompendiumRef.current,
      structure: {
        ...latestCompendiumRef.current.structure,
        nodes: [...nodes, node],
      },
    });
    setActiveTab('structure');
  };

  const handleQuickCreatePhotoCard = () => {
    const cards = latestCompendiumRef.current.structure.photoNotes;
    const card = createEmptyPhotoNoteCard({
      title: 'Visual Note',
      x: 160 + (cards.length % 3) * 230,
      y: 340,
    });
    applyCompendiumChange({
      ...latestCompendiumRef.current,
      structure: {
        ...latestCompendiumRef.current.structure,
        photoNotes: [...cards, card],
      },
    });
    setActiveTab('structure');
  };

  if (authLoading || isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  if (!storyId || !story) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-6 text-center space-y-4">
        <Users className="h-12 w-12 text-muted-foreground/50" />
        <h1 className="text-2xl font-headline font-bold">Story Not Found</h1>
        <p className="text-sm text-muted-foreground max-w-sm">
          Open Story Compendium from your story&apos;s Edit Details workspace to manage its characters, notes, and structure.
        </p>
        <Button asChild className="rounded-2xl font-bold">
          <Link href="/write">Back to Writer Studio</Link>
        </Button>
      </div>
    );
  }

  const canEdit =
    Boolean(user) &&
    (story.author?.id === user?.id || Boolean(story.collaboratorIds?.includes(user?.id || '')));

  if (!canEdit) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-6 text-center space-y-4">
        <AlertCircle className="h-12 w-12 text-destructive/70" />
        <h1 className="text-2xl font-headline font-bold">Author Access Required</h1>
        <p className="text-sm text-muted-foreground max-w-sm">
          Only the author or collaborators of this story can edit its Compendium.
        </p>
        <div className="flex gap-3">
          <Button asChild variant="outline" className="rounded-2xl">
            <Link href={`/stories/${story.id}/characters`}>View Character Profiles</Link>
          </Button>
          <Button asChild className="rounded-2xl">
            <Link href="/write">Writer Studio</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="sticky top-0 z-40 border-b border-border/70 bg-card/90 backdrop-blur-xl">
        <div className="container mx-auto max-w-7xl px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleBackToStoryDetails}
              className="h-9 w-9 rounded-xl shrink-0"
              title="Back to Story Details"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="h-9 w-9 rounded-xl shrink-0"
              title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            >
              <PanelLeft className="h-4 w-4" />
            </Button>

            <div className="min-w-0 hidden sm:block">
              <h1 className="text-sm font-headline font-bold truncate max-w-[150px] lg:max-w-[240px]">
                {story.title}
              </h1>
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {saveState === 'saving' && (
                  <>
                    <Loader2 className="h-2.5 w-2.5 animate-spin text-primary" />
                    <span className="text-primary">Saving...</span>
                  </>
                )}
                {saveState === 'saved' && (
                  <>
                    <CheckCircle2 className="h-2.5 w-2.5 text-emerald-500" />
                    <span className="text-emerald-600 dark:text-emerald-400">Saved</span>
                  </>
                )}
                {saveState === 'unsaved' && (
                  <span className="text-amber-500">Unsaved Changes</span>
                )}
                {saveState === 'error' && (
                  <span className="text-destructive">Save Error</span>
                )}
                {saveState === 'idle' && <span>Compendium Ready</span>}
              </div>
            </div>
          </div>

          <nav
            aria-label="Compendium workspaces"
            className="flex items-center rounded-2xl border border-border/70 bg-muted/40 p-1 gap-1"
          >
            <button
              type="button"
              onClick={() => setActiveTab('characters')}
              className={cn(
                'flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3.5 py-1.5 text-xs font-bold transition-all',
                activeTab === 'characters'
                  ? 'bg-background text-primary shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <User className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Character Info</span>
              <span className="md:hidden">Chars</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('notes')}
              className={cn(
                'flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3.5 py-1.5 text-xs font-bold transition-all',
                activeTab === 'notes'
                  ? 'bg-background text-primary shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Notes</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('structure')}
              className={cn(
                'flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3.5 py-1.5 text-xs font-bold transition-all',
                activeTab === 'structure'
                  ? 'bg-background text-primary shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Network className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Story Structure</span>
              <span className="md:hidden">Tree</span>
            </button>
          </nav>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden lg:flex items-center gap-1 mr-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleUndo}
                disabled={!canUndo}
                className="h-8 w-8 rounded-xl"
                title="Undo"
              >
                <Undo2 className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={handleRedo}
                disabled={!canRedo}
                className="h-8 w-8 rounded-xl"
                title="Redo"
              >
                <Redo2 className="h-4 w-4" />
              </Button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => persistCompendium(latestCompendiumRef.current)}
              disabled={saveState === 'saving'}
              className="h-9 rounded-xl px-2.5 sm:px-3 text-xs font-bold gap-1.5"
            >
              {saveState === 'saving' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">Save</span>
            </Button>

            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-9 rounded-xl px-2.5 sm:px-3 text-xs font-bold gap-1.5 hidden md:inline-flex"
            >
              <Link href={`/stories/${story.id}/characters`}>
                <span>Profiles</span>
                <ExternalLink className="h-3 w-3" />
              </Link>
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" className="h-9 w-9 rounded-xl shadow-sm" title="Quick Create">
                  <Plus className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52 rounded-2xl">
                <DropdownMenuItem onClick={handleQuickCreateCharacter}>
                  <User className="h-4 w-4 mr-2 text-primary" /> New Character Profile
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleQuickCreateNote}>
                  <FileText className="h-4 w-4 mr-2 text-primary" /> New Story Note
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleQuickCreateStructureNode}>
                  <Network className="h-4 w-4 mr-2 text-primary" /> New Structure Node
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleQuickCreatePhotoCard}>
                  <ImagePlus className="h-4 w-4 mr-2 text-primary" /> New Photo Note Card
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <main className="container mx-auto max-w-7xl 2xl:max-w-[1440px] px-3 sm:px-6 lg:px-8 py-5 flex-1">
        {activeTab === 'characters' && (
          <div className="animate-in fade-in duration-200">
            <CharacterInfoWorkspace
              characters={compendium.characters}
              selectedCharacterId={selectedCharacterId}
              onSelectCharacter={setSelectedCharacterId}
              onChangeCharacters={(characters) =>
                applyCompendiumChange({ ...compendium, characters })
              }
              isSidebarOpen={isSidebarOpen}
            />
          </div>
        )}

        {activeTab === 'notes' && (
          <div className="animate-in fade-in duration-200">
            <NotesWorkspace
              folders={compendium.folders}
              notes={compendium.notes}
              selectedFolderId={selectedFolderId}
              selectedNoteId={selectedNoteId}
              onSelectFolder={setSelectedFolderId}
              onSelectNote={setSelectedNoteId}
              onChangeFoldersAndNotes={(folders, nextNotes) =>
                applyCompendiumChange({ ...compendium, folders, notes: nextNotes })
              }
              isSidebarOpen={isSidebarOpen}
            />
          </div>
        )}

        {activeTab === 'structure' && (
          <div className="animate-in fade-in duration-200">
            <StoryStructureWorkspace
              structure={compendium.structure}
              characters={compendium.characters}
              onChangeStructure={(structure) =>
                applyCompendiumChange({ ...compendium, structure })
              }
              isSidebarOpen={isSidebarOpen}
              onToggleSidebar={setIsSidebarOpen}
            />
          </div>
        )}
      </main>
    </div>
  );
}
