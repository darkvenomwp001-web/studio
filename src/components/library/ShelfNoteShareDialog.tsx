'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { addDoc, collection, doc, getDoc, getDocs, limit, query, setDoc, updateDoc, where, serverTimestamp, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { CANONICAL_APP_ORIGIN } from '@/lib/app-version';
import type { ShelfNote, User } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import BookCoverImage from '@/components/shared/BookCoverImage';
import { cn } from '@/lib/utils';
import {
  SHELF_STATUS_GRADIENTS,
  buildCanonicalReviewPath,
  buildCanonicalReviewUrl,
  buildDefaultReviewSlug,
  buildFeedCaptionPreset,
  buildSharedShelfNoteSnapshot,
  buildStatusCardExcerpt,
  formatShelfRatingNumber,
  getReadingStateLabel,
  sanitizeReviewSlug,
  type FeedCaptionPreset,
} from '@/lib/shelf-notes';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Lock,
  RotateCcw,
  Send,
  Sparkles,
  Star,
} from 'lucide-react';

export type ShelfShareMode = 'feed' | 'status' | 'link';

interface ShelfNoteShareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode: ShelfShareMode;
  note: ShelfNote | null;
  user: User | null;
  isOffline: boolean;
  onPublicReviewLinked?: (storyId: string, reviewPostId: string, reviewSlug?: string) => void;
}

const CAPTION_PRESETS: Array<{ id: FeedCaptionPreset; label: string }> = [
  { id: 'clean', label: 'Clean Hook' },
  { id: 'quote', label: 'Quote' },
  { id: 'verdict', label: 'Verdict' },
];

export default function ShelfNoteShareDialog({
  open,
  onOpenChange,
  initialMode,
  note,
  user,
  isOffline,
  onPublicReviewLinked,
}: ShelfNoteShareDialogProps) {
  const { toast } = useToast();
  const { showIsland } = useDynamicIsland();
  const { aspectRatioCss } = useHomepageDisplay();

  const [mode, setMode] = useState<ShelfShareMode>(initialMode);
  const [captionPreset, setCaptionPreset] = useState<FeedCaptionPreset>('clean');
  const [feedCaption, setFeedCaption] = useState('');
  const [includeDirectLinkInText, setIncludeDirectLinkInText] = useState(true);
  const [hideSpoilers, setHideSpoilers] = useState(false);

  const [statusExcerpt, setStatusExcerpt] = useState('');
  const [statusGradient, setStatusGradient] = useState<string>(SHELF_STATUS_GRADIENTS[0].className);
  const [statusVisibility, setStatusVisibility] = useState<'public' | 'close-friends'>('public');

  const [publishedLinkId, setPublishedLinkId] = useState<string | null>(null);
  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);
  const [customSlugInput, setCustomSlugInput] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [isGeneratingLink, setIsGeneratingLink] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const sanitizedSlug = useMemo(() => sanitizeReviewSlug(customSlugInput), [customSlugInput]);

  const activeSlugOrId = useMemo(() => {
    if (sanitizedSlug) return sanitizedSlug;
    if (publishedSlug) return publishedSlug;
    if (note?.publicReviewSlug) return note.publicReviewSlug;
    if (note) return buildDefaultReviewSlug(note.storyTitle, user?.username);
    return publishedLinkId || note?.publicReviewPostId || 'review';
  }, [sanitizedSlug, publishedSlug, note, user?.username, publishedLinkId]);

  const previewUrlForDisplay = useMemo(
    () => buildCanonicalReviewUrl(activeSlugOrId),
    [activeSlugOrId]
  );

  const openPreviewPath = useMemo(() => {
    const target = publishedSlug || note?.publicReviewSlug || publishedLinkId || note?.publicReviewPostId;
    return target ? buildCanonicalReviewPath(target) : null;
  }, [publishedSlug, note?.publicReviewSlug, publishedLinkId, note?.publicReviewPostId]);

  useEffect(() => {
    if (!open || !note) return;
    setMode(initialMode);
    setCaptionPreset('clean');
    setHideSpoilers(Boolean(note.containsSpoilers));
    setIncludeDirectLinkInText(true);
    setFeedCaption(buildFeedCaptionPreset(note, 'clean'));
    setStatusExcerpt(buildStatusCardExcerpt(note));
    setStatusGradient(SHELF_STATUS_GRADIENTS[0].className);
    setStatusVisibility('public');
    setPublishedLinkId(note.publicReviewPostId || null);
    setPublishedSlug(note.publicReviewSlug || null);
    setCustomSlugInput(note.publicReviewSlug || buildDefaultReviewSlug(note.storyTitle, user?.username));
    setCopiedLink(false);
  }, [open, initialMode, note, user?.username]);

  if (!note) return null;

  const statusLabel = getReadingStateLabel(note.readingState);
  const moods = note.moods && note.moods.length > 0 ? note.moods : note.mood ? [note.mood] : [];
  const defaultSlugForNote = buildDefaultReviewSlug(note.storyTitle, user?.username);
  const canonicalHostLabel = CANONICAL_APP_ORIGIN.replace(/^https?:\/\//, '');

  const handleApplyPreset = (preset: FeedCaptionPreset) => {
    setCaptionPreset(preset);
    setFeedCaption(buildFeedCaptionPreset(note, preset));
  };

  const resolveUniqueReviewSlug = async (desiredRaw: string, ownPostId: string): Promise<string> => {
    const base = sanitizeReviewSlug(desiredRaw) || defaultSlugForNote;
    if (!db) return base;
    try {
      const snap = await getDocs(
        query(collection(db, 'feedPosts'), where('reviewSlug', '==', base), limit(5))
      );
      const conflict = snap.docs.some((d) => d.id !== ownPostId);
      if (!conflict) return base;
      const suffix = ownPostId.slice(-4).toLowerCase().replace(/[^a-z0-9]/g, 'x') || Math.random().toString(36).slice(2, 6);
      return sanitizeReviewSlug(`${base.slice(0, 42)}-${suffix}`);
    } catch {
      return base;
    }
  };

  const ensurePublicReviewLink = async (hideInFeed: boolean): Promise<{ id: string; slug: string; path: string; fullUrl: string } | null> => {
    if (!user || !db) {
      toast({
        title: 'Sign in required',
        description: 'Sign in to create a public review preview link.',
        variant: 'destructive',
      });
      return null;
    }
    if (isOffline) {
      toast({
        title: 'You are offline',
        description: 'Reconnect to publish a shareable review link.',
        variant: 'destructive',
      });
      return null;
    }

    const existingId = publishedLinkId || note.publicReviewPostId;
    const postRef = existingId ? doc(db, 'feedPosts', existingId) : doc(collection(db, 'feedPosts'));
    const finalSlug = await resolveUniqueReviewSlug(customSlugInput || defaultSlugForNote, postRef.id);
    const path = buildCanonicalReviewPath(finalSlug);
    const fullUrl = buildCanonicalReviewUrl(finalSlug);
    const snapshot = buildSharedShelfNoteSnapshot(note, { overrideSpoilers: hideSpoilers });

    const existingSnap = existingId ? await getDoc(postRef).catch(() => null) : null;

    if (existingSnap && existingSnap.exists()) {
      await updateDoc(postRef, {
        storyId: note.storyId,
        storyTitle: note.storyTitle,
        storyCoverUrl: note.coverImageUrl || '',
        shelfNoteReview: snapshot,
        reviewSlug: finalSlug,
        reviewLinkPath: path,
      });
    } else {
      await setDoc(postRef, {
        author: {
          id: user.id,
          username: user.username,
          displayName: user.displayName || user.username,
          avatarUrl: user.avatarUrl || '',
        },
        content: buildFeedCaptionPreset(note, 'clean', hideInFeed ? undefined : fullUrl).slice(0, 2000),
        type: 'original',
        storyId: note.storyId,
        storyTitle: note.storyTitle,
        storyCoverUrl: note.coverImageUrl || '',
        shelfNoteReview: snapshot,
        reviewSlug: finalSlug,
        reviewLinkPath: path,
        reactionsCount: 0,
        commentsCount: 0,
        repostCount: 0,
        isPinned: false,
        isHidden: hideInFeed,
        timestamp: serverTimestamp(),
      });
    }

    setPublishedLinkId(postRef.id);
    setPublishedSlug(finalSlug);
    setCustomSlugInput(finalSlug);
    onPublicReviewLinked?.(note.storyId, postRef.id, finalSlug);
    return { id: postRef.id, slug: finalSlug, path, fullUrl };
  };

  const handleGenerateAndCopyLink = async () => {
    setIsGeneratingLink(true);
    try {
      const created = await ensurePublicReviewLink(true);
      if (!created) return;
      try {
        await navigator.clipboard.writeText(created.fullUrl);
        setCopiedLink(true);
        showIsland({ title: 'Custom review link copied', type: 'success' });
        toast({
          title: 'Custom review link ready',
          description: created.fullUrl,
        });
        setTimeout(() => setCopiedLink(false), 2500);
      } catch {
        toast({
          title: 'Link created',
          description: created.fullUrl,
        });
      }
    } catch {
      toast({
        title: 'Could not create link',
        description: 'Please check your connection and try again.',
        variant: 'destructive',
      });
    } finally {
      setIsGeneratingLink(false);
    }
  };

  const handlePublishFeed = async () => {
    if (!user || !db) {
      toast({ title: 'Sign in required', variant: 'destructive' });
      return;
    }
    if (isOffline) {
      toast({ title: 'You are offline', description: 'Reconnect to post to Feed.', variant: 'destructive' });
      return;
    }

    setIsPublishing(true);
    try {
      const postRef = doc(collection(db, 'feedPosts'));
      const finalSlug = await resolveUniqueReviewSlug(customSlugInput || defaultSlugForNote, postRef.id);
      const reviewPath = buildCanonicalReviewPath(finalSlug);
      const fullUrl = buildCanonicalReviewUrl(finalSlug);
      const snapshot = buildSharedShelfNoteSnapshot(note, { overrideSpoilers: hideSpoilers });

      let finalContent = feedCaption.trim();
      if (includeDirectLinkInText && !finalContent.includes('/reviews/')) {
        finalContent = finalContent ? `${finalContent}\n\n${fullUrl}` : fullUrl;
      }

      await setDoc(postRef, {
        author: {
          id: user.id,
          username: user.username,
          displayName: user.displayName || user.username,
          avatarUrl: user.avatarUrl || '',
        },
        content: finalContent.slice(0, 2000),
        type: 'original',
        storyId: note.storyId,
        storyTitle: note.storyTitle,
        storyCoverUrl: note.coverImageUrl || '',
        shelfNoteReview: snapshot,
        reviewSlug: finalSlug,
        reviewLinkPath: reviewPath,
        reactionsCount: 0,
        commentsCount: 0,
        repostCount: 0,
        isPinned: false,
        isHidden: false,
        timestamp: serverTimestamp(),
      });

      setPublishedLinkId(postRef.id);
      setPublishedSlug(finalSlug);
      setCustomSlugInput(finalSlug);
      onPublicReviewLinked?.(note.storyId, postRef.id, finalSlug);
      showIsland({ title: 'Review posted to Feed', type: 'success', image: user.avatarUrl });
      toast({
        title: 'Shared to Feed',
        description: `Linked at ${fullUrl}`,
      });
      onOpenChange(false);
    } catch {
      toast({
        title: 'Could not post to Feed',
        description: 'Please check your connection and try again.',
        variant: 'destructive',
      });
    } finally {
      setIsPublishing(false);
    }
  };

  const handlePublishStatus = async () => {
    if (!user || !db) {
      toast({ title: 'Sign in required', variant: 'destructive' });
      return;
    }
    if (isOffline) {
      toast({ title: 'You are offline', description: 'Reconnect to post to Status.', variant: 'destructive' });
      return;
    }

    setIsPublishing(true);
    try {
      // Ensure a public preview link exists so tapping the Status opens the full review page
      let targetPath = `/stories/${encodeURIComponent(note.storyId)}`;
      const existingTarget = publishedSlug || note.publicReviewSlug || publishedLinkId || note.publicReviewPostId;
      if (existingTarget) {
        targetPath = buildCanonicalReviewPath(existingTarget);
      } else {
        const created = await ensurePublicReviewLink(true).catch(() => null);
        if (created) targetPath = created.path;
      }

      const snapshot = buildSharedShelfNoteSnapshot(note, { overrideSpoilers: hideSpoilers });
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
        visibility: statusVisibility,
        storyId: note.storyId,
        shelfNoteReview: snapshot,
        reviewLinkPath: targetPath,
        note: statusExcerpt.trim().slice(0, 260),
        backgroundStyle: statusGradient,
        mentions: [],
        stickers: [],
        collageLayout: 'single',
      });

      showIsland({ title: 'Review posted to Status', type: 'success', image: user.avatarUrl });
      toast({
        title: 'Shared to Status Updates',
        description: 'Live for 24 hours with a direct link to your full review.',
      });
      onOpenChange(false);
    } catch {
      toast({
        title: 'Could not post to Status',
        description: 'Please check your connection and try again.',
        variant: 'destructive',
      });
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[88dvh] p-0 gap-0 rounded-3xl overflow-hidden flex flex-col border-border/60 bg-background/95 backdrop-blur-2xl">
        {/* Compact Header + Mode Switcher */}
        <div className="shrink-0 px-5 pt-5 pb-3 border-b border-border/50 space-y-3">
          <DialogHeader className="text-left space-y-0.5 pr-7">
            <DialogTitle className="font-headline text-lg font-bold">Share Book Review</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground truncate">
              {note.storyTitle} · {formatShelfRatingNumber(note.rating)}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-muted/60 border border-border/40">
            {(
              [
                { id: 'feed', label: 'Post to Feed', icon: Send },
                { id: 'status', label: 'Post to Status', icon: Sparkles },
                { id: 'link', label: 'Direct Link', icon: Link2 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={cn(
                    'h-9 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all',
                    active
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
          {mode === 'feed' && (
            <>
              {/* Live Book Cover Feed Card Preview */}
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Feed card preview</p>
                <div className="rounded-2xl border border-border/60 bg-card/80 p-3.5 flex gap-3.5 items-start shadow-sm">
                  <div
                    style={{ aspectRatio: aspectRatioCss }}
                    className="w-16 sm:w-[72px] rounded-xl overflow-hidden bg-muted shrink-0 border border-border/40 shadow-sm"
                  >
                    <BookCoverImage src={note.coverImageUrl} alt={note.storyTitle} iconClassName="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1.5 flex-wrap">
                      <span>Book Review</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-0.5 text-foreground font-semibold tabular-nums">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                        {formatShelfRatingNumber(note.rating)}
                      </span>
                      {statusLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{statusLabel}</span>
                        </>
                      )}
                    </p>
                    <p className="font-headline font-bold text-sm sm:text-base text-foreground leading-snug line-clamp-1">
                      {note.storyTitle}
                    </p>
                    <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                      {hideSpoilers
                        ? note.headline || 'Spoiler review · Tap to reveal full thoughts'
                        : note.headline || note.favoriteLine || note.note || 'Read the full review preview.'}
                    </p>
                    <div className="pt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary">
                      <span>Read full review</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Clean Format Presets */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="feed-share-caption" className="text-xs font-semibold text-foreground">
                    Post caption
                  </Label>
                  <div className="flex items-center gap-1">
                    {CAPTION_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleApplyPreset(p.id)}
                        className={cn(
                          'h-7 px-2.5 rounded-lg text-[11px] font-medium transition-colors',
                          captionPreset === p.id
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted/60 text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
                <Textarea
                  id="feed-share-caption"
                  value={feedCaption}
                  onChange={(e) => setFeedCaption(e.target.value)}
                  rows={4}
                  maxLength={1800}
                  placeholder="Share a quick thought about why you're posting this review..."
                  className="rounded-xl text-sm resize-none leading-relaxed"
                />
              </div>

              {/* Customized Website Link Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="feed-custom-slug" className="text-xs font-semibold text-foreground">
                    Custom review link
                  </Label>
                  <button
                    type="button"
                    onClick={() => setCustomSlugInput(defaultSlugForNote)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset</span>
                  </button>
                </div>
                <div className="flex items-center rounded-xl border border-border/60 bg-muted/35 overflow-hidden focus-within:ring-2 focus-within:ring-primary/25 focus-within:border-primary/50">
                  <span className="pl-3 pr-0.5 text-[11px] sm:text-xs font-mono text-muted-foreground whitespace-nowrap shrink-0">
                    {canonicalHostLabel}/reviews/
                  </span>
                  <Input
                    id="feed-custom-slug"
                    value={customSlugInput}
                    onChange={(e) => setCustomSlugInput(e.target.value)}
                    placeholder={defaultSlugForNote}
                    maxLength={48}
                    className="h-10 border-0 bg-transparent px-0.5 pr-3 text-xs font-mono focus-visible:ring-0"
                  />
                </div>
              </div>

              {/* Toggles */}
              <div className="rounded-2xl border border-border/50 bg-muted/25 divide-y divide-border/40">
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Label htmlFor="include-review-link" className="text-xs font-semibold text-foreground">
                      Include direct review link in text
                    </Label>
                    <p className="text-[11px] text-muted-foreground truncate">
                      Adds a clickable link straight to the public review page
                    </p>
                  </div>
                  <Switch
                    id="include-review-link"
                    checked={includeDirectLinkInText}
                    onCheckedChange={setIncludeDirectLinkInText}
                  />
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Label htmlFor="share-hide-spoilers" className="text-xs font-semibold text-foreground">
                      Mark as spoilers
                    </Label>
                    <p className="text-[11px] text-muted-foreground truncate">
                      Masks the review body until readers tap to reveal
                    </p>
                  </div>
                  <Switch
                    id="share-hide-spoilers"
                    checked={hideSpoilers}
                    onCheckedChange={setHideSpoilers}
                  />
                </div>
              </div>
            </>
          )}

          {mode === 'status' && (
            <>
              {/* Live Editorial Book Review Status Card Preview */}
              <div className="flex justify-center">
                <div
                  className={cn(
                    'w-full max-w-[270px] rounded-3xl p-5 text-white shadow-xl flex flex-col items-center text-center gap-3.5 border border-white/15',
                    statusGradient
                  )}
                >
                  <div
                    style={{ aspectRatio: aspectRatioCss }}
                    className="w-24 rounded-xl overflow-hidden bg-white/10 shadow-2xl border border-white/25"
                  >
                    <BookCoverImage
                      src={note.coverImageUrl}
                      alt={note.storyTitle}
                      iconClassName="h-6 w-6 text-white/70"
                    />
                  </div>

                  <div className="space-y-1 w-full">
                    <p className="text-[11px] font-medium text-white/75 truncate">
                      {note.storyTitle}
                    </p>
                    <div className="inline-flex items-center justify-center gap-1">
                      {[1, 2, 3, 4, 5].map((n) => {
                        const isFull = note.rating >= n;
                        const isHalf = !isFull && note.rating >= n - 0.5;
                        return (
                          <Star
                            key={n}
                            className={cn(
                              'h-4 w-4',
                              isFull
                                ? 'fill-amber-300 text-amber-300'
                                : isHalf
                                ? 'fill-amber-300/55 text-amber-300'
                                : 'text-white/25'
                            )}
                          />
                        );
                      })}
                      <span className="ml-1 text-xs font-bold tabular-nums text-white">
                        {formatShelfRatingNumber(note.rating)}
                      </span>
                    </div>
                    {moods.length > 0 && (
                      <p className="text-[11px] text-white/70 truncate">{moods.slice(0, 2).join(' · ')}</p>
                    )}
                  </div>

                  {statusExcerpt.trim() && (
                    <p className="text-xs sm:text-sm font-serif italic text-white/95 leading-relaxed line-clamp-4 px-1">
                      &ldquo;{statusExcerpt.trim()}&rdquo;
                    </p>
                  )}

                  <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-3.5 py-1.5 text-[11px] font-semibold text-white">
                    <span>Read full review</span>
                    <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
              </div>

              {/* Gradient Picker & Visibility */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {SHELF_STATUS_GRADIENTS.map((g) => (
                    <button
                      key={g.label}
                      type="button"
                      onClick={() => setStatusGradient(g.className)}
                      aria-label={g.label}
                      className={cn(
                        'h-8 w-8 rounded-full transition-transform border border-white/20',
                        g.className,
                        statusGradient === g.className &&
                          'ring-2 ring-primary ring-offset-2 ring-offset-background scale-105'
                      )}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setStatusVisibility((v) => (v === 'public' ? 'close-friends' : 'public'))
                  }
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold border border-border/60 text-foreground hover:bg-muted/60 transition-colors"
                >
                  {statusVisibility === 'public' ? (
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

              {/* Short Highlight Line */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="status-excerpt-input" className="text-xs font-semibold text-foreground">
                    Quote or highlight on card
                  </Label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {statusExcerpt.length}/200
                  </span>
                </div>
                <Textarea
                  id="status-excerpt-input"
                  value={statusExcerpt}
                  onChange={(e) => setStatusExcerpt(e.target.value)}
                  maxLength={200}
                  rows={2}
                  placeholder="Pick a memorable quote or short takeaway..."
                  className="rounded-xl text-sm resize-none"
                />
              </div>
            </>
          )}

          {mode === 'link' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-border/60 bg-card/70 p-4 flex items-center gap-3.5">
                <div
                  style={{ aspectRatio: aspectRatioCss }}
                  className="w-14 rounded-lg overflow-hidden bg-muted shrink-0 border border-border/40"
                >
                  <BookCoverImage src={note.coverImageUrl} alt={note.storyTitle} iconClassName="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-headline font-bold text-sm text-foreground truncate">
                    {note.storyTitle}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {formatShelfRatingNumber(note.rating)}
                    {statusLabel ? ` · ${statusLabel}` : ''}
                    {hideSpoilers ? ' · Spoiler guard on' : ''}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="direct-custom-slug" className="text-xs font-semibold text-foreground">
                    Customize your review link
                  </Label>
                  <button
                    type="button"
                    onClick={() => setCustomSlugInput(defaultSlugForNote)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset</span>
                  </button>
                </div>

                <p className="text-xs text-muted-foreground leading-relaxed">
                  Always uses your custom website domain ({canonicalHostLabel}) — never a preview or testing URL.
                </p>

                <div className="flex items-center rounded-xl border border-border/60 bg-background overflow-hidden focus-within:ring-2 focus-within:ring-primary/25 focus-within:border-primary/50">
                  <span className="pl-3 pr-0.5 text-[11px] sm:text-xs font-mono text-muted-foreground whitespace-nowrap shrink-0">
                    {canonicalHostLabel}/reviews/
                  </span>
                  <Input
                    id="direct-custom-slug"
                    value={customSlugInput}
                    onChange={(e) => setCustomSlugInput(e.target.value)}
                    placeholder={defaultSlugForNote}
                    maxLength={48}
                    className="h-11 border-0 bg-transparent px-0.5 pr-3 text-xs sm:text-sm font-mono focus-visible:ring-0"
                  />
                </div>

                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-muted/40 border border-border/60">
                  <Link2 className="h-4 w-4 text-primary shrink-0 ml-1" />
                  <span className="text-xs text-foreground truncate flex-1 font-mono">
                    {previewUrlForDisplay}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Lowercase letters, numbers, and hyphens only. Spaces convert automatically.
                </p>
              </div>

              <div className="rounded-2xl border border-border/50 bg-muted/25 px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <Label htmlFor="link-hide-spoilers" className="text-xs font-semibold text-foreground">
                    Mask spoilers on preview page
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Readers tap Reveal before seeing the full review
                  </p>
                </div>
                <Switch
                  id="link-hide-spoilers"
                  checked={hideSpoilers}
                  onCheckedChange={setHideSpoilers}
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <Button
                  type="button"
                  onClick={handleGenerateAndCopyLink}
                  disabled={isGeneratingLink}
                  className="h-11 flex-1 rounded-xl gap-2 font-semibold"
                >
                  {isGeneratingLink ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : copiedLink ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  <span>
                    {copiedLink
                      ? 'Copied Link'
                      : publishedLinkId || note.publicReviewPostId
                      ? 'Save & Copy Custom Link'
                      : 'Create & Copy Link'}
                  </span>
                </Button>

                {openPreviewPath && (
                  <Link
                    href={openPreviewPath}
                    onClick={() => onOpenChange(false)}
                    className="sm:w-auto"
                  >
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 w-full rounded-xl gap-1.5 font-semibold"
                    >
                      <ExternalLink className="h-4 w-4" />
                      <span>Open Preview</span>
                    </Button>
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 px-5 py-3.5 border-t border-border/50 bg-background/95 flex items-center justify-end gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="h-10 px-4 rounded-xl text-sm font-medium"
          >
            Close
          </Button>

          {mode === 'feed' && (
            <Button
              type="button"
              onClick={handlePublishFeed}
              disabled={isPublishing}
              className="h-10 px-5 rounded-xl text-sm font-semibold gap-1.5"
            >
              {isPublishing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              <span>Post to Feed</span>
            </Button>
          )}

          {mode === 'status' && (
            <Button
              type="button"
              onClick={handlePublishStatus}
              disabled={isPublishing}
              className="h-10 px-5 rounded-xl text-sm font-semibold gap-1.5"
            >
              {isPublishing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>Post Status</span>
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
