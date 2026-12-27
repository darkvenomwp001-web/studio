'use client';

import { useEffect, useState, useRef, useMemo, type ChangeEvent, type FormEvent } from 'react';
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
  deleteDoc,
  updateDoc,
  doc,
  serverTimestamp,
  increment,
} from 'firebase/firestore';
import type { Announcement, Comment as AppComment, Story, User as AppUser } from '@/types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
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
import VerifiedBadge from '@/components/icons/VerifiedBadge';
import BookCoverImage from '@/components/shared/BookCoverImage';
import { uploadToCloudinary, optimizeCloudinaryUrl } from '@/lib/cloudinary';
import { isAppOwner as checkAppOwner, isOwnerHandleOrId } from '@/lib/ownership';
import { CANONICAL_APP_ORIGIN } from '@/lib/app-version';
import { useToast } from '@/hooks/use-toast';
import { cn, formatCompactNumber } from '@/lib/utils';
import { formatDistanceToNow } from 'date-fns';
import { useSearchParams } from 'next/navigation';
import {
  Archive,
  BookOpen,
  Bookmark,
  Check,
  ChevronRight,
  Copy,
  Edit2,
  Heart,
  ImagePlus,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Pin,
  PinOff,
  Repeat,
  Save,
  Search,
  Send,
  Share2,
  Smile,
  Tag,
  Trash2,
  X,
} from 'lucide-react';

type UpdateCategory = NonNullable<Announcement['category']>;

const UPDATE_CATEGORIES: { id: UpdateCategory; label: string; color: string }[] = [
  { id: 'update', label: 'Update', color: 'text-primary' },
  { id: 'chapter', label: 'Chapter Drop', color: 'text-emerald-500' },
  { id: 'teaser', label: 'Sneak Peek', color: 'text-violet-500' },
  { id: 'schedule', label: 'Schedule', color: 'text-amber-500' },
  { id: 'qa', label: 'Q&A', color: 'text-sky-500' },
  { id: 'personal', label: 'Life Note', color: 'text-rose-500' },
];

const MOOD_PRESETS = [
  'Writing Late',
  'Excited',
  'Grateful',
  'Plotting',
  'Inspired',
  'On a Break',
];

const MAX_UPDATE_LENGTH = 1000;

async function copyTextSafely(text: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for iframe / WebView clipboard restrictions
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

interface ProfileUpdatesTabProps {
  profileUser: AppUser;
  isOwnProfile: boolean;
  authorStories?: Story[];
}

interface UpdateCardProps {
  post: Announcement;
  profileUser: AppUser;
  currentUser: AppUser | null;
  canManage: boolean;
  isSaved: boolean;
  onToggleSave: (postId: string) => void;
  onEdit: (post: Announcement) => void;
  onDelete: (postId: string) => void;
  onTogglePin: (post: Announcement) => void;
  onArchive: (post: Announcement) => void;
  onOpenImage: (url: string) => void;
}

function UpdateRepliesDrawer({
  announcementId,
  currentUser,
  onReplyCreated,
}: {
  announcementId: string;
  currentUser: AppUser | null;
  onReplyCreated?: () => void;
}) {
  const { toast } = useToast();
  const [replies, setReplies] = useState<AppComment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [isSending, setIsSending] = useState(false);

  const syntheticStoryId = `announcement_${announcementId}`;

  useEffect(() => {
    if (!db) {
      setIsLoading(false);
      return;
    }
    const q = query(
      collection(db, 'comments'),
      where('storyId', '==', syntheticStoryId),
      limit(40)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as AppComment))
          .sort((a, b) => {
            const ta = a.timestamp?.toMillis?.() || 0;
            const tb = b.timestamp?.toMillis?.() || 0;
            return ta - tb;
          });
        setReplies(list);
        setIsLoading(false);
      },
      () => setIsLoading(false)
    );
    return () => unsub();
  }, [syntheticStoryId]);

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      toast({ title: 'Sign in required', description: 'Please sign in to reply to updates.' });
      return;
    }
    const clean = replyText.trim();
    if (!clean || !db) return;

    setIsSending(true);
    try {
      await addDoc(collection(db, 'comments'), {
        user: {
          id: currentUser.id,
          username: currentUser.username,
          displayName: currentUser.displayName || currentUser.username,
          avatarUrl: currentUser.avatarUrl || '',
        },
        storyId: syntheticStoryId,
        chapterId: 'announcement',
        content: clean,
        timestamp: serverTimestamp(),
      });
      setReplyText('');
      onReplyCreated?.();
    } catch {
      toast({ title: 'Could not post reply', variant: 'destructive' });
    } finally {
      setIsSending(false);
    }
  };

  const handleDeleteReply = async (replyId: string) => {
    if (!db) return;
    try {
      await deleteDoc(doc(db, 'comments', replyId));
    } catch {
      toast({ title: 'Could not delete reply', variant: 'destructive' });
    }
  };

  return (
    <div className="border-t border-border/30 bg-muted/15 px-4 sm:px-5 py-3.5 space-y-3">
      {isLoading ? (
        <div className="flex justify-center py-3">
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        </div>
      ) : replies.length > 0 ? (
        <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
          {replies.map((reply) => {
            const isOwnReply = currentUser?.id === reply.user?.id;
            return (
              <div key={reply.id} className="flex items-start gap-2.5 group/reply">
                <Link href={`/profile/${reply.user?.id}`} className="shrink-0 mt-0.5">
                  <Avatar className="h-7 w-7 border border-border/40">
                    <AvatarImage src={reply.user?.avatarUrl} />
                    <AvatarFallback className="text-[10px] font-bold">
                      {reply.user?.username?.charAt(0).toUpperCase() || '?'}
                    </AvatarFallback>
                  </Avatar>
                </Link>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs min-w-0">
                      <Link
                        href={`/profile/${reply.user?.id}`}
                        className="font-semibold hover:underline truncate"
                      >
                        @{reply.user?.username}
                      </Link>
                      <span className="text-muted-foreground/60">·</span>
                      <span className="text-[11px] text-muted-foreground/75 shrink-0">
                        {reply.timestamp?.toDate
                          ? formatDistanceToNow(reply.timestamp.toDate(), { addSuffix: true })
                          : 'just now'}
                      </span>
                    </div>
                    {isOwnReply && (
                      <button
                        type="button"
                        onClick={() => handleDeleteReply(reply.id)}
                        className="text-muted-foreground hover:text-destructive p-1 rounded-md opacity-70 hover:opacity-100 transition-opacity"
                        aria-label="Delete reply"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-foreground/90 whitespace-pre-line break-words leading-relaxed">
                    {reply.content}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground text-center py-1">No replies yet. Start the conversation.</p>
      )}

      <form onSubmit={handleSendReply} className="flex items-center gap-2 pt-1">
        <Input
          value={replyText}
          onChange={(e) => setReplyText(e.target.value)}
          placeholder={currentUser ? 'Write a reply...' : 'Sign in to reply...'}
          disabled={!currentUser || isSending}
          maxLength={600}
          className="h-10 rounded-full bg-background/80 border-border/50 text-xs sm:text-sm px-4"
        />
        <Button
          type="submit"
          size="icon"
          disabled={!currentUser || isSending || !replyText.trim()}
          className="h-10 w-10 rounded-full shrink-0"
          aria-label="Send reply"
        >
          {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </Button>
      </form>
    </div>
  );
}

function UpdateCard({
  post,
  profileUser,
  currentUser,
  canManage,
  isSaved,
  onToggleSave,
  onEdit,
  onDelete,
  onTogglePin,
  onArchive,
  onOpenImage,
}: UpdateCardProps) {
  const { toast } = useToast();
  const [showReplies, setShowReplies] = useState(false);
  const [isLiked, setIsLiked] = useState(false);
  const [likesCount, setLikesCount] = useState<number>(post.likesCount || 0);
  const [repliesCount, setRepliesCount] = useState<number>(post.commentsCount || 0);
  const [isReposting, setIsReposting] = useState(false);

  // Sync live engagement from companion feedPosts doc (permission-safe for all users)
  useEffect(() => {
    if (!db) return;

    if (post.linkedFeedPostId) {
      let active = true;
      getDoc(doc(db, 'feedPosts', post.linkedFeedPostId))
        .then((snap) => {
          if (!active || !snap.exists()) return;
          const data = snap.data();
          setLikesCount(Math.max(0, Number(data?.reactionsCount || 0)));
        })
        .catch(() => {});

      if (currentUser?.id && auth?.currentUser) {
        getDoc(doc(db, 'feedPosts', post.linkedFeedPostId, 'reactions', currentUser.id))
          .then((snap) => {
            if (active) setIsLiked(snap.exists());
          })
          .catch(() => {});
      }
      return () => {
        active = false;
      };
    }

    // Legacy announcements fallback: localStorage + likesCount field
    const baseLikes = Array.isArray(post.likedBy) ? post.likedBy.length : post.likesCount || 0;
    let localLiked = false;
    try {
      if (currentUser?.id) {
        const stored = localStorage.getItem(`dv_upd_likes_${currentUser.id}`);
        if (stored) {
          const parsed: string[] = JSON.parse(stored);
          localLiked = parsed.includes(post.id);
        }
      }
    } catch {}
    setIsLiked(Boolean(currentUser?.id && post.likedBy?.includes(currentUser.id)) || localLiked);
    setLikesCount(baseLikes + (localLiked && !(currentUser?.id && post.likedBy?.includes(currentUser.id)) ? 1 : 0));
  }, [post.id, post.linkedFeedPostId, post.likedBy, post.likesCount, currentUser?.id]);

  // Lightweight reply count check
  useEffect(() => {
    if (!db) return;
    let active = true;
    getDocs(
      query(collection(db, 'comments'), where('storyId', '==', `announcement_${post.id}`), limit(50))
    )
      .then((snap) => {
        if (active) setRepliesCount(snap.size);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [post.id]);

  const handleToggleLike = async () => {
    if (!currentUser) {
      toast({ title: 'Sign in to like', description: 'Please sign in to react to updates.' });
      return;
    }

    const nextLiked = !isLiked;
    setIsLiked(nextLiked);
    setLikesCount((c) => Math.max(0, c + (nextLiked ? 1 : -1)));

    if (post.linkedFeedPostId && db && auth?.currentUser) {
      const feedRef = doc(db, 'feedPosts', post.linkedFeedPostId);
      const reactionRef = doc(db, 'feedPosts', post.linkedFeedPostId, 'reactions', currentUser.id);
      try {
        if (nextLiked) {
          await setDoc(
            reactionRef,
            {
              userId: currentUser.id,
              type: 'love',
              timestamp: serverTimestamp(),
              user: {
                id: currentUser.id,
                username: currentUser.username,
                displayName: currentUser.displayName || currentUser.username,
                avatarUrl: currentUser.avatarUrl || '',
              },
            },
            { merge: true }
          );
          await updateDoc(feedRef, {
            reactionsCount: increment(1),
            'reactionCounts.love': increment(1),
          });
        } else {
          await deleteDoc(reactionRef);
          await updateDoc(feedRef, {
            reactionsCount: increment(-1),
            'reactionCounts.love': increment(-1),
          });
        }
      } catch {
        // Keep UI responsive without surfacing Firestore noise
      }
      return;
    }

    // Legacy fallback: persist in localStorage safely without breaking Firestore rules
    try {
      const key = `dv_upd_likes_${currentUser.id}`;
      const existing: string[] = JSON.parse(localStorage.getItem(key) || '[]');
      const nextList = nextLiked
        ? Array.from(new Set([...existing, post.id]))
        : existing.filter((id) => id !== post.id);
      localStorage.setItem(key, JSON.stringify(nextList));
    } catch {}
  };

  const handleRepostToFeed = async () => {
    if (!currentUser) {
      toast({ title: 'Sign in required', description: 'Sign in to repost to the community feed.' });
      return;
    }
    if (!db || isReposting) return;
    setIsReposting(true);
    try {
      await addDoc(collection(db, 'feedPosts'), {
        author: {
          id: currentUser.id,
          username: currentUser.username,
          displayName: currentUser.displayName || currentUser.username,
          avatarUrl: currentUser.avatarUrl || '',
        },
        content: `From @${post.author.username}'s updates:\n\n${post.content}`,
        imageUrl: post.imageUrl || undefined,
        storyId: post.storyId || undefined,
        storyTitle: post.storyTitle || undefined,
        storyCoverUrl: post.storyCoverUrl || undefined,
        type: 'original',
        timestamp: serverTimestamp(),
        reactionsCount: 0,
        commentsCount: 0,
        repostCount: 0,
        reactionCounts: { love: 0 },
      });
      toast({ title: 'Reposted to Threads Feed', description: 'Shared with the community feed.' });
    } catch {
      toast({ title: 'Repost failed', variant: 'destructive' });
    } finally {
      setIsReposting(false);
    }
  };

  const shareUrl = `${CANONICAL_APP_ORIGIN}/profile/${profileUser.id}?tab=announcements&update=${post.id}`;

  const handleCopyLink = async () => {
    const copied = await copyTextSafely(shareUrl);
    if (copied) {
      toast({ title: 'Link copied', description: shareUrl });
    } else {
      toast({ title: 'Could not copy link', variant: 'destructive' });
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      await handleCopyLink();
      return;
    }
    try {
      await navigator.share({
        title: `@${post.author.username} on DVHIDEOUT`,
        text: post.content.slice(0, 140),
        url: shareUrl,
      });
    } catch (err: any) {
      // Ignore user cancellation; otherwise fall back to copying link
      if (err?.name !== 'AbortError') {
        await handleCopyLink();
      }
    }
  };

  const catInfo = UPDATE_CATEGORIES.find((c) => c.id === post.category);
  const timeText = post.timestamp?.toDate
    ? formatDistanceToNow(post.timestamp.toDate(), { addSuffix: true })
    : 'just now';

  return (
    <article
      id={`update-post-${post.id}`}
      className={cn(
        'group rounded-2xl border bg-card/70 backdrop-blur-sm transition-colors overflow-hidden',
        post.isPinned ? 'border-primary/40 bg-primary/[0.03]' : 'border-border/50 hover:border-border'
      )}
    >
      {post.isPinned && (
        <div className="px-4 sm:px-5 pt-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-primary">
          <Pin className="h-3.5 w-3.5" />
          <span>Pinned Update</span>
        </div>
      )}

      <div className="p-4 sm:p-5 space-y-3.5">
        {/* Author Header & Unboxed Metadata */}
        <div className="flex items-start gap-3">
          <Link href={`/profile/${post.author.id}`} className="shrink-0">
            <Avatar className="h-11 w-11 border border-border/40">
              <AvatarImage src={post.author.avatarUrl} />
              <AvatarFallback className="font-bold">
                {post.author.username?.charAt(0).toUpperCase() || '?'}
              </AvatarFallback>
            </Avatar>
          </Link>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <Link
                href={`/profile/${post.author.id}`}
                className="font-semibold text-sm sm:text-base text-foreground hover:underline truncate"
              >
                {post.author.displayName || post.author.username}
              </Link>
              {isOwnerHandleOrId(post.author.id, post.author.username) && (
                <VerifiedBadge className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="text-xs text-muted-foreground truncate">@{post.author.username}</span>
            </div>

            <div className="flex items-center gap-1.5 text-xs text-muted-foreground flex-wrap mt-0.5">
              <span>{timeText}</span>
              {catInfo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={cn('font-semibold', catInfo.color)}>{catInfo.label}</span>
                </>
              )}
              {post.moodTag && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-foreground/75">{post.moodTag}</span>
                </>
              )}
              {post.updatedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="italic">Edited</span>
                </>
              )}
            </div>
          </div>

          {canManage && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10 rounded-full shrink-0 text-muted-foreground hover:text-foreground"
                  aria-label="Update options"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="rounded-xl w-48">
                <DropdownMenuItem onClick={() => onTogglePin(post)} className="gap-2">
                  {post.isPinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                  {post.isPinned ? 'Unpin Update' : 'Pin to Top'}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onEdit(post)} className="gap-2">
                  <Edit2 className="h-4 w-4" /> Edit Update
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onArchive(post)} className="gap-2">
                  <Archive className="h-4 w-4" /> Move to Archive
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:bg-destructive/10 focus:text-destructive gap-2"
                  onClick={() => onDelete(post.id)}
                >
                  <Trash2 className="h-4 w-4" /> Delete Update
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        {/* Update Text */}
        <div className="whitespace-pre-line text-sm sm:text-[15px] leading-relaxed text-foreground/95 break-words">
          {post.content}
        </div>

        {/* Optional Attached Photo */}
        {post.imageUrl && (
          <button
            type="button"
            onClick={() => onOpenImage(post.imageUrl!)}
            className="relative block w-full overflow-hidden rounded-xl border border-border/40 bg-muted/20 group/img text-left"
          >
            <img
              src={optimizeCloudinaryUrl(post.imageUrl, { width: 960, quality: 'auto:good' })}
              alt="Update attachment"
              loading="lazy"
              className="w-full h-auto max-h-[520px] object-cover block transition-transform duration-200 group-hover/img:scale-[1.01]"
            />
          </button>
        )}

        {/* Optional Linked Story Preview */}
        {post.storyId && post.storyTitle && (
          <Link
            href={`/stories/${post.storyId}`}
            className="flex items-center gap-3 p-2.5 rounded-xl border border-border/50 bg-muted/30 hover:bg-muted/50 transition-colors"
          >
            <div className="h-14 w-10 rounded-lg overflow-hidden shrink-0 bg-muted">
              <BookCoverImage src={post.storyCoverUrl} alt={post.storyTitle} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                Featured Story
              </p>
              <p className="text-sm font-bold text-foreground truncate">{post.storyTitle}</p>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 mr-1" />
          </Link>
        )}

        {/* Social Action Bar (Threads / X style, >=44px mobile touch targets) */}
        <div className="pt-1 flex items-center justify-between border-t border-border/25 -mx-1">
          <div className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={handleToggleLike}
              className={cn(
                'inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-xl text-xs font-medium transition-colors active:scale-95',
                isLiked
                  ? 'text-rose-500'
                  : 'text-muted-foreground hover:text-rose-500 hover:bg-rose-500/5'
              )}
              aria-label="Like update"
            >
              <Heart className={cn('h-4 w-4 sm:h-[18px] sm:w-[18px]', isLiked && 'fill-current')} />
              <span className="tabular-nums">{likesCount > 0 ? formatCompactNumber(likesCount) : ''}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowReplies((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-xl text-xs font-medium transition-colors active:scale-95',
                showReplies
                  ? 'text-primary bg-primary/10'
                  : 'text-muted-foreground hover:text-primary hover:bg-primary/5'
              )}
              aria-label="Toggle replies"
            >
              <MessageCircle className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
              <span className="tabular-nums">
                {repliesCount > 0 ? formatCompactNumber(repliesCount) : 'Reply'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleRepostToFeed}
              disabled={isReposting}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-xl text-xs font-medium text-muted-foreground hover:text-emerald-500 hover:bg-emerald-500/5 transition-colors active:scale-95 disabled:opacity-50"
              aria-label="Repost update to feed"
            >
              {isReposting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Repeat className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onToggleSave(post.id)}
              className={cn(
                'inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl transition-colors active:scale-95',
                isSaved
                  ? 'text-amber-500'
                  : 'text-muted-foreground hover:text-amber-500 hover:bg-amber-500/5'
              )}
              aria-label={isSaved ? 'Remove bookmark' : 'Bookmark update'}
            >
              <Bookmark className={cn('h-4 w-4 sm:h-[18px] sm:w-[18px]', isSaved && 'fill-current')} />
            </button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors active:scale-95"
                  aria-label="Share or copy update link"
                >
                  <Share2 className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="rounded-xl w-52">
                <DropdownMenuItem onClick={handleCopyLink} className="gap-2 cursor-pointer">
                  <Copy className="h-4 w-4" /> Copy DVHIDEOUT Link
                </DropdownMenuItem>
                {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                  <DropdownMenuItem onClick={handleNativeShare} className="gap-2 cursor-pointer">
                    <Share2 className="h-4 w-4" /> Share via Device...
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {showReplies && (
        <UpdateRepliesDrawer
          announcementId={post.id}
          currentUser={currentUser}
          onReplyCreated={() => setRepliesCount((c) => c + 1)}
        />
      )}
    </article>
  );
}

export default function ProfileUpdatesTab({
  profileUser,
  isOwnProfile,
  authorStories = [],
}: ProfileUpdatesTabProps) {
  const { user, addNotification } = useAuth();
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const targetUpdateId = searchParams.get('update');

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isPosting, setIsPosting] = useState(false);

  // Composer state (6 intuitive features)
  const [newContent, setNewContent] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<UpdateCategory>('update');
  const [selectedMood, setSelectedMood] = useState<string>('');
  const [pinNewUpdate, setPinNewUpdate] = useState(false);
  const [attachedImage, setAttachedImage] = useState<{ file: File; preview: string } | null>(null);
  const [linkedStory, setLinkedStory] = useState<Story | null>(null);
  const [isStoryPopoverOpen, setIsStoryPopoverOpen] = useState(false);
  const [isCategoryPopoverOpen, setIsCategoryPopoverOpen] = useState(false);
  const [isMoodPopoverOpen, setIsMoodPopoverOpen] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);

  // Filters & search
  const [filterMode, setFilterMode] = useState<'all' | 'pinned' | 'photos' | 'stories' | 'saved'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);

  // Edit / Delete / Lightbox dialogs
  const [editingPost, setEditingPost] = useState<Announcement | null>(null);
  const [editedContent, setEditedContent] = useState('');
  const [editedCategory, setEditedCategory] = useState<UpdateCategory>('update');
  const [editedMood, setEditedMood] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);

  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);

  const isAppOwner = checkAppOwner(user);

  // Load saved update bookmarks
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const key = `dv_saved_updates_${user?.id || 'guest'}`;
      const stored = localStorage.getItem(key);
      if (stored) setSavedIds(JSON.parse(stored));
    } catch {}
  }, [user?.id]);

  const handleToggleSave = (postId: string) => {
    setSavedIds((prev) => {
      const exists = prev.includes(postId);
      const next = exists ? prev.filter((id) => id !== postId) : [...prev, postId];
      try {
        localStorage.setItem(`dv_saved_updates_${user?.id || 'guest'}`, JSON.stringify(next));
      } catch {}
      toast({ title: exists ? 'Removed from saved' : 'Saved update' });
      return next;
    });
  };

  // Scroll cleanly to linked update if opened via a DVHIDEOUT update share URL
  useEffect(() => {
    if (!targetUpdateId || isLoading) return;
    const el = document.getElementById(`update-post-${targetUpdateId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [targetUpdateId, isLoading, announcements.length]);

  // Fetch announcements with safe index fallback
  useEffect(() => {
    if (!db) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    const q = query(
      collection(db, 'announcements'),
      where('author.id', '==', profileUser.id),
      orderBy('timestamp', 'desc'),
      limit(60)
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() } as Announcement))
          .filter((item) => !item.isArchived);
        setAnnouncements(list);
        setIsLoading(false);
      },
      () => {
        setIsLoading(false);
      }
    );
    return () => unsubscribe();
  }, [profileUser.id]);

  const handleSelectImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (attachedImage?.preview) URL.revokeObjectURL(attachedImage.preview);
    setAttachedImage({ file, preview: URL.createObjectURL(file) });
    e.target.value = '';
  };

  const handlePublishUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !db || (!newContent.trim() && !attachedImage)) return;

    setIsPosting(true);
    try {
      let uploadedImageUrl: string | undefined;
      if (attachedImage) {
        uploadedImageUrl = await uploadToCloudinary(attachedImage.file, 'image');
      }

      const authorSummary = {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        avatarUrl: user.avatarUrl || '',
      };

      // Create companion engagement record in feedPosts (hidden from main Threads feed) so any reader can react safely
      let linkedFeedPostId: string | undefined;
      try {
        const companionRef = await addDoc(collection(db, 'feedPosts'), {
          author: authorSummary,
          content: newContent.trim(),
          type: 'original',
          isHidden: true,
          timestamp: serverTimestamp(),
          reactionsCount: 0,
          commentsCount: 0,
          repostCount: 0,
          reactionCounts: { love: 0 },
        });
        linkedFeedPostId = companionRef.id;
      } catch {}

      const announcementPayload: Record<string, any> = {
        author: authorSummary,
        content: newContent.trim(),
        category: selectedCategory,
        isPinned: pinNewUpdate,
        isArchived: false,
        timestamp: serverTimestamp(),
      };
      if (selectedMood) announcementPayload.moodTag = selectedMood;
      if (uploadedImageUrl) announcementPayload.imageUrl = uploadedImageUrl;
      if (linkedFeedPostId) announcementPayload.linkedFeedPostId = linkedFeedPostId;
      if (linkedStory) {
        announcementPayload.storyId = linkedStory.id;
        announcementPayload.storyTitle = linkedStory.title;
        if (linkedStory.coverImageUrl) {
          announcementPayload.storyCoverUrl = linkedStory.coverImageUrl;
        }
      }

      await addDoc(collection(db, 'announcements'), announcementPayload);

      if (attachedImage?.preview) URL.revokeObjectURL(attachedImage.preview);
      setNewContent('');
      setAttachedImage(null);
      setLinkedStory(null);
      setSelectedMood('');
      setPinNewUpdate(false);
      setSelectedCategory('update');
      toast({ title: 'Update published' });

      // Notify followers asynchronously
      getDocs(query(collection(db, 'users'), where('followingIds', 'array-contains', user.id), limit(150)))
        .then((followersSnapshot) => {
          followersSnapshot.forEach((followerDoc) => {
            addNotification({
              userId: followerDoc.id,
              type: 'author_announcement',
              message: `posted a new update.`,
              link: `/profile/${user.id}?tab=announcements`,
              actor: authorSummary,
            }).catch(() => {});
          });
        })
        .catch(() => {});
    } catch {
      toast({ title: 'Failed to post update', variant: 'destructive' });
    } finally {
      setIsPosting(false);
    }
  };

  const handleTogglePin = async (post: Announcement) => {
    if (!db) return;
    try {
      await updateDoc(doc(db, 'announcements', post.id), {
        isPinned: !post.isPinned,
      });
      toast({ title: post.isPinned ? 'Unpinned update' : 'Pinned to top' });
    } catch {
      toast({ title: 'Could not update pin', variant: 'destructive' });
    }
  };

  const handleArchiveUpdate = async (post: Announcement) => {
    if (!db) return;
    try {
      await updateDoc(doc(db, 'announcements', post.id), {
        isArchived: true,
        archivedAt: serverTimestamp(),
      });
      toast({
        title: 'Moved to Archive',
        description: 'View or restore this update inside Settings → Archived Stories.',
      });
    } catch {
      toast({ title: 'Could not archive update', variant: 'destructive' });
    }
  };

  const handleUpdateAnnouncement = async () => {
    if (!editingPost || !user || !db) return;
    setIsUpdating(true);
    try {
      await updateDoc(doc(db, 'announcements', editingPost.id), {
        content: editedContent.trim(),
        category: editedCategory,
        moodTag: editedMood || null,
        updatedAt: serverTimestamp(),
      });
      toast({ title: 'Update saved' });
      setIsEditDialogOpen(false);
      setEditingPost(null);
    } catch {
      toast({ title: 'Could not save changes', variant: 'destructive' });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDeleteAnnouncement = async () => {
    if (!deletingPostId || !user || !db) return;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(db, 'announcements', deletingPostId));
      toast({ title: 'Update deleted' });
      setIsDeleteDialogOpen(false);
    } catch {
      toast({ title: 'Failed to delete update', variant: 'destructive' });
    } finally {
      setIsDeleting(false);
      setDeletingPostId(null);
    }
  };

  const visibleAnnouncements = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const filtered = announcements.filter((post) => {
      if (filterMode === 'pinned' && !post.isPinned) return false;
      if (filterMode === 'photos' && !post.imageUrl) return false;
      if (filterMode === 'stories' && !post.storyId) return false;
      if (filterMode === 'saved' && !savedIds.includes(post.id)) return false;
      if (term) {
        const text = `${post.content} ${post.storyTitle || ''} ${post.moodTag || ''}`.toLowerCase();
        if (!text.includes(term)) return false;
      }
      return true;
    });

    // Always surface pinned updates cleanly at the top
    return [...filtered].sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
  }, [announcements, filterMode, savedIds, searchTerm]);

  const activeCategoryMeta = UPDATE_CATEGORIES.find((c) => c.id === selectedCategory);

  return (
    <div className="max-w-2xl mx-auto space-y-6 pb-20">
      {/* Social Composer (Own Profile) */}
      {isOwnProfile && (
        <form
          onSubmit={handlePublishUpdate}
          className="rounded-2xl border border-border/60 bg-card/80 backdrop-blur-md shadow-sm overflow-hidden"
        >
          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex gap-3">
              <Avatar className="h-10 w-10 sm:h-11 sm:w-11 border border-border/40 shrink-0">
                <AvatarImage src={user?.avatarUrl} />
                <AvatarFallback className="font-bold">
                  {user?.username?.charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0 space-y-2.5">
                <Textarea
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value.slice(0, MAX_UPDATE_LENGTH))}
                  placeholder="Share a quick thought, chapter teaser, or reading note..."
                  className="bg-transparent border-0 p-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 resize-none min-h-[84px] text-sm sm:text-base"
                  disabled={isPosting}
                />

                {/* Selected Composer Attachments / Metadata Preview */}
                {(selectedCategory !== 'update' || selectedMood || pinNewUpdate) && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {selectedCategory !== 'update' && activeCategoryMeta && (
                      <span className={cn('font-semibold', activeCategoryMeta.color)}>
                        {activeCategoryMeta.label}
                      </span>
                    )}
                    {selectedMood && (
                      <button
                        type="button"
                        onClick={() => setSelectedMood('')}
                        className="inline-flex items-center gap-1 text-foreground/80 hover:text-destructive"
                      >
                        <span>· {selectedMood}</span>
                        <X className="h-3 w-3" />
                      </button>
                    )}
                    {pinNewUpdate && (
                      <span className="inline-flex items-center gap-1 text-primary font-medium">
                        · <Pin className="h-3 w-3" /> Will pin to top
                      </span>
                    )}
                  </div>
                )}

                {attachedImage && (
                  <div className="relative inline-block rounded-xl overflow-hidden border border-border/50 bg-zinc-950 max-w-full">
                    <img
                      src={attachedImage.preview}
                      alt="Upload preview"
                      className="max-h-56 w-auto object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(attachedImage.preview);
                        setAttachedImage(null);
                      }}
                      className="absolute top-2 right-2 h-8 w-8 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black"
                      aria-label="Remove image"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {linkedStory && (
                  <div className="flex items-center gap-3 p-2 rounded-xl border border-border/50 bg-muted/30">
                    <div className="h-11 w-8 rounded-md overflow-hidden shrink-0 bg-muted">
                      <BookCoverImage src={linkedStory.coverImageUrl} alt={linkedStory.title} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                        Linked Story
                      </p>
                      <p className="text-xs font-bold truncate">{linkedStory.title}</p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rounded-full shrink-0"
                      onClick={() => setLinkedStory(null)}
                      aria-label="Remove linked story"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 5-6 Simple, Clean Social Toolbar Icons */}
          <div className="px-4 py-2.5 bg-muted/20 border-t border-border/40 flex items-center justify-between gap-2">
            <div className="flex items-center gap-0.5 sm:gap-1">
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleSelectImage}
              />

              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-10 w-10 rounded-full text-muted-foreground hover:text-primary"
                onClick={() => imageInputRef.current?.click()}
                disabled={isPosting}
                title="Add photo"
                aria-label="Add photo"
              >
                <ImagePlus className="h-[18px] w-[18px]" />
              </Button>

              <Popover open={isStoryPopoverOpen} onOpenChange={setIsStoryPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={cn(
                      'h-10 w-10 rounded-full',
                      linkedStory ? 'text-primary bg-primary/10' : 'text-muted-foreground hover:text-primary'
                    )}
                    disabled={isPosting}
                    title="Attach a story"
                    aria-label="Attach a story"
                  >
                    <BookOpen className="h-[18px] w-[18px]" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-64 p-2 rounded-2xl">
                  <p className="text-xs font-semibold px-2 py-1.5 text-muted-foreground">
                    Link one of your stories
                  </p>
                  {authorStories.length > 0 ? (
                    <div className="max-h-56 overflow-y-auto space-y-1">
                      {authorStories.map((story) => (
                        <button
                          key={story.id}
                          type="button"
                          onClick={() => {
                            setLinkedStory(story);
                            setIsStoryPopoverOpen(false);
                          }}
                          className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-muted text-left transition-colors"
                        >
                          <div className="h-10 w-7 rounded overflow-hidden shrink-0 bg-muted">
                            <BookCoverImage src={story.coverImageUrl} alt={story.title} />
                          </div>
                          <span className="text-xs font-medium truncate flex-1">{story.title}</span>
                          {linkedStory?.id === story.id && <Check className="h-3.5 w-3.5 text-primary" />}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground px-2 py-4 text-center">
                      No published stories yet.
                    </p>
                  )}
                </PopoverContent>
              </Popover>

              <Popover open={isCategoryPopoverOpen} onOpenChange={setIsCategoryPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={cn(
                      'h-10 w-10 rounded-full',
                      selectedCategory !== 'update'
                        ? 'text-primary bg-primary/10'
                        : 'text-muted-foreground hover:text-primary'
                    )}
                    disabled={isPosting}
                    title="Select category"
                    aria-label="Select update category"
                  >
                    <Tag className="h-[18px] w-[18px]" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-48 p-1.5 rounded-2xl">
                  {UPDATE_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(cat.id);
                        setIsCategoryPopoverOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium hover:bg-muted transition-colors"
                    >
                      <span className={cat.color}>{cat.label}</span>
                      {selectedCategory === cat.id && <Check className="h-3.5 w-3.5 text-primary" />}
                    </button>
                  ))}
                </PopoverContent>
              </Popover>

              <Popover open={isMoodPopoverOpen} onOpenChange={setIsMoodPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className={cn(
                      'h-10 w-10 rounded-full',
                      selectedMood ? 'text-primary bg-primary/10' : 'text-muted-foreground hover:text-primary'
                    )}
                    disabled={isPosting}
                    title="Add mood"
                    aria-label="Add mood tag"
                  >
                    <Smile className="h-[18px] w-[18px]" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-48 p-1.5 rounded-2xl">
                  {MOOD_PRESETS.map((mood) => (
                    <button
                      key={mood}
                      type="button"
                      onClick={() => {
                        setSelectedMood(selectedMood === mood ? '' : mood);
                        setIsMoodPopoverOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium hover:bg-muted transition-colors"
                    >
                      <span>{mood}</span>
                      {selectedMood === mood && <Check className="h-3.5 w-3.5 text-primary" />}
                    </button>
                  ))}
                </PopoverContent>
              </Popover>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={cn(
                  'h-10 w-10 rounded-full',
                  pinNewUpdate ? 'text-primary bg-primary/10' : 'text-muted-foreground hover:text-primary'
                )}
                onClick={() => setPinNewUpdate((v) => !v)}
                disabled={isPosting}
                title="Pin to top"
                aria-label="Toggle pin update"
              >
                <Pin className="h-[18px] w-[18px]" />
              </Button>
            </div>

            <div className="flex items-center gap-3">
              {newContent.length > 0 && (
                <span
                  className={cn(
                    'text-[11px] font-medium tabular-nums',
                    newContent.length > MAX_UPDATE_LENGTH - 80
                      ? 'text-amber-500'
                      : 'text-muted-foreground'
                  )}
                >
                  {newContent.length}/{MAX_UPDATE_LENGTH}
                </span>
              )}
              <Button
                type="submit"
                size="sm"
                disabled={isPosting || (!newContent.trim() && !attachedImage)}
                className="rounded-full px-5 h-10 font-semibold gap-1.5"
              >
                {isPosting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>Post</span>
              </Button>
            </div>
          </div>
        </form>
      )}

      {/* Filter & Search Bar */}
      {(announcements.length > 0 || searchTerm) && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'pinned', label: 'Pinned' },
                  { id: 'photos', label: 'Photos' },
                  { id: 'stories', label: 'Stories' },
                  { id: 'saved', label: 'Saved' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={cn(
                    'min-h-[38px] px-3.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors',
                    filterMode === tab.id
                      ? 'bg-foreground text-background'
                      : 'bg-muted/50 text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setShowSearch((v) => !v)}
              className="h-9 w-9 rounded-full shrink-0 text-muted-foreground"
              aria-label="Search updates"
            >
              <Search className="h-4 w-4" />
            </Button>
          </div>

          {showSearch && (
            <div className="relative">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search updates..."
                className="pl-10 pr-9 h-10 rounded-full bg-muted/30"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Updates Stream */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : visibleAnnouncements.length > 0 ? (
        <div className="space-y-4">
          {visibleAnnouncements.map((post) => {
            const canManage = Boolean(isAppOwner || (user && post.author.id === user.id));
            return (
              <UpdateCard
                key={post.id}
                post={post}
                profileUser={profileUser}
                currentUser={user}
                canManage={canManage}
                isSaved={savedIds.includes(post.id)}
                onToggleSave={handleToggleSave}
                onEdit={(target) => {
                  setEditingPost(target);
                  setEditedContent(target.content);
                  setEditedCategory(target.category || 'update');
                  setEditedMood(target.moodTag || '');
                  setIsEditDialogOpen(true);
                }}
                onDelete={(id) => {
                  setDeletingPostId(id);
                  setIsDeleteDialogOpen(true);
                }}
                onTogglePin={handleTogglePin}
                onArchive={handleArchiveUpdate}
                onOpenImage={(url) => setLightboxImageUrl(url)}
              />
            );
          })}
        </div>
      ) : (
        <div className="text-center py-16 text-muted-foreground bg-muted/10 rounded-2xl border border-dashed border-border/50 px-6">
          <p className="text-sm font-medium">
            {filterMode !== 'all' || searchTerm
              ? 'No updates match this filter.'
              : isOwnProfile
                ? 'No updates yet. Share something above with your readers.'
                : 'No updates posted yet.'}
          </p>
        </div>
      )}

      {/* Edit Update Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="rounded-3xl p-6 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-xl font-headline font-bold">Edit Update</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Modify your post text, category, or mood.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <Textarea
              value={editedContent}
              onChange={(e) => setEditedContent(e.target.value.slice(0, MAX_UPDATE_LENGTH))}
              rows={5}
              className="bg-muted/30 rounded-2xl p-4 text-sm sm:text-base resize-none"
              disabled={isUpdating}
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Category</label>
                <select
                  value={editedCategory}
                  onChange={(e) => setEditedCategory(e.target.value as UpdateCategory)}
                  className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-medium"
                >
                  {UPDATE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Mood</label>
                <select
                  value={editedMood}
                  onChange={(e) => setEditedMood(e.target.value)}
                  className="w-full h-10 rounded-xl border border-border bg-background px-3 text-xs font-medium"
                >
                  <option value="">None</option>
                  {MOOD_PRESETS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" className="rounded-full" onClick={() => setIsEditDialogOpen(false)} disabled={isUpdating}>
              Cancel
            </Button>
            <Button
              className="rounded-full px-6"
              onClick={handleUpdateAnnouncement}
              disabled={isUpdating || !editedContent.trim()}
            >
              {isUpdating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent className="rounded-3xl p-6">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-headline font-bold">Delete this update?</AlertDialogTitle>
            <AlertDialogDescription className="text-sm">
              This will permanently remove the update. You can also archive it instead if you want to keep it in Settings.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full" disabled={isDeleting}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteAnnouncement}
              className="bg-destructive hover:bg-destructive/90 rounded-full px-6"
              disabled={isDeleting}
            >
              {isDeleting ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Trash2 className="h-4 w-4 mr-1" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Fullscreen Image Lightbox */}
      {lightboxImageUrl && (
        <Dialog open={!!lightboxImageUrl} onOpenChange={() => setLightboxImageUrl(null)}>
          <DialogContent className="max-w-4xl border-none bg-black/95 p-2 sm:p-4 rounded-2xl">
            <DialogHeader className="sr-only">
              <DialogTitle>Update Image Preview</DialogTitle>
            </DialogHeader>
            <img
              src={lightboxImageUrl}
              alt="Full photo view"
              className="max-h-[82vh] w-auto mx-auto object-contain rounded-lg"
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
