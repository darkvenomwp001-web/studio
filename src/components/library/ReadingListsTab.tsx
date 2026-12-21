'use client';

import { useState, useMemo } from 'react';
import type { CustomReadingList, ReadingListItem } from '@/types';
import type { OfflineStory, ReadingProgress } from '@/lib/offline-db';
import LibraryStoryTile from './LibraryStoryTile';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import {
  Plus,
  MoreVertical,
  Globe,
  Lock,
  Heart,
  BookOpen,
  ArrowLeft,
  Pencil,
  Trash2,
  Share2,
  FolderPlus,
  Check,
  Search,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
} from '@/components/ui/alert-dialog';

interface ReadingListsTabProps {
  lists: CustomReadingList[];
  stories: (ReadingListItem | OfflineStory)[];
  starredStoryIds: Set<string>;
  offlineStoryIds: Set<string>;
  archivedStoryIds: Set<string>;
  shelfNoteStoryIds: Set<string>;
  progressMap: Record<string, ReadingProgress>;
  isOffline: boolean;
  username?: string;
  onCreateList: (name: string, description: string, isPublic: boolean) => Promise<void>;
  onUpdateList: (
    listId: string,
    patch: Partial<Pick<CustomReadingList, 'name' | 'description' | 'isPublic' | 'storyIds'>>
  ) => Promise<void>;
  onDeleteList: (listId: string) => Promise<void>;
  onOfflineStatusChange: () => void;
  onToggleStar: (storyId: string) => void;
  onToggleArchive: (storyId: string) => void;
  onOpenAddToList: (story: ReadingListItem | OfflineStory) => void;
  onOpenShelfNote: (story: ReadingListItem | OfflineStory) => void;
  onViewStarredInCurrentReads: () => void;
}

function ListCollage({ stories }: { stories: (ReadingListItem | OfflineStory)[] }) {
  const s0 = stories[0];
  const s1 = stories[1];
  const s2 = stories[2];

  const renderSlot = (story: ReadingListItem | OfflineStory | undefined, large?: boolean) => {
    if (story?.coverImageUrl) {
      return (
        <img
          src={story.coverImageUrl}
          alt={story.title}
          referrerPolicy="no-referrer"
          loading="lazy"
          className="w-full h-full object-cover"
        />
      );
    }
    return (
      <div className="w-full h-full flex items-center justify-center bg-muted text-muted-foreground/50">
        <BookOpen className={large ? 'h-6 w-6' : 'h-4 w-4'} />
      </div>
    );
  };

  return (
    <div className="flex gap-1 w-[112px] h-[112px] shrink-0">
      <div className="w-[70px] h-full rounded-lg overflow-hidden bg-muted ring-1 ring-border/30">
        {renderSlot(s0, true)}
      </div>
      <div className="flex-1 flex flex-col gap-1 h-full">
        <div className="flex-1 rounded-md overflow-hidden bg-muted ring-1 ring-border/30">
          {renderSlot(s1)}
        </div>
        <div className="flex-1 rounded-md overflow-hidden bg-muted ring-1 ring-border/30">
          {renderSlot(s2)}
        </div>
      </div>
    </div>
  );
}

export default function ReadingListsTab({
  lists,
  stories,
  starredStoryIds,
  offlineStoryIds,
  archivedStoryIds,
  shelfNoteStoryIds,
  progressMap,
  isOffline,
  username,
  onCreateList,
  onUpdateList,
  onDeleteList,
  onOfflineStatusChange,
  onToggleStar,
  onToggleArchive,
  onOpenAddToList,
  onOpenShelfNote,
  onViewStarredInCurrentReads,
}: ReadingListsTabProps) {
  const { toast } = useToast();
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<CustomReadingList | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CustomReadingList | null>(null);
  const [manageStoriesTarget, setManageStoriesTarget] = useState<CustomReadingList | null>(null);

  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formIsPublic, setFormIsPublic] = useState(true);
  const [storySearch, setStorySearch] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const storyMap = useMemo(() => {
    const m = new Map<string, ReadingListItem | OfflineStory>();
    stories.forEach((s) => m.set(s.id, s));
    return m;
  }, [stories]);

  const selectedList = useMemo(
    () => (selectedListId ? lists.find((l) => l.id === selectedListId) || null : null),
    [lists, selectedListId]
  );

  const handleOpenCreate = () => {
    setFormName('');
    setFormDescription('');
    setFormIsPublic(true);
    setIsCreateOpen(true);
  };

  const handleOpenRename = (list: CustomReadingList) => {
    setFormName(list.name);
    setFormDescription(list.description || '');
    setFormIsPublic(list.isPublic);
    setRenameTarget(list);
  };

  const handleSaveCreate = async () => {
    const trimmed = formName.trim();
    if (!trimmed) return;
    setIsSaving(true);
    try {
      await onCreateList(trimmed, formDescription.trim(), formIsPublic);
      setIsCreateOpen(false);
      toast({ title: 'Reading list created', description: `"${trimmed}" is ready for your stories.` });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveRename = async () => {
    if (!renameTarget) return;
    const trimmed = formName.trim();
    if (!trimmed) return;
    setIsSaving(true);
    try {
      await onUpdateList(renameTarget.id, {
        name: trimmed,
        description: formDescription.trim(),
        isPublic: formIsPublic,
      });
      setRenameTarget(null);
      toast({ title: 'Reading list updated' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const name = deleteTarget.name;
    if (selectedListId === deleteTarget.id) setSelectedListId(null);
    await onDeleteList(deleteTarget.id);
    setDeleteTarget(null);
    toast({ title: 'Reading list deleted', description: `"${name}" was removed.` });
  };

  const handleShareList = async (list: CustomReadingList) => {
    const titles = list.storyIds
      .map((id) => storyMap.get(id)?.title)
      .filter(Boolean)
      .slice(0, 8);
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const shareUrl = `${baseUrl}/library?tab=lists&list=${encodeURIComponent(list.id)}`;
    const text = [
      `${list.name}${username ? ` by @${username}` : ''}`,
      list.description ? list.description : '',
      titles.length > 0 ? titles.map((t, i) => `${i + 1}. ${t}`).join('\n') : '',
      shareUrl,
    ]
      .filter(Boolean)
      .join('\n\n');

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: list.name, text, url: shareUrl });
        return;
      } catch {
        // Fallback to clipboard copy
      }
    }

    try {
      await navigator.clipboard.writeText(text);
      toast({
        title: 'List link copied',
        description: `Ready to share "${list.name}".`,
      });
    } catch {
      toast({
        title: 'Share ready',
        description: 'Copy the URL from your address bar to share this list.',
      });
    }
  };

  const handleToggleStoryInList = async (list: CustomReadingList, storyId: string) => {
    const exists = list.storyIds.includes(storyId);
    const nextIds = exists
      ? list.storyIds.filter((id) => id !== storyId)
      : [...list.storyIds, storyId];
    await onUpdateList(list.id, { storyIds: nextIds });
  };

  const manageableStories = useMemo(() => {
    const q = storySearch.trim().toLowerCase();
    if (!q) return stories;
    return stories.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.author?.username?.toLowerCase().includes(q)
    );
  }, [stories, storySearch]);

  if (selectedList) {
    const listStories = selectedList.storyIds
      .map((id) => storyMap.get(id))
      .filter(Boolean) as (ReadingListItem | OfflineStory)[];

    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-4 border-b border-border/50 pb-5">
          <button
            type="button"
            onClick={() => setSelectedListId(null)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground w-fit transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Reading Lists</span>
          </button>

          <div className="flex flex-col sm:flex-row gap-4 sm:items-center justify-between">
            <div className="flex items-start gap-4 min-w-0">
              <ListCollage stories={listStories} />
              <div className="min-w-0 space-y-1.5 pt-1">
                <h2 className="text-xl sm:text-2xl font-headline font-bold tracking-tight text-foreground break-words">
                  {selectedList.name}
                </h2>
                {selectedList.description && (
                  <p className="text-sm text-muted-foreground max-w-lg leading-relaxed">
                    {selectedList.description}
                  </p>
                )}
                <div className="flex items-center gap-2 text-sm text-muted-foreground tabular-nums">
                  <span>
                    {listStories.length} {listStories.length === 1 ? 'story' : 'stories'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    {selectedList.isPublic ? (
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
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setStorySearch('');
                  setManageStoriesTarget(selectedList);
                }}
                className="rounded-xl h-10 px-3.5 gap-1.5"
              >
                <FolderPlus className="h-4 w-4" />
                <span>Add Stories</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleOpenRename(selectedList)}
                className="rounded-xl h-10 px-3.5 gap-1.5"
              >
                <Pencil className="h-4 w-4" />
                <span>Rename</span>
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={() => handleShareList(selectedList)}
                aria-label="Share reading list"
                className="rounded-xl h-10 w-10"
              >
                <Share2 className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={() => setDeleteTarget(selectedList)}
                aria-label="Delete reading list"
                className="rounded-xl h-10 w-10 text-muted-foreground hover:text-destructive hover:border-destructive/40"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        {listStories.length > 0 ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-x-3 gap-y-6 sm:gap-x-4 sm:gap-y-7">
            {listStories.map((story) => (
              <LibraryStoryTile
                key={story.id}
                story={story}
                viewMode="grid"
                isOffline={isOffline}
                isSavedOffline={offlineStoryIds.has(story.id)}
                isStarred={starredStoryIds.has(story.id)}
                isArchived={archivedStoryIds.has(story.id)}
                hasShelfNote={shelfNoteStoryIds.has(story.id)}
                progress={progressMap[story.id] || null}
                onOfflineStatusChange={onOfflineStatusChange}
                onToggleStar={onToggleStar}
                onToggleArchive={onToggleArchive}
                onOpenAddToList={onOpenAddToList}
                onOpenShelfNote={onOpenShelfNote}
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-14 px-6 bg-card/40 rounded-2xl border border-dashed border-border/60">
            <BookOpen className="h-8 w-8 text-muted-foreground/70 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-foreground mb-1">This list is empty</h3>
            <p className="text-sm text-muted-foreground mb-5">
              Add stories from your library to organize this reading list.
            </p>
            <Button
              onClick={() => {
                setStorySearch('');
                setManageStoriesTarget(selectedList);
              }}
              className="rounded-xl h-10 px-5 gap-1.5"
            >
              <Plus className="h-4 w-4" />
              <span>Add Stories</span>
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between py-2">
        <span className="text-sm text-muted-foreground tabular-nums">
          {lists.length} {lists.length === 1 ? 'list' : 'lists'}
        </span>
        <Button
          onClick={handleOpenCreate}
          size="sm"
          className="rounded-full h-9 px-4 gap-1.5 font-medium"
        >
          <Plus className="h-4 w-4" />
          <span>New List</span>
        </Button>
      </div>

      <div className="divide-y divide-border/40">
        <button
          type="button"
          onClick={onViewStarredInCurrentReads}
          className="w-full flex items-center gap-4 py-4 text-left hover:bg-muted/30 rounded-xl px-2 -mx-2 transition-colors"
        >
          <div className="w-[112px] h-[112px] shrink-0 rounded-xl bg-primary/15 flex items-center justify-center ring-1 ring-primary/20">
            <Heart className="h-8 w-8 text-primary fill-primary" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <h3 className="text-lg font-headline font-bold text-foreground">
              Starred stories
            </h3>
            <div className="flex items-center gap-2 text-sm text-muted-foreground tabular-nums">
              <span>
                {starredStoryIds.size} {starredStoryIds.size === 1 ? 'story' : 'stories'}
              </span>
              <span aria-hidden="true">·</span>
              <Lock className="h-3.5 w-3.5" />
            </div>
          </div>
        </button>

        {lists.map((list) => {
          const listStories = list.storyIds
            .map((id) => storyMap.get(id))
            .filter(Boolean) as (ReadingListItem | OfflineStory)[];

          return (
            <div
              key={list.id}
              onClick={() => setSelectedListId(list.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedListId(list.id);
                }
              }}
              className="w-full flex items-center gap-4 py-4 text-left hover:bg-muted/30 rounded-xl px-2 -mx-2 transition-colors cursor-pointer"
            >
              <ListCollage stories={listStories} />

              <div className="min-w-0 flex-1 space-y-1">
                <h3 className="text-base sm:text-lg font-headline font-bold text-foreground leading-tight line-clamp-2 uppercase tracking-wide">
                  {list.name}
                </h3>
                {list.description && (
                  <p className="text-xs text-muted-foreground line-clamp-1">{list.description}</p>
                )}
                <div className="flex items-center gap-2 text-sm text-muted-foreground tabular-nums pt-0.5">
                  <span>
                    {listStories.length} {listStories.length === 1 ? 'story' : 'stories'}
                  </span>
                  <span aria-hidden="true">·</span>
                  {list.isPublic ? (
                    <Globe className="h-3.5 w-3.5" aria-label="Public list" />
                  ) : (
                    <Lock className="h-3.5 w-3.5" aria-label="Private list" />
                  )}
                </div>
              </div>

              <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label={`Options for ${list.name}`}
                      className="h-10 w-10 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                    >
                      <MoreVertical className="h-5 w-5" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48 rounded-xl">
                    <DropdownMenuItem
                      onClick={() => {
                        setStorySearch('');
                        setManageStoriesTarget(list);
                      }}
                      className="gap-2.5 cursor-pointer py-2.5"
                    >
                      <FolderPlus className="h-4 w-4 text-muted-foreground" />
                      <span>Manage Stories</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleOpenRename(list)} className="gap-2.5 cursor-pointer py-2.5">
                      <Pencil className="h-4 w-4 text-muted-foreground" />
                      <span>Rename</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => onUpdateList(list.id, { isPublic: !list.isPublic })}
                      className="gap-2.5 cursor-pointer py-2.5"
                    >
                      {list.isPublic ? (
                        <>
                          <Lock className="h-4 w-4 text-muted-foreground" />
                          <span>Make Private</span>
                        </>
                      ) : (
                        <>
                          <Globe className="h-4 w-4 text-muted-foreground" />
                          <span>Make Public</span>
                        </>
                      )}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleShareList(list)} className="gap-2.5 cursor-pointer py-2.5">
                      <Share2 className="h-4 w-4 text-muted-foreground" />
                      <span>Share</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => setDeleteTarget(list)}
                      className="gap-2.5 cursor-pointer py-2.5 text-destructive focus:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Delete</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          );
        })}
      </div>

      {lists.length === 0 && (
        <div className="text-center py-12 px-6 mt-4 bg-card/40 rounded-2xl border border-dashed border-border/60">
          <BookOpen className="h-8 w-8 text-muted-foreground/70 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-foreground mb-1">
            Curate your own shelves
          </h3>
          <p className="text-sm text-muted-foreground max-w-xs mx-auto mb-5">
            Group series, favorites, or mood reads into custom lists you can rename, organize, and share.
          </p>
          <Button onClick={handleOpenCreate} className="rounded-xl h-10 px-6 gap-1.5">
            <Plus className="h-4 w-4" />
            <span>Create Reading List</span>
          </Button>
        </div>
      )}

      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="rounded-2xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-headline">New Reading List</DialogTitle>
            <DialogDescription>
              Create a custom collection to group stories from your library.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">List Name</label>
              <Input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g., Late Night Reads"
                maxLength={80}
                className="rounded-xl h-11"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveCreate();
                }}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">Description (optional)</label>
              <Textarea
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="What connects these stories?"
                maxLength={240}
                rows={2}
                className="rounded-xl resize-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setFormIsPublic((v) => !v)}
              className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl border border-border/60 hover:bg-muted/40 transition-colors"
            >
              <span className="flex items-center gap-2.5 text-sm font-medium">
                {formIsPublic ? <Globe className="h-4 w-4 text-primary" /> : <Lock className="h-4 w-4 text-muted-foreground" />}
                <span>{formIsPublic ? 'Public list' : 'Private list'}</span>
              </span>
              <span className="text-xs text-muted-foreground">Tap to toggle</span>
            </button>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateOpen(false)} className="rounded-xl">
              Cancel
            </Button>
            <Button onClick={handleSaveCreate} disabled={!formName.trim() || isSaving} className="rounded-xl">
              Create List
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(renameTarget)} onOpenChange={(o) => !o && setRenameTarget(null)}>
        <DialogContent className="rounded-2xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-headline">Rename Reading List</DialogTitle>
            <DialogDescription>
              Update the name, description, or privacy of this reading list.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">List Name</label>
              <Input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                maxLength={80}
                className="rounded-xl h-11"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveRename();
                }}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">Description (optional)</label>
              <Textarea
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                maxLength={240}
                rows={2}
                className="rounded-xl resize-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setFormIsPublic((v) => !v)}
              className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl border border-border/60 hover:bg-muted/40 transition-colors"
            >
              <span className="flex items-center gap-2.5 text-sm font-medium">
                {formIsPublic ? <Globe className="h-4 w-4 text-primary" /> : <Lock className="h-4 w-4 text-muted-foreground" />}
                <span>{formIsPublic ? 'Public list' : 'Private list'}</span>
              </span>
              <span className="text-xs text-muted-foreground">Tap to toggle</span>
            </button>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRenameTarget(null)} className="rounded-xl">
              Cancel
            </Button>
            <Button onClick={handleSaveRename} disabled={!formName.trim() || isSaving} className="rounded-xl">
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(manageStoriesTarget)}
        onOpenChange={(o) => !o && setManageStoriesTarget(null)}
      >
        <DialogContent className="rounded-2xl max-w-md max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="font-headline">
              Manage Stories
            </DialogTitle>
            <DialogDescription>
              Tap stories to add or remove them from &ldquo;{manageStoriesTarget?.name}&rdquo;.
            </DialogDescription>
          </DialogHeader>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              value={storySearch}
              onChange={(e) => setStorySearch(e.target.value)}
              placeholder="Search your library..."
              className="pl-9 rounded-xl h-10"
            />
          </div>
          <div className="flex-1 overflow-y-auto space-y-1.5 min-h-[200px] max-h-[340px] pr-1">
            {manageableStories.map((story) => {
              const liveList = lists.find((l) => l.id === manageStoriesTarget?.id) || manageStoriesTarget;
              const isInList = liveList?.storyIds.includes(story.id) ?? false;
              return (
                <button
                  key={story.id}
                  type="button"
                  onClick={() => liveList && handleToggleStoryInList(liveList, story.id)}
                  className={cn(
                    'w-full flex items-center gap-3 p-2 rounded-xl text-left transition-colors',
                    isInList ? 'bg-primary/10 ring-1 ring-primary/30' : 'hover:bg-muted/60'
                  )}
                >
                  <div className="w-10 h-14 rounded-md overflow-hidden bg-muted shrink-0">
                    {story.coverImageUrl ? (
                      <img
                        src={story.coverImageUrl}
                        alt={story.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                        <BookOpen className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground line-clamp-1">{story.title}</p>
                    <p className="text-xs text-muted-foreground line-clamp-1">
                      {story.author?.username ? `@${story.author.username}` : 'Library story'}
                    </p>
                  </div>
                  <div
                    className={cn(
                      'h-6 w-6 rounded-full flex items-center justify-center shrink-0 transition-colors',
                      isInList ? 'bg-primary text-primary-foreground' : 'border border-border'
                    )}
                  >
                    {isInList && <Check className="h-3.5 w-3.5" />}
                  </div>
                </button>
              );
            })}
            {manageableStories.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">
                No matching stories in your library.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button onClick={() => setManageStoriesTarget(null)} className="rounded-xl w-full sm:w-auto">
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete reading list?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes &ldquo;{deleteTarget?.name}&rdquo;. The stories themselves remain safe in your library.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="rounded-xl bg-destructive hover:bg-destructive/90"
            >
              Delete List
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
