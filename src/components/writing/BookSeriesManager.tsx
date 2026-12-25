'use client';

import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import Link from 'next/link';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  MoreHorizontal,
  Plus,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  collection,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { uploadToCloudinary } from '@/lib/cloudinary';
import type { Story, UserSummary } from '@/types';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import BookCoverImage from '@/components/shared/BookCoverImage';
import { useToast } from '@/hooks/use-toast';

export type SeriesNamingPrefix = 'Series' | 'Season' | 'Volume' | 'Book';

const SERIES_PREFIXES: SeriesNamingPrefix[] = ['Series', 'Season', 'Volume', 'Book'];

function detectNamingPrefix(books: Story[], fallbackLabel?: string): SeriesNamingPrefix {
  const candidates = [
    fallbackLabel || '',
    ...books.map((b) => b.seriesLabel || ''),
  ]
    .map((v) => v.trim())
    .filter(Boolean);

  for (const label of candidates) {
    const matched = SERIES_PREFIXES.find((prefix) =>
      new RegExp(`^${prefix}\\b`, 'i').test(label)
    );
    if (matched) return matched;
  }
  return 'Series';
}

function isStandardPrefixedLabel(label?: string): boolean {
  if (!label || !label.trim()) return true;
  return /^(Series|Season|Volume|Book)\s+\d+$/i.test(label.trim());
}

interface BookSeriesManagerProps {
  story: Story;
  author: UserSummary;
  authorStoriesList: Story[];
  seriesName: string;
  seriesOrder: string;
  seriesLabel: string;
  onSeriesNameChange: (val: string) => void;
  onSeriesOrderChange: (val: string) => void;
  onSeriesLabelChange: (val: string) => void;
  onFieldFocus: (field: string | null) => void;
  onUpdateField: (fieldName: string, value: any) => Promise<void> | void;
  onStoriesMutated: (updater: (prev: Story[]) => Story[]) => void;
}

export default function BookSeriesManager({
  story,
  author,
  authorStoriesList,
  seriesName,
  seriesOrder,
  seriesLabel,
  onSeriesNameChange,
  onSeriesOrderChange,
  onSeriesLabelChange,
  onFieldFocus,
  onUpdateField,
  onStoriesMutated,
}: BookSeriesManagerProps) {
  const { toast } = useToast();
  const coverInputRef = useRef<HTMLInputElement>(null);
  const labelInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetStoryIdRef = useRef<string | null>(null);

  const [uploadingBookId, setUploadingBookId] = useState<string | null>(null);
  const [isCreatingVolume, setIsCreatingVolume] = useState(false);
  const [isBatchSyncing, setIsBatchSyncing] = useState(false);
  const [seriesDropdownOpen, setSeriesDropdownOpen] = useState(false);
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [editingLabelBookId, setEditingLabelBookId] = useState<string | null>(null);
  const [editingLabelDraft, setEditingLabelDraft] = useState('');

  const trimmedSeriesName = seriesName.trim();
  const seriesKey = trimmedSeriesName.toLowerCase();

  // Distinct series owned by this author for the searchable/clickable dropdown
  const existingSeriesGroups = useMemo(() => {
    const map = new Map<string, { name: string; count: number }>();
    authorStoriesList.forEach((item) => {
      const name = item.seriesName?.trim();
      if (!name) return;
      const key = name.toLowerCase();
      const entry = map.get(key);
      if (entry) {
        entry.count += 1;
      } else {
        map.set(key, { name, count: 1 });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [authorStoriesList]);

  const filteredSeriesGroups = useMemo(() => {
    if (!trimmedSeriesName) return existingSeriesGroups;
    const matches = existingSeriesGroups.filter((g) =>
      g.name.toLowerCase().includes(seriesKey)
    );
    return matches.length > 0 ? matches : existingSeriesGroups;
  }, [existingSeriesGroups, seriesKey, trimmedSeriesName]);

  // All books belonging to the currently active series
  const seriesBooks = useMemo(() => {
    if (!trimmedSeriesName) return [];

    const parsedCurrentOrder = parseInt(seriesOrder, 10);
    const liveCurrentStory: Story = {
      ...story,
      seriesName: trimmedSeriesName,
      seriesOrder:
        Number.isFinite(parsedCurrentOrder) && parsedCurrentOrder > 0
          ? parsedCurrentOrder
          : story.seriesOrder,
      seriesLabel: seriesLabel.trim() || story.seriesLabel,
    };

    const others = authorStoriesList.filter(
      (item) =>
        item.id !== story.id &&
        item.seriesName?.trim().toLowerCase() === seriesKey
    );

    return [liveCurrentStory, ...others].sort((a, b) => {
      const orderA =
        typeof a.seriesOrder === 'number' && a.seriesOrder > 0
          ? a.seriesOrder
          : Number.MAX_SAFE_INTEGER;
      const orderB =
        typeof b.seriesOrder === 'number' && b.seriesOrder > 0
          ? b.seriesOrder
          : Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) return orderA - orderB;
      return (a.title || '').localeCompare(b.title || '');
    });
  }, [authorStoriesList, seriesKey, seriesLabel, seriesOrder, story, trimmedSeriesName]);

  const activePrefix: SeriesNamingPrefix = detectNamingPrefix(seriesBooks, seriesLabel);

  const nextOrderNumber = useMemo(() => {
    const maxOrder = seriesBooks.reduce((max, item) => {
      const o =
        typeof item.seriesOrder === 'number' && item.seriesOrder > 0
          ? item.seriesOrder
          : 0;
      return Math.max(max, o);
    }, 0);
    return Math.max(maxOrder + 1, seriesBooks.length + 1);
  }, [seriesBooks]);

  const linkableStories = useMemo(() => {
    if (!trimmedSeriesName) return [];
    return authorStoriesList
      .filter(
        (item) =>
          item.id !== story.id &&
          item.seriesName?.trim().toLowerCase() !== seriesKey
      )
      .sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  }, [authorStoriesList, seriesKey, story.id, trimmedSeriesName]);

  const handleClearSeries = async () => {
    onSeriesNameChange('');
    onSeriesOrderChange('');
    onSeriesLabelChange('');
    await onUpdateField('seriesName', '');
    await onUpdateField('seriesOrder', null);
    await onUpdateField('seriesLabel', '');
  };

  const handlePickExistingSeries = async (pickedName: string) => {
    setSeriesDropdownOpen(false);
    const key = pickedName.trim().toLowerCase();
    const existingInTarget = authorStoriesList.filter(
      (s) => s.id !== story.id && s.seriesName?.trim().toLowerCase() === key
    );
    const detected = detectNamingPrefix(existingInTarget);
    const maxExistingOrder = existingInTarget.reduce((max, item) => {
      const o =
        typeof item.seriesOrder === 'number' && item.seriesOrder > 0
          ? item.seriesOrder
          : 0;
      return Math.max(max, o);
    }, 0);
    const assignedOrder = Math.max(maxExistingOrder + 1, existingInTarget.length + 1);
    const assignedLabel = `${detected} ${assignedOrder}`;

    onSeriesNameChange(pickedName);
    onSeriesOrderChange(String(assignedOrder));
    onSeriesLabelChange(assignedLabel);

    if (db) {
      await updateDoc(doc(db, 'stories', story.id), {
        seriesName: pickedName,
        seriesOrder: assignedOrder,
        seriesLabel: assignedLabel,
        lastUpdated: serverTimestamp(),
      }).catch(() => {});
      onStoriesMutated((prev) =>
        prev.map((s) =>
          s.id === story.id
            ? {
                ...s,
                seriesName: pickedName,
                seriesOrder: assignedOrder,
                seriesLabel: assignedLabel,
              }
            : s
        )
      );
    }
  };

  const handleCommitTypedSeriesName = async () => {
    onFieldFocus(null);
    const cleanName = seriesName.trim();
    await onUpdateField('seriesName', cleanName);

    if (!cleanName) {
      onSeriesOrderChange('');
      onSeriesLabelChange('');
      await onUpdateField('seriesOrder', null);
      await onUpdateField('seriesLabel', '');
      return;
    }

    const existingMatches = authorStoriesList.filter(
      (s) => s.id !== story.id && s.seriesName?.trim().toLowerCase() === cleanName.toLowerCase()
    );
    const detected = detectNamingPrefix(existingMatches, seriesLabel);
    const currentOrderParsed = parseInt(seriesOrder, 10);
    const nextOrder =
      Number.isFinite(currentOrderParsed) && currentOrderParsed > 0
        ? currentOrderParsed
        : existingMatches.length + 1;
    const nextLabel = seriesLabel.trim() || `${detected} ${nextOrder}`;

    if (!seriesOrder.trim()) {
      onSeriesOrderChange(String(nextOrder));
      await onUpdateField('seriesOrder', nextOrder);
    }
    if (!seriesLabel.trim()) {
      onSeriesLabelChange(nextLabel);
      await onUpdateField('seriesLabel', nextLabel);
    }
  };

  const handleApplyPrefixToCurrent = async (prefix: SeriesNamingPrefix) => {
    if (!trimmedSeriesName) return;
    const orderNum = parseInt(seriesOrder, 10) || 1;
    const nextLabel = `${prefix} ${orderNum}`;
    onSeriesLabelChange(nextLabel);
    await onUpdateField('seriesLabel', nextLabel);
    onStoriesMutated((prev) =>
      prev.map((s) => (s.id === story.id ? { ...s, seriesLabel: nextLabel } : s))
    );
  };

  const handleSwapOrder = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (!db || targetIdx < 0 || targetIdx >= seriesBooks.length) return;

    const reordered = [...seriesBooks];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);

    setIsBatchSyncing(true);
    try {
      const batch = writeBatch(db);
      const patches = new Map<string, { order: number; label: string }>();

      reordered.forEach((book, idx) => {
        const newOrder = idx + 1;
        const newLabel = isStandardPrefixedLabel(book.seriesLabel)
          ? `${activePrefix} ${newOrder}`
          : book.seriesLabel || `${activePrefix} ${newOrder}`;
        patches.set(book.id, { order: newOrder, label: newLabel });
        batch.update(doc(db!, 'stories', book.id), {
          seriesOrder: newOrder,
          seriesLabel: newLabel,
          lastUpdated: serverTimestamp(),
        });
      });

      await batch.commit();

      const selfPatch = patches.get(story.id);
      if (selfPatch) {
        onSeriesOrderChange(String(selfPatch.order));
        onSeriesLabelChange(selfPatch.label);
      }
      onStoriesMutated((prev) =>
        prev.map((s) => {
          const p = patches.get(s.id);
          return p ? { ...s, seriesOrder: p.order, seriesLabel: p.label } : s;
        })
      );
    } catch {
      toast({ title: 'Could not reorder', variant: 'destructive' });
    } finally {
      setIsBatchSyncing(false);
    }
  };

  const triggerCoverUploadForBook = (bookId: string) => {
    uploadTargetStoryIdRef.current = bookId;
    coverInputRef.current?.click();
  };

  const handleVolumeCoverFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetId = uploadTargetStoryIdRef.current;
    uploadTargetStoryIdRef.current = null;
    if (!file || !targetId || !db) return;

    setUploadingBookId(targetId);
    try {
      const secureUrl = await uploadToCloudinary(file, 'image');
      await updateDoc(doc(db, 'stories', targetId), {
        coverImageUrl: secureUrl,
        lastUpdated: serverTimestamp(),
      });
      onStoriesMutated((prev) =>
        prev.map((s) => (s.id === targetId ? { ...s, coverImageUrl: secureUrl } : s))
      );
      toast({ title: 'Cover updated' });
    } catch {
      toast({ title: 'Upload failed', variant: 'destructive' });
    } finally {
      setUploadingBookId(null);
    }
  };

  const handleAddNextVolume = async () => {
    if (!db || !trimmedSeriesName) return;
    setIsCreatingVolume(true);
    try {
      const batch = writeBatch(db);

      const currentOrderNum = parseInt(seriesOrder, 10) || 1;
      const currentLabelClean = seriesLabel.trim() || `${activePrefix} ${currentOrderNum}`;
      if (
        story.seriesName?.trim() !== trimmedSeriesName ||
        story.seriesOrder !== currentOrderNum ||
        story.seriesLabel !== currentLabelClean
      ) {
        onSeriesOrderChange(String(currentOrderNum));
        onSeriesLabelChange(currentLabelClean);
        batch.update(doc(db, 'stories', story.id), {
          seriesName: trimmedSeriesName,
          seriesOrder: currentOrderNum,
          seriesLabel: currentLabelClean,
          lastUpdated: serverTimestamp(),
        });
      }

      const volOrder = Math.max(nextOrderNumber, currentOrderNum + 1);
      const volLabel = `${activePrefix} ${volOrder}`;
      const newId = doc(collection(db, 'stories')).id;
      const newStory: Story = {
        id: newId,
        title: `${trimmedSeriesName} — ${volLabel}`,
        author: {
          id: author.id,
          username: author.username,
          displayName: author.displayName || author.username,
          avatarUrl: author.avatarUrl,
        },
        genre: story.genre || 'Fantasy',
        summary: '',
        tags: Array.isArray(story.tags) ? [...story.tags] : [],
        chapters: [],
        status: 'Draft',
        visibility: 'Private',
        lastUpdated: serverTimestamp(),
        coverImageUrl: '',
        language: story.language || 'English',
        isMature: Boolean(story.isMature),
        copyrightType: story.copyrightType || 'all-rights-reserved',
        collaborators: [],
        collaboratorIds: [],
        views: 0,
        seriesName: trimmedSeriesName,
        seriesOrder: volOrder,
        seriesLabel: volLabel,
      };
      batch.set(doc(db, 'stories', newId), newStory);
      await batch.commit();

      onStoriesMutated((prev) => [
        ...prev.map((s) =>
          s.id === story.id
            ? {
                ...s,
                seriesName: trimmedSeriesName,
                seriesOrder: currentOrderNum,
                seriesLabel: currentLabelClean,
              }
            : s
        ),
        { ...newStory, lastUpdated: new Date().toISOString() },
      ]);

      toast({ title: `${volLabel} added` });
    } catch {
      toast({ title: 'Could not add volume', variant: 'destructive' });
    } finally {
      setIsCreatingVolume(false);
    }
  };

  const handleLinkExistingStory = async (target: Story) => {
    if (!db || !trimmedSeriesName) return;
    const assignedOrder = nextOrderNumber;
    const assignedLabel = `${activePrefix} ${assignedOrder}`;
    setLinkPopoverOpen(false);
    try {
      await updateDoc(doc(db, 'stories', target.id), {
        seriesName: trimmedSeriesName,
        seriesOrder: assignedOrder,
        seriesLabel: assignedLabel,
        lastUpdated: serverTimestamp(),
      });
      onStoriesMutated((prev) =>
        prev.map((s) =>
          s.id === target.id
            ? {
                ...s,
                seriesName: trimmedSeriesName,
                seriesOrder: assignedOrder,
                seriesLabel: assignedLabel,
              }
            : s
        )
      );
      toast({ title: `Added as ${assignedLabel}` });
    } catch {
      toast({ title: 'Could not link story', variant: 'destructive' });
    }
  };

  const handleUnlinkOtherBook = async (target: Story) => {
    if (!db || target.id === story.id) return;
    try {
      await updateDoc(doc(db, 'stories', target.id), {
        seriesName: '',
        seriesOrder: null,
        seriesLabel: '',
        lastUpdated: serverTimestamp(),
      });
      onStoriesMutated((prev) =>
        prev.map((s) =>
          s.id === target.id
            ? { ...s, seriesName: '', seriesOrder: undefined, seriesLabel: '' }
            : s
        )
      );
      toast({ title: 'Removed from series' });
    } catch {
      toast({ title: 'Could not remove', variant: 'destructive' });
    }
  };

  const handleSaveCardLabel = async (target: Story) => {
    const clean = editingLabelDraft.trim();
    setEditingLabelBookId(null);
    if (!db || !clean || clean === target.seriesLabel?.trim()) return;
    try {
      await updateDoc(doc(db, 'stories', target.id), {
        seriesLabel: clean,
        lastUpdated: serverTimestamp(),
      });
      if (target.id === story.id) {
        onSeriesLabelChange(clean);
      }
      onStoriesMutated((prev) =>
        prev.map((s) => (s.id === target.id ? { ...s, seriesLabel: clean } : s))
      );
    } catch {
      toast({ title: 'Could not rename', variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-4 pt-5 border-t border-border/50">
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleVolumeCoverFileChange}
      />

      {/* Minimal Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <Label
            htmlFor="seriesName"
            className="text-xs font-bold uppercase tracking-wider text-muted-foreground"
          >
            Book Series
          </Label>
          <span className="text-xs text-muted-foreground/70">Optional</span>
        </div>

        {trimmedSeriesName && (
          <button
            type="button"
            onClick={handleClearSeries}
            className="text-xs font-medium text-muted-foreground hover:text-destructive transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      {/* Clean 2-Field Row: Series Combobox (Type or Select) + Volume Label */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        {/* Your Series: Type or pick from dropdown */}
        <div className="sm:col-span-8">
          <Popover open={seriesDropdownOpen} onOpenChange={setSeriesDropdownOpen}>
            <div className="relative flex items-center h-11 rounded-xl bg-muted/30 border border-border/70 focus-within:ring-1 focus-within:ring-ring transition-shadow">
              <Input
                id="seriesName"
                value={seriesName}
                onFocus={() => onFieldFocus('seriesName')}
                onChange={(e) => onSeriesNameChange(e.target.value)}
                onBlur={() => void handleCommitTypedSeriesName()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  }
                }}
                placeholder={
                  existingSeriesGroups.length > 0
                    ? 'Type a series name or pick from Your series...'
                    : 'Series title (e.g., Highschool Detectives)'
                }
                className="h-full border-0 bg-transparent pr-11 text-sm focus-visible:ring-0 focus-visible:ring-offset-0 rounded-xl"
              />
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Open Your series dropdown"
                  className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-r-xl"
                >
                  <ChevronDown
                    className={cn(
                      'h-4 w-4 transition-transform duration-200',
                      seriesDropdownOpen && 'rotate-180'
                    )}
                  />
                </button>
              </PopoverTrigger>
            </div>

            <PopoverContent
              align="start"
              className="w-[var(--radix-popover-trigger-width)] min-w-[260px] p-1.5 rounded-2xl shadow-xl"
            >
              <p className="px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground">
                Your series
              </p>

              {filteredSeriesGroups.length > 0 ? (
                <div className="max-h-56 overflow-y-auto space-y-0.5">
                  {filteredSeriesGroups.map((group) => {
                    const isSelected = group.name.toLowerCase() === seriesKey;
                    return (
                      <button
                        key={group.name}
                        type="button"
                        onClick={() => void handlePickExistingSeries(group.name)}
                        className={cn(
                          'w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-sm transition-colors',
                          isSelected
                            ? 'bg-primary/10 text-primary font-semibold'
                            : 'hover:bg-muted text-foreground'
                        )}
                      >
                        <span className="truncate">{group.name}</span>
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums shrink-0">
                          <span>
                            {group.count} {group.count === 1 ? 'book' : 'books'}
                          </span>
                          {isSelected && <Check className="h-3.5 w-3.5 text-primary" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="px-2.5 py-3 text-xs text-muted-foreground">
                  No existing series yet. Type a name above to start one.
                </p>
              )}

              {trimmedSeriesName &&
                !existingSeriesGroups.some((g) => g.name.toLowerCase() === seriesKey) && (
                  <div className="mt-1 pt-1 border-t border-border/50">
                    <button
                      type="button"
                      onClick={() => {
                        setSeriesDropdownOpen(false);
                        void handleCommitTypedSeriesName();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left text-xs font-semibold text-primary hover:bg-primary/10 transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Create &ldquo;{trimmedSeriesName}&rdquo;</span>
                    </button>
                  </div>
                )}
            </PopoverContent>
          </Popover>
        </div>

        {/* Clean Volume / Season Label (auto-filled, with quick prefix dropdown) */}
        <div className="sm:col-span-4">
          <div className="relative flex items-center h-11 rounded-xl bg-muted/30 border border-border/70 focus-within:ring-1 focus-within:ring-ring transition-shadow">
            <Input
              ref={labelInputRef}
              id="seriesLabel"
              disabled={!trimmedSeriesName}
              value={seriesLabel}
              onFocus={() => onFieldFocus('seriesLabel')}
              onChange={(e) => onSeriesLabelChange(e.target.value)}
              onBlur={() => {
                onFieldFocus(null);
                onUpdateField('seriesLabel', seriesLabel.trim());
              }}
              placeholder={`${activePrefix} ${seriesOrder || '1'}`}
              className="h-full border-0 bg-transparent pr-10 text-sm focus-visible:ring-0 focus-visible:ring-offset-0 rounded-xl"
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  disabled={!trimmedSeriesName}
                  aria-label="Choose naming style"
                  className="absolute right-0 top-0 h-11 w-10 flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40 transition-colors rounded-r-xl"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40 rounded-xl">
                {SERIES_PREFIXES.map((prefix) => {
                  const num = parseInt(seriesOrder, 10) || 1;
                  return (
                    <DropdownMenuItem
                      key={prefix}
                      onClick={() => void handleApplyPrefixToCurrent(prefix)}
                      className="justify-between text-xs font-medium"
                    >
                      <span>{prefix} {num}</span>
                      {activePrefix === prefix && <Check className="h-3.5 w-3.5 text-primary" />}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Minimal Visual Cover Shelf */}
      {trimmedSeriesName && (
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground tabular-nums">
              {seriesBooks.length} {seriesBooks.length === 1 ? 'volume' : 'volumes'} · Tap any cover to upload
            </p>

            {linkableStories.length > 0 && (
              <Popover open={linkPopoverOpen} onOpenChange={setLinkPopoverOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline shrink-0"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>Link existing book</span>
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 p-1.5 rounded-2xl shadow-xl">
                  <p className="px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground">
                    Add as {activePrefix} {nextOrderNumber}
                  </p>
                  <div className="max-h-56 overflow-y-auto space-y-0.5">
                    {linkableStories.map((candidate) => (
                      <button
                        key={candidate.id}
                        type="button"
                        onClick={() => void handleLinkExistingStory(candidate)}
                        className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-muted text-left transition-colors"
                      >
                        <div className="w-8 h-12 rounded-md overflow-hidden bg-muted shrink-0">
                          <BookCoverImage
                            src={candidate.coverImageUrl}
                            alt={candidate.title}
                            iconClassName="h-3.5 w-3.5"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold truncate">{candidate.title}</p>
                          <p className="text-[11px] text-muted-foreground truncate tabular-nums">
                            {candidate.chapters?.length || 0} parts
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            )}
          </div>

          <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar items-start">
            {seriesBooks.map((book, idx) => {
              const isCurrent = book.id === story.id;
              const isUploadingThis = uploadingBookId === book.id;
              const isEditingThisLabel = editingLabelBookId === book.id;
              const orderNum =
                typeof book.seriesOrder === 'number' && book.seriesOrder > 0
                  ? book.seriesOrder
                  : idx + 1;
              const displayLabel =
                book.seriesLabel?.trim() || `${activePrefix} ${orderNum}`;
              const partsCount = book.chapters?.length || 0;
              const isLivePublic =
                book.visibility === 'Public' && book.status !== 'Draft';

              return (
                <div
                  key={book.id}
                  className="w-[116px] sm:w-[128px] shrink-0 flex flex-col group"
                >
                  {/* 2:3 Cover Frame */}
                  <button
                    type="button"
                    disabled={Boolean(uploadingBookId)}
                    onClick={() => triggerCoverUploadForBook(book.id)}
                    className={cn(
                      'relative w-full aspect-[2/3] rounded-xl overflow-hidden bg-muted/40 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                      isCurrent
                        ? 'ring-2 ring-primary ring-offset-2 ring-offset-background'
                        : 'border border-border/60 hover:border-foreground/30'
                    )}
                    aria-label={`Upload cover for ${displayLabel}`}
                  >
                    {book.coverImageUrl ? (
                      <>
                        <BookCoverImage
                          src={book.coverImageUrl}
                          alt={book.title || displayLabel}
                          imgClassName="group-hover:scale-[1.03] transition-transform"
                        />
                        <div className="absolute inset-x-0 bottom-0 p-1.5 bg-gradient-to-t from-black/75 via-black/35 to-transparent flex items-center justify-center gap-1 text-[11px] font-medium text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                          <UploadCloud className="h-3 w-3 shrink-0" />
                          <span>Change</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-col items-center justify-center h-full p-2.5 text-center gap-1.5 border border-dashed border-border/80 rounded-xl hover:bg-muted/60 transition-colors">
                        <ImagePlus className="h-5 w-5 text-muted-foreground" />
                        <span className="text-[11px] font-medium text-foreground/85 leading-tight">
                          Add cover
                        </span>
                      </div>
                    )}

                    {isUploadingThis && (
                      <div className="absolute inset-0 z-20 bg-background/80 backdrop-blur-sm flex items-center justify-center">
                        <Loader2 className="h-5 w-5 animate-spin text-primary" />
                      </div>
                    )}
                  </button>

                  {/* Minimal Label + Single Overflow Menu */}
                  <div className="mt-2 flex items-center justify-between gap-1 min-w-0">
                    {isEditingThisLabel ? (
                      <Input
                        autoFocus
                        value={editingLabelDraft}
                        onChange={(e) => setEditingLabelDraft(e.target.value)}
                        onBlur={() => void handleSaveCardLabel(book)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            e.currentTarget.blur();
                          } else if (e.key === 'Escape') {
                            setEditingLabelBookId(null);
                          }
                        }}
                        className="h-7 px-1.5 text-xs font-semibold rounded-md"
                      />
                    ) : (
                      <p className="text-xs font-semibold text-foreground truncate tabular-nums">
                        {displayLabel}
                      </p>
                    )}

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          disabled={isBatchSyncing}
                          aria-label={`${displayLabel} options`}
                          className="h-7 w-7 -mr-1 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted shrink-0 transition-colors"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44 rounded-xl">
                        <DropdownMenuItem
                          onClick={() => triggerCoverUploadForBook(book.id)}
                          className="gap-2 text-xs"
                        >
                          <UploadCloud className="h-3.5 w-3.5" />
                          <span>{book.coverImageUrl ? 'Change cover' : 'Upload cover'}</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => {
                            setEditingLabelDraft(displayLabel);
                            setEditingLabelBookId(book.id);
                          }}
                          className="gap-2 text-xs"
                        >
                          <span>Rename label</span>
                        </DropdownMenuItem>
                        {idx > 0 && (
                          <DropdownMenuItem
                            onClick={() => void handleSwapOrder(idx, -1)}
                            className="gap-2 text-xs"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                            <span>Move earlier</span>
                          </DropdownMenuItem>
                        )}
                        {idx < seriesBooks.length - 1 && (
                          <DropdownMenuItem
                            onClick={() => void handleSwapOrder(idx, 1)}
                            className="gap-2 text-xs"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                            <span>Move later</span>
                          </DropdownMenuItem>
                        )}
                        {!isCurrent && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem asChild className="gap-2 text-xs">
                              <Link href={`/write/edit-details?storyId=${book.id}`}>
                                <ExternalLink className="h-3.5 w-3.5" />
                                <span>Open details</span>
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => void handleUnlinkOtherBook(book)}
                              className="gap-2 text-xs text-destructive focus:text-destructive focus:bg-destructive/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Remove from series</span>
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {/* Single Quiet Metadata Line */}
                  <p className="text-[11px] text-muted-foreground truncate tabular-nums">
                    {isCurrent ? 'Current' : isLivePublic ? 'Public' : 'Draft'} · {partsCount}{' '}
                    {partsCount === 1 ? 'part' : 'parts'}
                  </p>
                </div>
              );
            })}

            {/* Clean Add Next Volume Cover Slot */}
            <button
              type="button"
              disabled={isCreatingVolume}
              onClick={() => void handleAddNextVolume()}
              className="w-[116px] sm:w-[128px] aspect-[2/3] shrink-0 rounded-xl border-2 border-dashed border-border/70 hover:border-primary/50 hover:bg-muted/35 p-3 flex flex-col items-center justify-center text-center gap-2 transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <div className="h-9 w-9 rounded-full bg-muted/80 group-hover:bg-primary/15 group-hover:text-primary flex items-center justify-center transition-colors">
                {isCreatingVolume ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
              </div>
              <span className="text-xs font-medium text-foreground/85 leading-tight">
                Add {activePrefix} {nextOrderNumber}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
