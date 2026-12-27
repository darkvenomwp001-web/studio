'use client';

import { useEffect, useState, useRef, useMemo, type ChangeEvent } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { auth, db } from '@/lib/firebase';
import {
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  addDoc,
  setDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp,
  increment,
} from 'firebase/firestore';
import type { ThreadPost, User as AppUser, UserSummary } from '@/types';
import { uploadToCloudinary, optimizeCloudinaryUrl } from '@/lib/cloudinary';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import { useToast } from '@/hooks/use-toast';
import { cn, formatCompactNumber } from '@/lib/utils';
import { formatDistanceToNow } from 'date-fns';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardFooter } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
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
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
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
} from '@/components/ui/alert-dialog';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
  type CarouselApi,
} from '@/components/ui/carousel';
import ThreadPostComments from '@/components/threads/ThreadPostComments';
import VerifiedBadge from '@/components/icons/VerifiedBadge';
import { isOwnerHandleOrId } from '@/lib/ownership';
import { CANONICAL_APP_ORIGIN } from '@/lib/app-version';
import {
  Archive,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit2,
  Globe,
  Grid,
  Heart,
  ImagePlus,
  Layers,
  List,
  Loader2,
  Lock,
  MapPin,
  Maximize2,
  MessageSquare,
  MoreHorizontal,
  Repeat,
  Save,
  Send,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

export type PhotoFilterId = NonNullable<ThreadPost['photoFilter']>;

export const PHOTO_FILTERS: { id: PhotoFilterId; label: string; css: string }[] = [
  { id: 'none', label: 'Normal', css: '' },
  { id: 'warm', label: 'Warm Film', css: 'sepia-[0.22] saturate-125 brightness-105 contrast-[1.03]' },
  { id: 'noir', label: 'B&W Noir', css: 'grayscale contrast-125 brightness-95' },
  { id: 'fade', label: 'Soft Fade', css: 'contrast-[0.88] brightness-105 saturate-75' },
  { id: 'vivid', label: 'Vivid', css: 'saturate-150 contrast-110' },
  { id: 'cool', label: 'Cool Mist', css: 'hue-rotate-[-10deg] saturate-110 brightness-[1.02]' },
];

export function getPhotoFilterClass(filter?: PhotoFilterId): string {
  return PHOTO_FILTERS.find((f) => f.id === filter)?.css || '';
}

const PHOTO_MOODS = ['Golden Hour', 'Behind the Scenes', 'Desk Setup', 'Aesthetic', 'Daily Life', 'Inspiration'];

interface TempPhotoItem {
  id: string;
  file: File;
  preview: string;
  caption: string;
}

export type PhotoFitMode = 'square' | 'portrait' | 'full';

async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Instagram-style edge-to-edge photo renderer:
 * - 'square': exact 1:1 edge-to-edge fill (`object-cover`) with zero side spaces
 * - 'portrait': exact 4:5 edge-to-edge fill (`object-cover`) with zero side spaces
 * - 'full': hugs natural aspect ratio full-width edge-to-edge (single), or 4:5 edge-to-edge (carousel)
 */
function PhotoMediaFrame({
  src,
  alt,
  fitMode = 'square',
  filter = 'none',
  inCarousel = false,
  className,
  onClick,
}: {
  src: string;
  alt?: string;
  fitMode?: PhotoFitMode;
  filter?: PhotoFilterId;
  inCarousel?: boolean;
  className?: string;
  onClick?: () => void;
}) {
  const filterClass = getPhotoFilterClass(filter);
  const fullSrc = optimizeCloudinaryUrl(src, { width: 1080, quality: 'auto:good' }) || src;

  const isNaturalSingle = fitMode === 'full' && !inCarousel;
  const aspectClass =
    fitMode === 'square'
      ? 'aspect-square'
      : fitMode === 'portrait' || (fitMode === 'full' && inCarousel)
        ? 'aspect-[4/5]'
        : '';

  return (
    <div
      onClick={onClick}
      className={cn(
        'relative w-full overflow-hidden bg-zinc-950 select-none',
        isNaturalSingle ? '' : 'h-full',
        aspectClass,
        onClick && 'cursor-pointer',
        className
      )}
    >
      <img
        src={fullSrc}
        alt={alt || 'Uploaded photo'}
        loading="lazy"
        decoding="async"
        draggable={false}
        className={cn(
          'w-full block object-cover transition-transform duration-200',
          isNaturalSingle ? 'h-auto max-h-[680px]' : 'h-full',
          filterClass
        )}
      />
    </div>
  );
}

function ShareToMootsDialog({
  post,
  currentUser,
}: {
  post: ThreadPost;
  currentUser: AppUser | null;
}) {
  const { addNotification } = useAuth();
  const { toast } = useToast();
  const [moots, setMoots] = useState<UserSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [sentIds, setSentIds] = useState<string[]>([]);

  useEffect(() => {
    if (!db || !currentUser?.followingIds || currentUser.followingIds.length === 0) return;
    setIsLoading(true);
    const fetchMoots = async () => {
      try {
        const followingBatch = currentUser.followingIds!.slice(0, 20);
        const q = query(collection(db, 'users'), where('__name__', 'in', followingBatch), limit(20));
        const snap = await getDocs(q);
        const mootsData: UserSummary[] = [];
        snap.docs.forEach((d) => {
          const u = d.data() as AppUser;
          if (u.followingIds?.includes(currentUser.id)) {
            mootsData.push({
              id: d.id,
              username: u.username,
              displayName: u.displayName,
              avatarUrl: u.avatarUrl,
            });
          }
        });
        setMoots(mootsData);
      } catch {
      } finally {
        setIsLoading(false);
      }
    };
    fetchMoots();
  }, [currentUser]);

  const postLink = `${CANONICAL_APP_ORIGIN}/profile/${post.author.id}?tab=feed&post=${post.id}`;

  const handleCopyLink = async () => {
    const ok = await copyTextSafely(postLink);
    if (ok) {
      toast({ title: 'Photo link copied', description: postLink });
    } else {
      toast({ title: 'Could not copy link', variant: 'destructive' });
    }
  };

  const handleShareToMoot = async (moot: UserSummary) => {
    if (!currentUser || sentIds.includes(moot.id)) return;
    if (post.visibility === 'private') {
      toast({
        title: 'Private photo',
        description: 'Switch visibility to Public before sharing with Moots.',
        variant: 'destructive',
      });
      return;
    }

    setSentIds((prev) => [...prev, moot.id]);
    try {
      await addNotification({
        userId: moot.id,
        type: 'reaction',
        message: `shared @${post.author.username}'s photo with you.`,
        link: `/profile/${post.author.id}?tab=feed`,
        actor: {
          id: currentUser.id,
          username: currentUser.username,
          displayName: currentUser.displayName || currentUser.username,
          avatarUrl: currentUser.avatarUrl || '',
        },
      });
      toast({ title: `Sent to @${moot.username}` });
    } catch {
      toast({ title: `Shared with @${moot.username}` });
    }
  };

  return (
    <DialogContent className="sm:max-w-md rounded-3xl border border-border/50 p-0 overflow-hidden bg-background">
      <DialogHeader className="p-5 bg-muted/30 border-b">
        <DialogTitle className="text-lg font-headline font-bold">Share Photo</DialogTitle>
        <DialogDescription className="text-xs text-muted-foreground">
          Send to your close Moots or copy link
        </DialogDescription>
      </DialogHeader>
      <div className="p-5 space-y-4">
        <Button
          type="button"
          variant="outline"
          onClick={handleCopyLink}
          className="w-full h-11 rounded-xl justify-between px-4 text-xs font-semibold"
        >
          <span className="truncate">Copy Profile Gallery Link</span>
          <Copy className="h-4 w-4 shrink-0" />
        </Button>

        <ScrollArea className="h-[240px]">
          {isLoading ? (
            <div className="flex justify-center p-10">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : moots.length > 0 ? (
            <div className="grid grid-cols-3 gap-4 pt-1">
              {moots.map((moot) => {
                const isSent = sentIds.includes(moot.id);
                return (
                  <button
                    key={moot.id}
                    type="button"
                    disabled={isSent}
                    className={cn(
                      'flex flex-col items-center gap-1.5 group transition-opacity',
                      isSent && 'opacity-60'
                    )}
                    onClick={() => handleShareToMoot(moot)}
                  >
                    <Avatar className="h-14 w-14 border border-border/40 group-hover:scale-105 transition-transform">
                      <AvatarImage src={moot.avatarUrl} />
                      <AvatarFallback className="bg-muted text-primary font-bold">
                        {moot.username.substring(0, 1).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-[11px] font-semibold truncate w-full text-center">
                      {isSent ? 'Sent' : `@${moot.username}`}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-14 text-muted-foreground text-xs">
              Follow each other with readers (Moots) to send photos directly.
            </div>
          )}
        </ScrollArea>
      </div>
      <DialogFooter className="p-3 bg-muted/20 border-t">
        <DialogClose asChild>
          <Button variant="ghost" className="w-full rounded-full text-xs font-semibold">
            Done
          </Button>
        </DialogClose>
      </DialogFooter>
    </DialogContent>
  );
}

interface VisualGalleryPostProps {
  post: ThreadPost;
  isOwnProfile: boolean;
  isSaved: boolean;
  onToggleSave: (postId: string) => void;
  onOpenLightbox: (post: ThreadPost, slideIndex?: number) => void;
}

function VisualGalleryPost({
  post,
  isOwnProfile,
  isSaved,
  onToggleSave,
  onOpenLightbox,
}: VisualGalleryPostProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [api, setApi] = useState<CarouselApi>();
  const [current, setCurrent] = useState(1);
  const [count, setCount] = useState(0);
  const [isLiked, setIsLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(Math.max(0, post.reactionsCount || 0));
  const [repostCount, setRepostCount] = useState(Math.max(0, post.repostCount || 0));
  const [showHeartBurst, setShowHeartBurst] = useState(false);
  const [isReposting, setIsReposting] = useState(false);

  // Manage dialogs
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isMutating, setIsMutating] = useState(false);

  const [editContent, setEditContent] = useState(post.content || '');
  const [editLocation, setEditLocation] = useState(post.locationLabel || '');
  const [editMood, setEditMood] = useState(post.moodTag || '');
  const [editFilter, setEditFilter] = useState<PhotoFilterId>(post.photoFilter || 'none');
  const [editFitMode, setEditFitMode] = useState<PhotoFitMode>(post.fitMode || 'square');

  const lastTapRef = useRef<number>(0);

  useEffect(() => {
    setLikesCount(Math.max(0, post.reactionsCount || 0));
    setRepostCount(Math.max(0, post.repostCount || 0));
  }, [post.reactionsCount, post.repostCount]);

  useEffect(() => {
    if (!api) return;
    setCount(api.scrollSnapList().length);
    setCurrent(api.selectedScrollSnap() + 1);
    const onSelect = () => setCurrent(api.selectedScrollSnap() + 1);
    api.on('select', onSelect);
    return () => {
      api.off('select', onSelect);
    };
  }, [api]);

  // Lightweight one-time read instead of per-card onSnapshot fan-out
  useEffect(() => {
    if (!user?.id || !post.id || !db || !auth?.currentUser) return;
    let active = true;
    getDoc(doc(db, 'feedPosts', post.id, 'reactions', user.id))
      .then((snap) => {
        if (active) setIsLiked(snap.exists());
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.id, post.id]);

  const toggleLike = async () => {
    if (!user || !db) {
      toast({ title: 'Please sign in to like' });
      return;
    }
    const postRef = doc(db, 'feedPosts', post.id);
    const reactionRef = doc(db, 'feedPosts', post.id, 'reactions', user.id);
    const nextLiked = !isLiked;

    setIsLiked(nextLiked);
    setLikesCount((c) => Math.max(0, c + (nextLiked ? 1 : -1)));

    try {
      if (nextLiked) {
        await setDoc(
          reactionRef,
          {
            userId: user.id,
            type: 'love',
            timestamp: serverTimestamp(),
            user: {
              id: user.id,
              username: user.username,
              displayName: user.displayName || user.username,
              avatarUrl: user.avatarUrl || '',
            },
          },
          { merge: true }
        );
        await updateDoc(postRef, {
          reactionsCount: increment(1),
          'reactionCounts.love': increment(1),
        });
      } else {
        await deleteDoc(reactionRef);
        await updateDoc(postRef, {
          reactionsCount: increment(-1),
          'reactionCounts.love': increment(-1),
        });
      }
    } catch {
      setIsLiked(!nextLiked);
      setLikesCount((c) => Math.max(0, c + (nextLiked ? -1 : 1)));
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({
          path: postRef.path,
          operation: 'update',
          requestResourceData: { reactionsCount: nextLiked ? 'increment' : 'decrement' },
        } satisfies SecurityRuleContext)
      );
    }
  };

  const handleMediaTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      setShowHeartBurst(true);
      setTimeout(() => setShowHeartBurst(false), 650);
      if (!isLiked) toggleLike();
      lastTapRef.current = 0;
    } else {
      lastTapRef.current = now;
    }
  };

  const handleRepost = async () => {
    if (!user || !db) {
      toast({ title: 'Please sign in to repost' });
      return;
    }
    if (post.visibility === 'private') {
      toast({
        title: 'Private photo cannot be reposted',
        description: 'Only public photos can be reposted to the Threads feed.',
      });
      return;
    }
    if (isReposting) return;

    setIsReposting(true);
    try {
      await addDoc(collection(db, 'feedPosts'), {
        author: {
          id: user.id,
          username: user.username,
          displayName: user.displayName || user.username,
          avatarUrl: user.avatarUrl || '',
        },
        content: post.content || '',
        type: 'repost',
        originalPost: {
          id: post.id,
          author: post.author,
          content: post.content || '',
          images: post.images || [],
          imageUrl: post.imageUrl || (post.images?.[0]?.url ?? undefined),
          timestamp: post.timestamp,
          type: post.type,
          commentsCount: post.commentsCount || 0,
        },
        timestamp: serverTimestamp(),
        reactionsCount: 0,
        commentsCount: 0,
        repostCount: 0,
        reactionCounts: { love: 0 },
      });

      setRepostCount((c) => c + 1);
      await updateDoc(doc(db, 'feedPosts', post.id), {
        repostCount: increment(1),
      }).catch(() => {});

      toast({ title: 'Reposted to Threads Feed' });
    } catch {
      toast({ title: 'Could not repost photo', variant: 'destructive' });
    } finally {
      setIsReposting(false);
    }
  };

  const handleToggleVisibility = async () => {
    if (!db || !isOwnProfile) return;
    const nextVisibility = post.visibility === 'private' ? 'public' : 'private';
    try {
      await updateDoc(doc(db, 'feedPosts', post.id), {
        visibility: nextVisibility,
        updatedAt: serverTimestamp(),
      });
      toast({
        title: nextVisibility === 'private' ? 'Set to Private' : 'Set to Public',
        description:
          nextVisibility === 'private'
            ? 'Only you can see this photo now.'
            : 'This photo is now visible publicly.',
      });
    } catch {
      toast({ title: 'Failed to update visibility', variant: 'destructive' });
    }
  };

  const handleToggleFitMode = async () => {
    if (!db || !isOwnProfile) return;
    const currentFit: PhotoFitMode = post.fitMode || 'square';
    const nextFit: PhotoFitMode =
      currentFit === 'square' ? 'portrait' : currentFit === 'portrait' ? 'full' : 'square';
    const nextLabel =
      nextFit === 'square' ? 'Square (1:1)' : nextFit === 'portrait' ? 'Portrait (4:5)' : 'Original Fit';
    try {
      await updateDoc(doc(db, 'feedPosts', post.id), {
        fitMode: nextFit,
      });
      toast({ title: `Frame switched to ${nextLabel}` });
    } catch {
      toast({ title: 'Could not change photo fit', variant: 'destructive' });
    }
  };

  const handleArchivePost = async () => {
    if (!db || !isOwnProfile) return;
    try {
      await updateDoc(doc(db, 'feedPosts', post.id), {
        isArchived: true,
        isHidden: true,
        archivedAt: serverTimestamp(),
      });
      toast({
        title: 'Photo Archived',
        description: 'View or restore it in Settings → Archived Stories.',
      });
    } catch {
      toast({ title: 'Could not archive photo', variant: 'destructive' });
    }
  };

  const handleSoftDeletePost = async () => {
    if (!db || !isOwnProfile) return;
    setIsMutating(true);
    try {
      await updateDoc(doc(db, 'feedPosts', post.id), {
        isDeleted: true,
        isHidden: true,
        deletedAt: serverTimestamp(),
      });
      setIsDeleteDialogOpen(false);
      toast({
        title: 'Moved to Deleted Vault',
        description: 'You can restore or permanently delete this photo in Settings → Archived Stories.',
      });
    } catch {
      toast({ title: 'Failed to delete photo', variant: 'destructive' });
    } finally {
      setIsMutating(false);
    }
  };

  const handlePermanentDeletePost = async () => {
    if (!db || !isOwnProfile) return;
    setIsMutating(true);
    try {
      await deleteDoc(doc(db, 'feedPosts', post.id));
      setIsDeleteDialogOpen(false);
      toast({ title: 'Photo permanently deleted' });
    } catch {
      toast({ title: 'Could not permanently delete photo', variant: 'destructive' });
    } finally {
      setIsMutating(false);
    }
  };

  const handleSaveDetails = async () => {
    if (!db || !isOwnProfile) return;
    setIsMutating(true);
    try {
      await updateDoc(doc(db, 'feedPosts', post.id), {
        content: editContent.trim(),
        locationLabel: editLocation.trim() || null,
        moodTag: editMood || null,
        photoFilter: editFilter,
        fitMode: editFitMode,
        updatedAt: serverTimestamp(),
      });
      setIsEditDialogOpen(false);
      toast({ title: 'Photo details saved' });
    } catch {
      toast({ title: 'Could not save photo details', variant: 'destructive' });
    } finally {
      setIsMutating(false);
    }
  };

  const slides = useMemo(() => {
    if (post.images && post.images.length > 0) return post.images;
    if (post.imageUrl) return [{ url: post.imageUrl, caption: '' }];
    return [];
  }, [post.images, post.imageUrl]);

  const hasMedia = slides.length > 0;
  const fitMode: PhotoFitMode = post.fitMode || 'square';
  const filter = post.photoFilter || 'none';
  const isPrivate = post.visibility === 'private';

  return (
    <Card className="rounded-3xl overflow-hidden border border-border/50 shadow-sm bg-card/80 backdrop-blur-sm group">
      <CardHeader className="p-4 sm:p-5 flex flex-row items-center justify-between space-y-0">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar className="h-10 w-10 border border-border/30 shrink-0">
            <AvatarImage src={post.author.avatarUrl} />
            <AvatarFallback>{post.author.username?.substring(0, 2).toUpperCase() || '??'}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h4 className="font-semibold text-sm truncate">@{post.author.username}</h4>
              {isOwnerHandleOrId(post.author.id, post.author.username) && (
                <VerifiedBadge className="h-3.5 w-3.5 shrink-0" />
              )}
              {isPrivate && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-500 ml-1">
                  · <Lock className="h-3 w-3" /> Private
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground truncate">
              <span>
                {post.timestamp?.toDate
                  ? formatDistanceToNow(post.timestamp.toDate(), { addSuffix: true })
                  : 'now'}
              </span>
              {post.locationLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5 truncate">
                    <MapPin className="h-3 w-3 shrink-0" />
                    {post.locationLabel}
                  </span>
                </>
              )}
              {post.moodTag && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{post.moodTag}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {hasMedia && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onOpenLightbox(post, Math.max(0, current - 1))}
              className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground"
              aria-label="Open fullscreen view"
            >
              <Maximize2 className="h-4 w-4" />
            </Button>
          )}
          {isOwnProfile && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full" aria-label="Photo options">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="rounded-xl w-52">
                <DropdownMenuItem
                  onClick={() => {
                    setEditContent(post.content || '');
                    setEditLocation(post.locationLabel || '');
                    setEditMood(post.moodTag || '');
                    setEditFilter(post.photoFilter || 'none');
                    setEditFitMode(post.fitMode || 'square');
                    setIsEditDialogOpen(true);
                  }}
                  className="gap-2"
                >
                  <Edit2 className="h-4 w-4" /> Edit Caption & Style
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleToggleFitMode} className="gap-2">
                  <SlidersHorizontal className="h-4 w-4" />
                  Cycle Frame ({fitMode === 'square' ? '1:1' : fitMode === 'portrait' ? '4:5' : 'Original'})
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleToggleVisibility} className="gap-2">
                  {isPrivate ? <Globe className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                  {isPrivate ? 'Make Public' : 'Make Private'}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleArchivePost} className="gap-2">
                  <Archive className="h-4 w-4" /> Archive Photo
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive gap-2 focus:text-destructive focus:bg-destructive/10"
                  onSelect={(e) => {
                    e.preventDefault();
                    setIsDeleteDialogOpen(true);
                  }}
                >
                  <Trash2 className="h-4 w-4" /> Delete Photo
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-0 space-y-3">
        {post.content && (
          <div className={cn('px-4 sm:px-5', !hasMedia && 'py-3')}>
            <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-line">
              {post.content}
            </p>
          </div>
        )}

        {hasMedia && (
          <div
            className={cn(
              'relative w-full overflow-hidden bg-zinc-950',
              fitMode === 'square'
                ? 'aspect-square'
                : fitMode === 'portrait' || slides.length > 1
                  ? 'aspect-[4/5]'
                  : ''
            )}
            onClick={handleMediaTap}
          >
            {slides.length > 1 ? (
              <Carousel setApi={setApi} className="w-full h-full" opts={{ align: 'start', loop: false }}>
                <CarouselContent className="flex h-full ml-0">
                  {slides.map((img, idx) => (
                    <CarouselItem key={idx} className="h-full w-full pl-0 basis-full flex-shrink-0 min-w-0">
                      <div className="relative w-full h-full">
                        <PhotoMediaFrame
                          src={img.url}
                          alt={img.caption || post.altText || `Photo ${idx + 1}`}
                          fitMode={fitMode}
                          filter={filter}
                          inCarousel
                        />
                        {img.caption && (
                          <div className="absolute bottom-0 left-0 right-0 z-20 p-4 bg-gradient-to-t from-black/75 via-black/35 to-transparent text-white">
                            <p className="text-xs sm:text-sm font-medium">{img.caption}</p>
                          </div>
                        )}
                      </div>
                    </CarouselItem>
                  ))}
                </CarouselContent>

                <div className="absolute top-3 right-3 z-30 rounded-full bg-black/65 backdrop-blur-md text-white px-2.5 py-0.5 text-[11px] font-semibold tabular-nums">
                  {current}/{count || slides.length}
                </div>

                {/* Carousel indicator dots */}
                <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5">
                  {slides.map((_, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        'h-1.5 rounded-full transition-all',
                        idx + 1 === current ? 'w-4 bg-white' : 'w-1.5 bg-white/45'
                      )}
                    />
                  ))}
                </div>

                <CarouselPrevious className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-80 transition-opacity bg-black/55 border-none text-white h-9 w-9 z-40" />
                <CarouselNext className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-80 transition-opacity bg-black/55 border-none text-white h-9 w-9 z-40" />
              </Carousel>
            ) : (
              <PhotoMediaFrame
                src={slides[0].url}
                alt={slides[0].caption || post.altText || 'Photo'}
                fitMode={fitMode}
                filter={filter}
                inCarousel={false}
              />
            )}

            {/* Double-tap heart burst feedback */}
            {showHeartBurst && (
              <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center animate-in zoom-in-75 fade-in duration-200">
                <Heart className="h-20 w-20 text-white fill-rose-500 drop-shadow-2xl" />
              </div>
            )}
          </div>
        )}
      </CardContent>

      <CardFooter className="px-3 sm:px-4 py-2.5 border-t border-border/20 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleLike}
            className={cn(
              'inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-xl text-xs font-semibold transition-colors active:scale-95',
              isLiked ? 'text-rose-500' : 'text-foreground hover:text-rose-500'
            )}
            aria-label="Like photo"
          >
            <Heart className={cn('h-5 w-5', isLiked && 'fill-current')} />
            {likesCount > 0 && <span className="tabular-nums">{formatCompactNumber(likesCount)}</span>}
          </button>

          <Dialog>
            <DialogTrigger asChild>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-xl text-xs font-semibold text-foreground hover:text-primary transition-colors active:scale-95"
                aria-label="View comments"
              >
                <MessageSquare className="h-5 w-5" />
                {(post.commentsCount || 0) > 0 && (
                  <span className="tabular-nums">{formatCompactNumber(post.commentsCount)}</span>
                )}
              </button>
            </DialogTrigger>
            <DialogContent className="max-w-lg p-0 overflow-hidden border-none shadow-3xl rounded-3xl">
              <DialogHeader className="p-5 bg-muted/30 border-b">
                <DialogTitle className="text-lg font-headline font-bold">Comments</DialogTitle>
              </DialogHeader>
              <div className="p-5 h-auto min-h-[360px] max-h-[70vh]">
                <ThreadPostComments postId={post.id} />
              </div>
            </DialogContent>
          </Dialog>

          <Dialog>
            <DialogTrigger asChild>
              <button
                type="button"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl text-foreground hover:text-primary transition-colors active:scale-95"
                aria-label="Share photo"
              >
                <Send className="h-5 w-5" />
              </button>
            </DialogTrigger>
            <ShareToMootsDialog post={post} currentUser={user} />
          </Dialog>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={handleRepost}
            disabled={isReposting}
            className="inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-xl text-xs font-semibold text-foreground hover:text-emerald-500 transition-colors active:scale-95 disabled:opacity-50"
            aria-label="Repost photo to feed"
          >
            {isReposting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Repeat className="h-5 w-5" />}
            {repostCount > 0 && <span className="tabular-nums">{formatCompactNumber(repostCount)}</span>}
          </button>

          <button
            type="button"
            onClick={() => onToggleSave(post.id)}
            className={cn(
              'inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl transition-colors active:scale-95',
              isSaved ? 'text-amber-500' : 'text-foreground hover:text-amber-500'
            )}
            aria-label={isSaved ? 'Remove from saved photos' : 'Save photo'}
          >
            <Bookmark className={cn('h-5 w-5', isSaved && 'fill-current')} />
          </button>
        </div>
      </CardFooter>

      {/* Edit Photo Details Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="rounded-3xl p-6 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-headline font-bold">Edit Photo Details</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Update caption, location, mood, frame fit, or filter.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <Textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              placeholder="Write a caption..."
              rows={3}
              className="rounded-2xl bg-muted/30 resize-none"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <Input
                value={editLocation}
                onChange={(e) => setEditLocation(e.target.value)}
                placeholder="Location (optional)"
                className="h-10 rounded-xl text-xs"
              />
              <select
                value={editMood}
                onChange={(e) => setEditMood(e.target.value)}
                className="h-10 rounded-xl border border-border bg-background px-2.5 text-xs"
              >
                <option value="">No mood tag</option>
                {PHOTO_MOODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-medium text-muted-foreground block mb-1">Frame Fit</label>
                <select
                  value={editFitMode}
                  onChange={(e) => setEditFitMode(e.target.value as PhotoFitMode)}
                  className="w-full h-10 rounded-xl border border-border bg-background px-2.5 text-xs"
                >
                  <option value="square">Square (1:1)</option>
                  <option value="portrait">Portrait (4:5)</option>
                  <option value="full">Original Ratio</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-medium text-muted-foreground block mb-1">Filter</label>
                <select
                  value={editFilter}
                  onChange={(e) => setEditFilter(e.target.value as PhotoFilterId)}
                  className="w-full h-10 rounded-xl border border-border bg-background px-2.5 text-xs"
                >
                  {PHOTO_FILTERS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" className="rounded-full" onClick={() => setIsEditDialogOpen(false)}>
              Cancel
            </Button>
            <Button className="rounded-full px-6" onClick={handleSaveDetails} disabled={isMutating}>
              {isMutating ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Save className="h-4 w-4 mr-1.5" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Choice Dialog: Move to Deleted Vault in Settings -> Archives OR Permanent Delete */}
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent className="rounded-3xl p-6">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-headline font-bold">Delete this photo?</AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-relaxed">
              Moving to Deleted Vault keeps it recoverable inside Settings → Archived Stories. You can also erase it permanently now.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col sm:flex-row gap-2">
            <AlertDialogCancel className="rounded-full" disabled={isMutating}>
              Cancel
            </AlertDialogCancel>
            <Button
              type="button"
              variant="outline"
              onClick={handlePermanentDeletePost}
              disabled={isMutating}
              className="rounded-full text-destructive border-destructive/30 hover:bg-destructive/10"
            >
              Erase Forever
            </Button>
            <AlertDialogAction
              onClick={handleSoftDeletePost}
              className="bg-destructive hover:bg-destructive/90 rounded-full px-6"
              disabled={isMutating}
            >
              {isMutating ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Trash2 className="h-4 w-4 mr-1" />}
              Move to Deleted
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

interface ProfilePhotoGalleryProps {
  profileUser: AppUser;
  isOwnProfile: boolean;
  isMoot: boolean;
}

export default function ProfilePhotoGallery({
  profileUser,
  isOwnProfile,
  isMoot,
}: ProfilePhotoGalleryProps) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [rawPosts, setRawPosts] = useState<ThreadPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isPosting, setIsPosting] = useState(false);

  // View / filter states
  const [viewLayout, setViewLayout] = useState<'grid' | 'feed'>('grid');
  const [ownerFilter, setOwnerFilter] = useState<'all' | 'public' | 'private' | 'saved'>('all');
  const [savedIds, setSavedIds] = useState<string[]>([]);

  // Composer state (Instagram-inspired personal photo uploader)
  const [newEntryContent, setNewEntryContent] = useState('');
  const [tempImages, setTempImages] = useState<TempPhotoItem[]>([]);
  const [composerVisibility, setComposerVisibility] = useState<'public' | 'private'>('public');
  const [composerFitMode, setComposerFitMode] = useState<PhotoFitMode>('square');
  const [composerFilter, setComposerFilter] = useState<PhotoFilterId>('none');
  const [composerLocation, setComposerLocation] = useState('');
  const [composerMood, setComposerMood] = useState('');
  const [showExtraMeta, setShowExtraMeta] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);

  // Fullscreen Lightbox state
  const [lightboxPost, setLightboxPost] = useState<ThreadPost | null>(null);
  const [lightboxSlideIndex, setLightboxSlideIndex] = useState(0);

  // Load bookmarks
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const stored = localStorage.getItem(`dv_saved_photos_${user?.id || 'guest'}`);
      if (stored) setSavedIds(JSON.parse(stored));
    } catch {}
  }, [user?.id]);

  const handleToggleSave = (postId: string) => {
    setSavedIds((prev) => {
      const exists = prev.includes(postId);
      const next = exists ? prev.filter((id) => id !== postId) : [...prev, postId];
      try {
        localStorage.setItem(`dv_saved_photos_${user?.id || 'guest'}`, JSON.stringify(next));
      } catch {}
      toast({ title: exists ? 'Removed from saved' : 'Saved photo' });
      return next;
    });
  };

  // Fixed Firestore Query: matches existing composite index (author.id + timestamp desc) with graceful fallback
  useEffect(() => {
    if (!db) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    const q = query(
      collection(db, 'feedPosts'),
      where('author.id', '==', profileUser.id),
      orderBy('timestamp', 'desc'),
      limit(80)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const docs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as ThreadPost));
        setRawPosts(docs);
        setIsLoading(false);
      },
      async () => {
        // Safe fallback if index isn't warmed yet
        try {
          const fallbackSnap = await getDocs(
            query(collection(db, 'feedPosts'), where('author.id', '==', profileUser.id), limit(80))
          );
          const docs = fallbackSnap.docs
            .map((d) => ({ id: d.id, ...d.data() } as ThreadPost))
            .sort((a, b) => (b.timestamp?.toMillis?.() || 0) - (a.timestamp?.toMillis?.() || 0));
          setRawPosts(docs);
        } catch {}
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [profileUser.id]);

  const visiblePosts = useMemo(() => {
    return rawPosts.filter((post) => {
      if (post.type !== 'identity_visual' && post.type !== 'studio_journal') return false;
      if (post.isArchived || post.isDeleted || post.isHidden) return false;

      if (!isOwnProfile) {
        if (post.visibility === 'private') return false;
        if (post.visibility === 'moots' && !isMoot) return false;
      } else {
        if (ownerFilter === 'public' && post.visibility === 'private') return false;
        if (ownerFilter === 'private' && post.visibility !== 'private') return false;
        if (ownerFilter === 'saved' && !savedIds.includes(post.id)) return false;
      }

      return true;
    });
  }, [rawPosts, isOwnProfile, isMoot, ownerFilter, savedIds]);

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const files = Array.from(e.target.files).slice(0, Math.max(0, 8 - tempImages.length));
    const newTemps: TempPhotoItem[] = files.map((file, idx) => ({
      id: `${Date.now()}_${idx}`,
      file,
      preview: URL.createObjectURL(file),
      caption: '',
    }));
    setTempImages((prev) => [...prev, ...newTemps]);
    e.target.value = '';
  };

  const moveTempImage = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= tempImages.length) return;
    setTempImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handlePublishPost = async () => {
    if (!user || !db || (!newEntryContent.trim() && tempImages.length === 0)) return;
    setIsPosting(true);
    try {
      const uploadedImages = await Promise.all(
        tempImages.map(async (img) => ({
          url: await uploadToCloudinary(img.file, 'image'),
          caption: img.caption.trim(),
        }))
      );

      const postType = tempImages.length > 0 ? 'identity_visual' : 'studio_journal';

      const postData: Record<string, any> = {
        author: {
          id: user.id,
          username: user.username,
          displayName: user.displayName || user.username,
          avatarUrl: user.avatarUrl || '',
        },
        content: newEntryContent.trim(),
        images: uploadedImages,
        type: postType,
        visibility: composerVisibility,
        fitMode: composerFitMode,
        photoFilter: composerFilter,
        isArchived: false,
        isDeleted: false,
        isHidden: false,
        timestamp: serverTimestamp(),
        reactionsCount: 0,
        commentsCount: 0,
        repostCount: 0,
        reactionCounts: { love: 0 },
      };

      if (composerLocation.trim()) postData.locationLabel = composerLocation.trim();
      if (composerMood) postData.moodTag = composerMood;

      await addDoc(collection(db, 'feedPosts'), postData);

      tempImages.forEach((img) => URL.revokeObjectURL(img.preview));
      setNewEntryContent('');
      setTempImages([]);
      setComposerLocation('');
      setComposerMood('');
      setComposerFilter('none');
      setComposerFitMode('square');
      setComposerVisibility('public');
      setShowExtraMeta(false);
      toast({
        title: composerVisibility === 'private' ? 'Saved privately' : 'Photo published',
        description:
          composerVisibility === 'private'
            ? 'Only you can view this private photo.'
            : 'Visible on your profile gallery.',
      });
    } catch {
      toast({ title: 'Could not publish photo', variant: 'destructive' });
    } finally {
      setIsPosting(false);
    }
  };

  const lightboxSlides = useMemo(() => {
    if (!lightboxPost) return [];
    if (lightboxPost.images && lightboxPost.images.length > 0) return lightboxPost.images;
    if (lightboxPost.imageUrl) return [{ url: lightboxPost.imageUrl, caption: '' }];
    return [];
  }, [lightboxPost]);

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* Personal Photo Studio Composer (Own Profile Only) */}
      {isOwnProfile && (
        <Card className="rounded-3xl border border-border/60 bg-card/80 backdrop-blur-md shadow-sm overflow-hidden max-w-2xl mx-auto">
          <CardContent className="p-4 sm:p-6 space-y-4">
            <div className="flex gap-3">
              <Avatar className="h-10 w-10 sm:h-11 sm:w-11 border border-border/40 shrink-0">
                <AvatarImage src={user?.avatarUrl} />
                <AvatarFallback>ME</AvatarFallback>
              </Avatar>
              <Textarea
                value={newEntryContent}
                onChange={(e) => setNewEntryContent(e.target.value)}
                placeholder="Write a caption for your photo..."
                className="bg-muted/25 border-border/40 rounded-2xl resize-none min-h-[82px] text-sm sm:text-base"
                disabled={isPosting}
              />
            </div>

            {/* Selected Photo Previews aligned edge-to-edge cleanly like Instagram */}
            {tempImages.length > 0 && (
              <div className="space-y-4">
                <div
                  className={cn(
                    'grid gap-3',
                    tempImages.length === 1 ? 'grid-cols-1 max-w-sm mx-auto' : 'grid-cols-2 sm:grid-cols-3'
                  )}
                >
                  {tempImages.map((img, i) => {
                    const isSingleNatural = tempImages.length === 1 && composerFitMode === 'full';
                    const previewAspect =
                      composerFitMode === 'square'
                        ? 'aspect-square'
                        : composerFitMode === 'portrait' || (composerFitMode === 'full' && tempImages.length > 1)
                          ? 'aspect-[4/5]'
                          : '';
                    return (
                      <div key={img.id} className="space-y-2 group">
                        <div
                          className={cn(
                            'relative w-full rounded-2xl overflow-hidden border border-border/50 bg-zinc-950',
                            previewAspect
                          )}
                        >
                          <img
                            src={img.preview}
                            alt={`Selected ${i + 1}`}
                            className={cn(
                              'w-full block object-cover transition-all',
                              isSingleNatural ? 'h-auto max-h-[460px]' : 'h-full',
                              getPhotoFilterClass(composerFilter)
                            )}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              URL.revokeObjectURL(img.preview);
                              setTempImages((prev) => prev.filter((_, idx) => idx !== i));
                            }}
                            className="absolute top-2 right-2 h-7 w-7 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black"
                            aria-label="Remove photo"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>

                          {tempImages.length > 1 && (
                            <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between">
                              <button
                                type="button"
                                disabled={i === 0}
                                onClick={() => moveTempImage(i, -1)}
                                className="h-7 w-7 rounded-full bg-black/65 text-white flex items-center justify-center disabled:opacity-30"
                                aria-label="Move photo left"
                              >
                                <ChevronLeft className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={i === tempImages.length - 1}
                                onClick={() => moveTempImage(i, 1)}
                                className="h-7 w-7 rounded-full bg-black/65 text-white flex items-center justify-center disabled:opacity-30"
                                aria-label="Move photo right"
                              >
                                <ChevronRight className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                        <Input
                          placeholder="Photo caption..."
                          value={img.caption}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTempImages((prev) =>
                              prev.map((item, idx) => (idx === i ? { ...item, caption: val } : item))
                            );
                          }}
                          className="h-8 rounded-xl text-xs bg-muted/30"
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Instagram Feature 1 & 2: Filter Presets + Edge-to-Edge Frame Ratio Toggle */}
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-primary" /> Filter
                    </span>
                    <div className="flex items-center gap-1 bg-muted/40 p-1 rounded-full">
                      {(
                        [
                          { id: 'square', label: 'Square 1:1' },
                          { id: 'portrait', label: 'Portrait 4:5' },
                          { id: 'full', label: 'Original' },
                        ] as const
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => setComposerFitMode(mode.id)}
                          className={cn(
                            'px-2.5 py-1 rounded-full text-xs font-semibold transition-colors',
                            composerFitMode === mode.id
                              ? 'bg-background text-foreground shadow-sm'
                              : 'text-muted-foreground'
                          )}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1">
                    {PHOTO_FILTERS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setComposerFilter(f.id)}
                        className={cn(
                          'shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors',
                          composerFilter === f.id
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-muted/30 border-border/50 text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Instagram Feature 3: Location & Mood Tags */}
            {showExtraMeta && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div className="relative">
                  <MapPin className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={composerLocation}
                    onChange={(e) => setComposerLocation(e.target.value)}
                    placeholder="Add location (e.g. Manila)"
                    className="pl-9 h-10 rounded-xl text-xs bg-muted/25"
                  />
                </div>
                <div className="relative">
                  <Smile className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <select
                    value={composerMood}
                    onChange={(e) => setComposerMood(e.target.value)}
                    className="w-full pl-9 pr-3 h-10 rounded-xl border border-border/50 bg-muted/25 text-xs font-medium"
                  >
                    <option value="">Choose mood tag (optional)</option>
                    {PHOTO_MOODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Action Footer: Add Photos, Location/Mood, Privacy (Public/Private), Publish */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/30">
              <div className="flex items-center gap-1">
                <input
                  type="file"
                  ref={imageInputRef}
                  className="hidden"
                  accept="image/*"
                  multiple
                  onChange={handleFileSelect}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10 rounded-full text-primary hover:bg-primary/10"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={isPosting || tempImages.length >= 8}
                  title="Add photos (up to 8)"
                  aria-label="Add photos"
                >
                  <ImagePlus className="h-5 w-5" />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className={cn(
                    'h-10 w-10 rounded-full',
                    showExtraMeta || composerLocation || composerMood
                      ? 'text-primary bg-primary/10'
                      : 'text-muted-foreground hover:text-primary'
                  )}
                  onClick={() => setShowExtraMeta((v) => !v)}
                  disabled={isPosting}
                  title="Location & mood"
                  aria-label="Add location or mood"
                >
                  <MapPin className="h-[18px] w-[18px]" />
                </Button>

                {/* Privacy Selector: Public vs Private */}
                <button
                  type="button"
                  onClick={() =>
                    setComposerVisibility((v) => (v === 'public' ? 'private' : 'public'))
                  }
                  disabled={isPosting}
                  className={cn(
                    'inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-xs font-semibold border transition-colors ml-1',
                    composerVisibility === 'private'
                      ? 'bg-amber-500/10 border-amber-500/40 text-amber-500'
                      : 'bg-muted/40 border-border/50 text-foreground'
                  )}
                  title="Toggle photo visibility"
                >
                  {composerVisibility === 'private' ? (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      <span>Private</span>
                    </>
                  ) : (
                    <>
                      <Globe className="h-3.5 w-3.5" />
                      <span>Public</span>
                    </>
                  )}
                </button>
              </div>

              <Button
                type="button"
                onClick={handlePublishPost}
                disabled={isPosting || (!newEntryContent.trim() && tempImages.length === 0)}
                className="rounded-full px-6 h-10 font-semibold gap-1.5"
              >
                {isPosting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span>Post</span>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Gallery Toolbar: Privacy Filters + Grid/Feed View Switcher */}
      <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {isOwnProfile ? (
            (
              [
                { id: 'all', label: 'All Photos' },
                { id: 'public', label: 'Public' },
                { id: 'private', label: 'Private' },
                { id: 'saved', label: 'Saved' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setOwnerFilter(tab.id)}
                className={cn(
                  'min-h-[38px] px-3.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors',
                  ownerFilter === tab.id
                    ? 'bg-foreground text-background'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground'
                )}
              >
                {tab.label}
              </button>
            ))
          ) : (
            <span className="text-xs font-semibold text-muted-foreground">
              {visiblePosts.length} {visiblePosts.length === 1 ? 'Photo' : 'Photos'}
            </span>
          )}
        </div>

        <div className="flex items-center bg-muted/40 p-1 rounded-full border border-border/40">
          <button
            type="button"
            onClick={() => setViewLayout('grid')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors',
              viewLayout === 'grid' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
            )}
            aria-label="Grid view"
          >
            <Grid className="h-3.5 w-3.5" />
            <span>Grid</span>
          </button>
          <button
            type="button"
            onClick={() => setViewLayout('feed')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors',
              viewLayout === 'feed' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground'
            )}
            aria-label="Feed view"
          >
            <List className="h-3.5 w-3.5" />
            <span>Feed</span>
          </button>
        </div>
      </div>

      {/* Photos Content */}
      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-9 w-9 animate-spin text-primary" />
        </div>
      ) : visiblePosts.length > 0 ? (
        viewLayout === 'grid' ? (
          /* Classic 3-Column Instagram Square Grid showing FULL UNCROPPED photos */
          <div className="max-w-3xl mx-auto grid grid-cols-3 gap-1.5 sm:gap-3">
            {visiblePosts.map((post) => {
              const firstUrl = post.images?.[0]?.url || post.imageUrl;
              const multiCount = post.images?.length || 0;
              return (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => {
                    if (firstUrl) {
                      setLightboxPost(post);
                      setLightboxSlideIndex(0);
                    } else {
                      setViewLayout('feed');
                    }
                  }}
                  className="relative block aspect-square w-full p-0 overflow-hidden rounded-lg sm:rounded-2xl bg-zinc-950 border border-border/30 group text-left"
                >
                  {firstUrl ? (
                    <PhotoMediaFrame
                      src={firstUrl}
                      alt={post.content || 'Photo'}
                      fitMode="square"
                      filter={post.photoFilter || 'none'}
                      className="w-full h-full"
                    />
                  ) : (
                    <div className="w-full h-full p-3 flex items-center justify-center bg-muted/40 text-center">
                      <p className="text-xs text-foreground line-clamp-4">{post.content}</p>
                    </div>
                  )}

                  {post.visibility === 'private' && (
                    <span className="absolute top-2 left-2 z-20 h-6 w-6 rounded-full bg-black/65 text-amber-400 flex items-center justify-center">
                      <Lock className="h-3 w-3" />
                    </span>
                  )}

                  {multiCount > 1 && (
                    <span className="absolute top-2 right-2 z-20 h-6 px-1.5 rounded-full bg-black/65 text-white text-[10px] font-semibold flex items-center gap-1">
                      <Layers className="h-3 w-3" />
                      {multiCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="max-w-xl mx-auto space-y-8">
            {visiblePosts.map((post) => (
              <VisualGalleryPost
                key={post.id}
                post={post}
                isOwnProfile={isOwnProfile}
                isSaved={savedIds.includes(post.id)}
                onToggleSave={handleToggleSave}
                onOpenLightbox={(target, idx = 0) => {
                  setLightboxPost(target);
                  setLightboxSlideIndex(idx);
                }}
              />
            ))}
          </div>
        )
      ) : (
        <div className="max-w-xl mx-auto text-center py-20 text-muted-foreground bg-muted/10 rounded-3xl border border-dashed border-border/50 px-6">
          <p className="text-sm font-medium">
            {ownerFilter !== 'all'
              ? `No ${ownerFilter} photos right now.`
              : 'No photos posted yet.'}
          </p>
          {isOwnProfile && (
            <p className="text-xs text-muted-foreground/75 mt-1">
              Archived and deleted photos can be restored anytime inside Settings → Archived Stories.
            </p>
          )}
        </div>
      )}

      {/* Fullscreen Uncropped Photo Lightbox */}
      {lightboxPost && (
        <Dialog open={!!lightboxPost} onOpenChange={() => setLightboxPost(null)}>
          <DialogContent className="max-w-4xl border-none bg-black/95 text-white p-3 sm:p-5 rounded-2xl">
            <DialogHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <div className="flex items-center gap-2 min-w-0">
                <DialogTitle className="text-sm font-semibold truncate">
                  @{lightboxPost.author.username}
                </DialogTitle>
                {lightboxPost.locationLabel && (
                  <span className="text-xs text-zinc-400 truncate">· {lightboxPost.locationLabel}</span>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setLightboxPost(null);
                  setViewLayout('feed');
                }}
                className="text-xs text-zinc-300 hover:text-white rounded-full"
              >
                Open in Feed View
              </Button>
            </DialogHeader>

            {lightboxSlides.length > 0 && (
              <div className="relative flex items-center justify-center bg-black rounded-xl overflow-hidden min-h-[300px] max-h-[72vh]">
                <img
                  src={
                    optimizeCloudinaryUrl(lightboxSlides[lightboxSlideIndex]?.url, {
                      width: 1400,
                      quality: 'auto:good',
                    }) || lightboxSlides[lightboxSlideIndex]?.url
                  }
                  alt={lightboxSlides[lightboxSlideIndex]?.caption || lightboxPost.content || 'Full photo'}
                  className={cn(
                    'max-h-[72vh] w-auto max-w-full object-contain',
                    getPhotoFilterClass(lightboxPost.photoFilter)
                  )}
                />

                {lightboxSlides.length > 1 && (
                  <>
                    <button
                      type="button"
                      disabled={lightboxSlideIndex === 0}
                      onClick={() => setLightboxSlideIndex((i) => Math.max(0, i - 1))}
                      className="absolute left-2 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-black/60 text-white flex items-center justify-center disabled:opacity-30"
                      aria-label="Previous photo"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      disabled={lightboxSlideIndex === lightboxSlides.length - 1}
                      onClick={() =>
                        setLightboxSlideIndex((i) => Math.min(lightboxSlides.length - 1, i + 1))
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 h-10 w-10 rounded-full bg-black/60 text-white flex items-center justify-center disabled:opacity-30"
                      aria-label="Next photo"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </>
                )}
              </div>
            )}

            {(lightboxSlides[lightboxSlideIndex]?.caption || lightboxPost.content) && (
              <p className="text-xs sm:text-sm text-zinc-300 text-center pt-1">
                {lightboxSlides[lightboxSlideIndex]?.caption || lightboxPost.content}
              </p>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
