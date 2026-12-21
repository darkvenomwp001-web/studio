'use client';

import { useState, useMemo, useEffect } from 'react';
import { addDoc, collection, serverTimestamp, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { ReadingListItem, ShelfNote, User } from '@/types';
import type { OfflineStory } from '@/lib/offline-db';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import {
  Star,
  Plus,
  BookOpen,
  NotebookPen,
  Pencil,
  Trash2,
  Send,
  Sparkles,
  Loader2,
  Globe,
  Lock,
  Search,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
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

const MOOD_OPTIONS = [
  'Masterpiece',
  'Page-Turner',
  'Emotional',
  'Comfort Read',
  'Dark & Gripping',
  'Mind-Bending',
  'Cozy',
  'Unfinished Thoughts',
];

const STATUS_GRADIENTS = [
  { label: 'Obsidian', className: 'bg-gradient-to-br from-gray-700 via-gray-900 to-black' },
  { label: 'Twilight', className: 'bg-gradient-to-br from-rose-400 via-fuchsia-500 to-indigo-500' },
  { label: 'Aurora', className: 'bg-gradient-to-br from-green-300 via-blue-500 to-purple-600' },
  { label: 'Ember', className: 'bg-gradient-to-br from-amber-500 via-orange-600 to-rose-700' },
];

function buildStarsText(rating: number) {
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  return `${'★'.repeat(filled)}${'☆'.repeat(5 - filled)}`;
}

function buildShareDraft(note: ShelfNote) {
  const lines = [
    `My Shelf Note on "${note.storyTitle}"`,
    `${buildStarsText(note.rating)} (${note.rating}/5)${note.mood ? ` · ${note.mood}` : ''}`,
  ];
  if (note.favoriteLine?.trim()) {
    lines.push(`"${note.favoriteLine.trim()}"`);
  }
  if (note.note.trim()) {
    lines.push(note.note.trim());
  }
  return lines.join('\n\n');
}

interface ShelfNotesTabProps {
  user: User | null;
  shelfNotes: ShelfNote[];
  stories: (ReadingListItem | OfflineStory)[];
  isOffline: boolean;
  externalEditStory?: ReadingListItem | OfflineStory | null;
  onClearExternalEdit?: () => void;
  onSaveShelfNote: (note: ShelfNote) => Promise<void>;
  onDeleteShelfNote: (storyId: string) => Promise<void>;
}

export default function ShelfNotesTab({
  user,
  shelfNotes,
  stories,
  isOffline,
  externalEditStory,
  onClearExternalEdit,
  onSaveShelfNote,
  onDeleteShelfNote,
}: ShelfNotesTabProps) {
  const { toast } = useToast();
  const { showIsland } = useDynamicIsland();

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [selectedStory, setSelectedStory] = useState<ReadingListItem | OfflineStory | null>(null);
  const [storySearch, setStorySearch] = useState('');
  const [rating, setRating] = useState(5);
  const [noteText, setNoteText] = useState('');
  const [mood, setMood] = useState('');
  const [favoriteLine, setFavoriteLine] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ShelfNote | null>(null);

  const [shareState, setShareState] = useState<{
    mode: 'status' | 'feed';
    note: ShelfNote;
    draft: string;
    gradient: string;
    visibility: 'public' | 'close-friends';
  } | null>(null);
  const [isPostingShare, setIsPostingShare] = useState(false);

  const storyMap = useMemo(() => {
    const m = new Map<string, ReadingListItem | OfflineStory>();
    stories.forEach((s) => m.set(s.id, s));
    return m;
  }, [stories]);

  const sortedNotes = useMemo(
    () =>
      [...shelfNotes].sort(
        (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
      ),
    [shelfNotes]
  );

  useEffect(() => {
    if (!externalEditStory) return;
    const existing = shelfNotes.find((n) => n.storyId === externalEditStory.id);
    setSelectedStory(externalEditStory);
    setRating(existing?.rating || 5);
    setNoteText(existing?.note || '');
    setMood(existing?.mood || '');
    setFavoriteLine(existing?.favoriteLine || '');
    setStorySearch('');
    setIsEditorOpen(true);
    onClearExternalEdit?.();
  }, [externalEditStory, shelfNotes, onClearExternalEdit]);

  const openNewEditor = () => {
    setSelectedStory(null);
    setRating(5);
    setNoteText('');
    setMood('');
    setFavoriteLine('');
    setStorySearch('');
    setIsEditorOpen(true);
  };

  const openEditNote = (existing: ShelfNote) => {
    const matched = storyMap.get(existing.storyId) || ({
      id: existing.storyId,
      title: existing.storyTitle,
      coverImageUrl: existing.coverImageUrl,
      author: existing.authorUsername ? { username: existing.authorUsername } : undefined,
    } as ReadingListItem);
    setSelectedStory(matched);
    setRating(existing.rating || 5);
    setNoteText(existing.note || '');
    setMood(existing.mood || '');
    setFavoriteLine(existing.favoriteLine || '');
    setIsEditorOpen(true);
  };

  const handleSave = async () => {
    if (!selectedStory) {
      toast({ title: 'Choose a book first', variant: 'destructive' });
      return;
    }
    if (!noteText.trim() && !favoriteLine.trim()) {
      toast({ title: 'Add a quick note or favorite line', variant: 'destructive' });
      return;
    }
    setIsSaving(true);
    try {
      await onSaveShelfNote({
        storyId: selectedStory.id,
        storyTitle: selectedStory.title,
        coverImageUrl: selectedStory.coverImageUrl || '',
        authorUsername: selectedStory.author?.username || '',
        rating,
        note: noteText.trim(),
        mood: mood || undefined,
        favoriteLine: favoriteLine.trim() || undefined,
        updatedAt: new Date().toISOString(),
      });
      setIsEditorOpen(false);
      toast({ title: 'Shelf note saved', description: `Saved your review for "${selectedStory.title}".` });
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenShare = (note: ShelfNote, mode: 'status' | 'feed') => {
    if (!user) {
      toast({ title: 'Sign in required', description: 'Sign in to post your shelf note.', variant: 'destructive' });
      return;
    }
    if (isOffline) {
      toast({ title: 'You are offline', description: 'Reconnect to post to Status Updates or Feed.', variant: 'destructive' });
      return;
    }
    setShareState({
      mode,
      note,
      draft: buildShareDraft(note),
      gradient: STATUS_GRADIENTS[0].className,
      visibility: 'public',
    });
  };

  const handlePublishShare = async () => {
    if (!shareState || !user || !db) return;
    const content = shareState.draft.trim();
    if (!content) return;

    setIsPostingShare(true);
    try {
      if (shareState.mode === 'status') {
        const expiryTime = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
        await addDoc(collection(db, 'statusUpdates'), {
          authorId: user.id,
          authorInfo: {
            id: user.id,
            username: user.username,
            displayName: user.displayName || user.username,
            avatarUrl: user.avatarUrl || '',
          },
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          status: 'published',
          expiresAt: expiryTime,
          isHidden: false,
          visibility: shareState.visibility,
          note: content.slice(0, 800),
          backgroundStyle: shareState.gradient,
          mentions: [],
          stickers: [],
          collageLayout: 'single',
        });
        showIsland({ title: 'Posted to Status', type: 'success', image: user.avatarUrl });
        toast({ title: 'Shared to Status Updates', description: 'Your shelf note is now live for 24 hours.' });
      } else {
        await addDoc(collection(db, 'feedPosts'), {
          author: {
            id: user.id,
            username: user.username,
            displayName: user.displayName || user.username,
            avatarUrl: user.avatarUrl || '',
          },
          content: content.slice(0, 2000),
          type: 'original',
          storyId: shareState.note.storyId,
          storyTitle: shareState.note.storyTitle,
          reactionsCount: 0,
          commentsCount: 0,
          repostCount: 0,
          isPinned: false,
          isHidden: false,
          timestamp: serverTimestamp(),
        });
        showIsland({ title: 'Posted to Feed', type: 'success', image: user.avatarUrl });
        toast({ title: 'Shared to Feed', description: 'Readers can now see your shelf note on the Feed.' });
      }
      setShareState(null);
    } catch {
      toast({
        title: 'Could not post',
        description: 'Please check your connection and try again.',
        variant: 'destructive',
      });
    } finally {
      setIsPostingShare(false);
    }
  };

  const pickerStories = useMemo(() => {
    const q = storySearch.trim().toLowerCase();
    if (!q) return stories;
    return stories.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.author?.username?.toLowerCase().includes(q)
    );
  }, [stories, storySearch]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between py-2 gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground tabular-nums">
            {sortedNotes.length} {sortedNotes.length === 1 ? 'note' : 'notes'} · rate books &amp; share to Status or Feed
          </p>
        </div>
        <Button
          onClick={openNewEditor}
          size="sm"
          disabled={stories.length === 0}
          className="rounded-full h-9 px-4 gap-1.5 font-medium shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>New Note</span>
        </Button>
      </div>

      {sortedNotes.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sortedNotes.map((item) => {
            const liveStory = storyMap.get(item.storyId);
            const cover = liveStory?.coverImageUrl || item.coverImageUrl;

            return (
              <article
                key={item.storyId}
                className="flex flex-col justify-between gap-4 p-4 rounded-2xl bg-card/70 border border-border/50"
              >
                <div className="flex gap-3.5 items-start">
                  <div className="w-16 aspect-[2/3] rounded-lg overflow-hidden bg-muted shrink-0 ring-1 ring-border/30">
                    {cover ? (
                      <img
                        src={cover}
                        alt={item.storyTitle}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-muted-foreground">
                        <BookOpen className="h-5 w-5" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <h3 className="font-headline font-bold text-base leading-snug text-foreground line-clamp-2">
                      {item.storyTitle}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-0.5" aria-label={`${item.rating} out of 5 stars`}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={cn(
                              'h-3.5 w-3.5',
                              n <= item.rating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-muted-foreground/30'
                            )}
                          />
                        ))}
                      </span>
                      {item.mood && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-foreground/80">{item.mood}</span>
                        </>
                      )}
                      {item.authorUsername && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>@{item.authorUsername}</span>
                        </>
                      )}
                    </div>

                    {item.favoriteLine && (
                      <blockquote className="text-xs sm:text-sm italic text-muted-foreground leading-relaxed pt-1 line-clamp-3">
                        &ldquo;{item.favoriteLine}&rdquo;
                      </blockquote>
                    )}
                    {item.note && (
                      <p className="text-sm text-foreground/90 leading-relaxed whitespace-pre-line pt-0.5">
                        {item.note}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-border/40">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleOpenShare(item, 'status')}
                      className="flex flex-col items-center justify-center min-w-[54px] px-2.5 py-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                    >
                      <Sparkles className="h-4 w-4" />
                      <span className="text-[10px] font-medium mt-0.5">Status</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenShare(item, 'feed')}
                      className="flex flex-col items-center justify-center min-w-[54px] px-2.5 py-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                    >
                      <Send className="h-4 w-4" />
                      <span className="text-[10px] font-medium mt-0.5">Feed</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditNote(item)}
                      className="flex flex-col items-center justify-center min-w-[48px] px-2 py-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                    >
                      <Pencil className="h-4 w-4" />
                      <span className="text-[10px] font-medium mt-0.5">Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      aria-label="Delete shelf note"
                      className="h-10 w-10 rounded-xl flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="text-center py-14 px-6 bg-card/40 rounded-2xl border border-dashed border-border/60 max-w-xl mx-auto">
          <div className="h-12 w-12 rounded-2xl bg-muted/60 flex items-center justify-center mx-auto mb-3">
            <NotebookPen className="h-6 w-6 text-muted-foreground" />
          </div>
          <h3 className="text-base font-headline font-bold text-foreground mb-1">
            Your Shelf Notes
          </h3>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto mb-5 leading-relaxed">
            Pick a book from your library to rate it with stars, save favorite lines, write your personal review, and share it straight to Status Updates or Feed.
          </p>
          <Button
            onClick={openNewEditor}
            disabled={stories.length === 0}
            className="rounded-xl h-10 px-6 gap-1.5"
          >
            <Plus className="h-4 w-4" />
            <span>Write Your First Note</span>
          </Button>
        </div>
      )}

      <Dialog open={isEditorOpen} onOpenChange={setIsEditorOpen}>
        <DialogContent className="rounded-2xl max-w-lg max-h-[88vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="font-headline">
              {selectedStory ? 'Shelf Note' : 'Choose a Book'}
            </DialogTitle>
            <DialogDescription>
              {selectedStory
                ? `Customize your rating and personal notes for "${selectedStory.title}".`
                : 'Select any story from your library to rate and review.'}
            </DialogDescription>
          </DialogHeader>

          {!selectedStory ? (
            <div className="space-y-3 flex-1 overflow-hidden flex flex-col">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  value={storySearch}
                  onChange={(e) => setStorySearch(e.target.value)}
                  placeholder="Search library stories..."
                  className="pl-9 rounded-xl h-10"
                />
              </div>
              <div className="flex-1 overflow-y-auto space-y-1.5 min-h-[200px] max-h-[340px] pr-1">
                {pickerStories.map((story) => {
                  const alreadyNoted = shelfNotes.some((n) => n.storyId === story.id);
                  return (
                    <button
                      key={story.id}
                      type="button"
                      onClick={() => {
                        const existing = shelfNotes.find((n) => n.storyId === story.id);
                        setSelectedStory(story);
                        setRating(existing?.rating || 5);
                        setNoteText(existing?.note || '');
                        setMood(existing?.mood || '');
                        setFavoriteLine(existing?.favoriteLine || '');
                      }}
                      className="w-full flex items-center gap-3 p-2 rounded-xl text-left hover:bg-muted/60 transition-colors"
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
                          {alreadyNoted ? ' · Has note' : ''}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-4 overflow-y-auto pr-1 py-1">
              <div className="flex items-center gap-3 p-2.5 rounded-xl bg-muted/40">
                <div className="w-11 aspect-[2/3] rounded-md overflow-hidden bg-muted shrink-0">
                  {selectedStory.coverImageUrl ? (
                    <img
                      src={selectedStory.coverImageUrl}
                      alt={selectedStory.title}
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
                  <p className="text-sm font-semibold text-foreground line-clamp-1">{selectedStory.title}</p>
                  {selectedStory.author?.username && (
                    <p className="text-xs text-muted-foreground">@{selectedStory.author.username}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStory(null)}
                  className="text-xs font-medium text-primary hover:underline px-2 py-1"
                >
                  Change
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Your Rating</label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      aria-label={`Rate ${star} out of 5`}
                      className="h-11 w-11 rounded-xl flex items-center justify-center hover:bg-muted transition-colors"
                    >
                      <Star
                        className={cn(
                          'h-7 w-7 transition-transform active:scale-90',
                          star <= rating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-muted-foreground/40'
                        )}
                      />
                    </button>
                  ))}
                  <span className="ml-1 text-sm font-semibold tabular-nums text-muted-foreground">
                    {rating}/5
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Reading Vibe (optional)</label>
                <div className="flex flex-wrap gap-1.5">
                  {MOOD_OPTIONS.map((option) => {
                    const active = mood === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => setMood(active ? '' : option)}
                        className={cn(
                          'px-3 h-8 rounded-lg text-xs font-medium transition-colors border',
                          active
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted/50'
                        )}
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Favorite Line / Quote (optional)</label>
                <Input
                  value={favoriteLine}
                  onChange={(e) => setFavoriteLine(e.target.value)}
                  placeholder="A line that stuck with you..."
                  maxLength={240}
                  className="rounded-xl h-10"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium text-foreground">Personal Note / Review</label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {noteText.length}/1000
                  </span>
                </div>
                <Textarea
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="What did you feel about the plot, characters, or ending?"
                  maxLength={1000}
                  rows={4}
                  className="rounded-xl resize-none"
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditorOpen(false)} className="rounded-xl">
              Cancel
            </Button>
            {selectedStory && (
              <Button onClick={handleSave} disabled={isSaving} className="rounded-xl">
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
                Save Note
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(shareState)} onOpenChange={(o) => !o && setShareState(null)}>
        <DialogContent className="rounded-2xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-headline">
              {shareState?.mode === 'status' ? 'Post to Status Updates' : 'Post to Feed'}
            </DialogTitle>
            <DialogDescription>
              {shareState?.mode === 'status'
                ? 'Share this shelf note as a 24-hour status update.'
                : 'Publish this shelf note directly to the community Feed.'}
            </DialogDescription>
          </DialogHeader>

          {shareState && (
            <div className="space-y-4 py-1">
              {shareState.mode === 'status' && (
                <div className="space-y-2">
                  <div
                    className={cn(
                      'rounded-2xl p-5 min-h-[120px] flex items-center justify-center text-center text-white text-sm font-medium whitespace-pre-line shadow-inner',
                      shareState.gradient
                    )}
                  >
                    {shareState.draft || 'Write your note...'}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {STATUS_GRADIENTS.map((g) => (
                        <button
                          key={g.label}
                          type="button"
                          onClick={() => setShareState({ ...shareState, gradient: g.className })}
                          aria-label={g.label}
                          className={cn(
                            'h-7 w-7 rounded-full transition-transform',
                            g.className,
                            shareState.gradient === g.className && 'ring-2 ring-primary ring-offset-2 ring-offset-background scale-105'
                          )}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setShareState({
                          ...shareState,
                          visibility: shareState.visibility === 'public' ? 'close-friends' : 'public',
                        })
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground px-2.5 py-1.5 rounded-lg border border-border/60"
                    >
                      {shareState.visibility === 'public' ? (
                        <>
                          <Globe className="h-3.5 w-3.5" />
                          <span>Public</span>
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          <span>Close Friends</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              <Textarea
                value={shareState.draft}
                onChange={(e) => setShareState({ ...shareState, draft: e.target.value })}
                rows={5}
                maxLength={shareState.mode === 'status' ? 800 : 2000}
                className="rounded-xl resize-none text-sm"
              />
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setShareState(null)} className="rounded-xl">
              Cancel
            </Button>
            <Button
              onClick={handlePublishShare}
              disabled={!shareState?.draft.trim() || isPostingShare}
              className="rounded-xl gap-1.5"
            >
              {isPostingShare ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : shareState?.mode === 'status' ? (
                <Sparkles className="h-4 w-4" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>{shareState?.mode === 'status' ? 'Post Status' : 'Post to Feed'}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete shelf note?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes your rating and personal notes for &ldquo;{deleteTarget?.storyTitle}&rdquo;.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!deleteTarget) return;
                await onDeleteShelfNote(deleteTarget.storyId);
                setDeleteTarget(null);
                toast({ title: 'Shelf note deleted' });
              }}
              className="rounded-xl bg-destructive hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
