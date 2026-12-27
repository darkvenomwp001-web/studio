'use client';

import { useState, useEffect } from 'react';
import type { ThreadPost } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import BookCoverImage from '@/components/shared/BookCoverImage';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  MessageCircle,
  EllipsisVertical,
  EyeOff,
  Loader2,
  Edit,
  Pin,
  Link as LinkIcon,
  Trash2,
  Repeat,
  X,
  Save,
  Star,
  ArrowRight,
  EyeOff as SpoilerIcon,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import Link from 'next/link';
import { formatDistanceToNow } from 'date-fns';
import { cn } from '@/lib/utils';
import SpotifyPlayer from '../shared/SpotifyPlayer';
import { useToast } from '@/hooks/use-toast';
import ThreadPostComments from './ThreadPostComments';
import ReactionButton from './ReactionButton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../ui/alert-dialog';
import { db } from '@/lib/firebase';
import {
  doc,
  deleteDoc,
  updateDoc,
  serverTimestamp,
  runTransaction,
  collection,
  increment,
} from 'firebase/firestore';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import { isAppOwner } from '@/lib/ownership';
import { CANONICAL_APP_ORIGIN } from '@/lib/app-version';
import { buildCanonicalReviewUrl, formatShelfRatingNumber, getReadingStateLabel } from '@/lib/shelf-notes';
import { optimizeCloudinaryUrl } from '@/lib/cloudinary';

const REVIEW_URL_REGEX = /(https?:\/\/[^\s]+\/reviews\/[A-Za-z0-9_-]+|\/reviews\/[A-Za-z0-9_-]+)/g;

function renderPostContentWithReviewLinks(text: string) {
  const parts = text.split(REVIEW_URL_REGEX);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) => {
    if (!part) return null;
    const match = part.match(/\/reviews\/([A-Za-z0-9_-]+)/);
    if (match) {
      const targetHref = `/reviews/${match[1]}`;
      return (
        <Link
          key={idx}
          href={targetHref}
          onClick={(e) => e.stopPropagation()}
          className="text-primary font-medium underline underline-offset-4 hover:opacity-80 break-all"
        >
          {part}
        </Link>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

interface ThreadPostCardProps {
  post: ThreadPost;
  isHighlighted?: boolean;
  onDismissLocal?: (postId: string) => void;
}

export default function ThreadPostCard({
  post,
  isHighlighted = false,
  onDismissLocal,
}: ThreadPostCardProps) {
  const { user, addNotification } = useAuth();
  const { showIsland } = useDynamicIsland();
  const { config: displayConfig, aspectRatioCss } = useHomepageDisplay();
  const { toast } = useToast();

  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isCommentsOpen, setIsCommentsOpen] = useState(isHighlighted);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [editedContent, setEditedContent] = useState(post.content);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isReposting, setIsReposting] = useState(false);

  const isOwner = isAppOwner(user);
  const isPostAuthor = user?.id === post.author.id;
  const canManage = isPostAuthor || isOwner;

  useEffect(() => {
    if (!isEditing) {
      setEditedContent(post.content);
    }
  }, [post.content, isEditing]);

  useEffect(() => {
    if (isHighlighted) {
      setIsCommentsOpen(true);
    }
  }, [isHighlighted]);

  const handlePinPost = async () => {
    if (!user || !canManage || !db) return;
    const postRef = doc(db, 'feedPosts', post.id);
    const newPinStatus = !post.isPinned;
    try {
      await updateDoc(postRef, { isPinned: newPinStatus });
      toast({ title: newPinStatus ? 'Thread pinned' : 'Thread unpinned' });
    } catch {
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({
          path: postRef.path,
          operation: 'update',
          requestResourceData: { isPinned: newPinStatus },
        } satisfies SecurityRuleContext)
      );
    }
  };

  const handleSaveUpdate = async () => {
    if (!db || !editedContent.trim() || editedContent === post.content) {
      setIsEditing(false);
      return;
    }

    setIsUpdating(true);
    const postRef = doc(db, 'feedPosts', post.id);
    const updateData = {
      content: editedContent.trim(),
      updatedAt: serverTimestamp(),
    };

    try {
      await updateDoc(postRef, updateData);
      toast({ title: 'Thread updated' });
      setIsEditing(false);
    } catch {
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({
          path: postRef.path,
          operation: 'update',
          requestResourceData: updateData,
        } satisfies SecurityRuleContext)
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const handleRepost = async () => {
    if (!user || user.isAnonymous || !db) {
      toast({ title: 'Please sign in to repost.', variant: 'destructive' });
      return;
    }
    if (isReposting) return;
    setIsReposting(true);

    const originalPostId =
      post.type === 'repost' && post.originalPost ? post.originalPost.id : post.id;
    const originalPostAuthorId =
      post.type === 'repost' && post.originalPost
        ? post.originalPost.author.id
        : post.author.id;
    const originalPostRef = doc(db, 'feedPosts', originalPostId);
    const newPostRef = doc(collection(db, 'feedPosts'));

    try {
      await runTransaction(db, async (transaction) => {
        const originalPostDoc = await transaction.get(originalPostRef);
        if (!originalPostDoc.exists()) throw new Error('Original post not found.');

        const originalData = originalPostDoc.data() as ThreadPost;
        const repostOriginalData: any = {
          id: originalPostDoc.id,
          author: originalData.author,
          content: originalData.content || '',
          timestamp: originalData.timestamp,
        };
        if (originalData.storyId) repostOriginalData.storyId = originalData.storyId;
        if (originalData.storyTitle) repostOriginalData.storyTitle = originalData.storyTitle;
        if (originalData.storyCoverUrl)
          repostOriginalData.storyCoverUrl = originalData.storyCoverUrl;
        if (originalData.shelfNoteReview)
          repostOriginalData.shelfNoteReview = originalData.shelfNoteReview;
        if (originalData.reviewLinkPath)
          repostOriginalData.reviewLinkPath = originalData.reviewLinkPath;
        if (originalData.reviewSlug)
          repostOriginalData.reviewSlug = originalData.reviewSlug;
        if (originalData.imageUrl) repostOriginalData.imageUrl = originalData.imageUrl;
        if (originalData.songUrl) repostOriginalData.songUrl = originalData.songUrl;
        if ((originalData as any).spotifyUrl) {
          repostOriginalData.spotifyUrl = (originalData as any).spotifyUrl;
        }
        if (originalData.songMeta) repostOriginalData.songMeta = originalData.songMeta;

        transaction.set(newPostRef, {
          author: {
            id: user.id,
            username: user.username,
            displayName: user.displayName || user.username,
            avatarUrl: user.avatarUrl || '',
          },
          content: '',
          timestamp: serverTimestamp(),
          type: 'repost',
          commentsCount: 0,
          reactionsCount: 0,
          repostCount: 0,
          originalPost: repostOriginalData,
        });
        transaction.update(originalPostRef, { repostCount: increment(1) });
      });

      if (originalPostAuthorId !== user.id) {
        addNotification({
          userId: originalPostAuthorId,
          type: 'repost',
          message: `reposted your thread.`,
          link: `/threads?postId=${newPostRef.id}`,
          actor: {
            id: user.id,
            username: user.username,
            displayName: user.displayName,
            avatarUrl: user.avatarUrl,
          },
        }).catch(() => {});
      }
      toast({ title: 'Reposted to community feed' });
    } catch {
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({
          path: 'feedPosts',
          operation: 'create',
          requestResourceData: { type: 'repost' },
        } satisfies SecurityRuleContext)
      );
    } finally {
      setIsReposting(false);
    }
  };

  const handleHideAction = async () => {
    if (canManage && db) {
      const postRef = doc(db, 'feedPosts', post.id);
      try {
        await updateDoc(postRef, { isHidden: true });
        toast({ title: 'Thread archived to your vault' });
      } catch {
        errorEmitter.emit(
          'permission-error',
          new FirestorePermissionError({
            path: postRef.path,
            operation: 'update',
            requestResourceData: { isHidden: true },
          } satisfies SecurityRuleContext)
        );
      }
    } else if (onDismissLocal) {
      onDismissLocal(post.id);
      toast({ title: 'Hidden from your feed' });
    }
  };

  const handleCopyLink = () => {
    const activeReview = post.type === 'repost' ? post.originalPost : post;
    const postUrl = activeReview?.shelfNoteReview
      ? buildCanonicalReviewUrl(activeReview.reviewSlug || activeReview.id)
      : `${CANONICAL_APP_ORIGIN}/threads?postId=${post.id}`;
    navigator.clipboard.writeText(postUrl);
    toast({ title: 'Link copied', description: postUrl });
  };

  const handleDeletePost = async () => {
    if (!user || !canManage || !db) return;
    const postRef = doc(db, 'feedPosts', post.id);
    try {
      await deleteDoc(postRef);
      showIsland({ title: 'Thread deleted', type: 'success' });
      setIsDeleteDialogOpen(false);
    } catch {
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({
          path: postRef.path,
          operation: 'delete',
        } satisfies SecurityRuleContext)
      );
    }
  };

  const formatPostDate = (timestamp: any) => {
    if (!timestamp) return 'now';
    try {
      const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
      return formatDistanceToNow(date, { addSuffix: true });
    } catch {
      return 'recently';
    }
  };

  if (post.isHidden) return null;

  const isRepost = post.type === 'repost' && post.originalPost;
  const mainAuthor = isRepost ? post.originalPost!.author : post.author;
  const displayTimestamp = isRepost ? post.originalPost!.timestamp : post.timestamp;
  const imageUrlForPreview = isRepost ? post.originalPost?.imageUrl : post.imageUrl;
  const storyIdForCard = isRepost ? post.originalPost?.storyId : post.storyId;
  const storyTitleForCard = isRepost ? post.originalPost?.storyTitle : post.storyTitle;
  const storyCoverForCard = isRepost ? post.originalPost?.storyCoverUrl : post.storyCoverUrl;
  const shelfNoteReviewForCard = isRepost ? post.originalPost?.shelfNoteReview : post.shelfNoteReview;
  const reviewLinkForCard = isRepost
    ? post.originalPost?.reviewLinkPath || (post.originalPost?.shelfNoteReview ? `/reviews/${post.originalPost.id}` : undefined)
    : post.reviewLinkPath || (post.shelfNoteReview ? `/reviews/${post.id}` : undefined);
  const songUrlForCard = isRepost
    ? post.originalPost?.songUrl || (post.originalPost as any)?.spotifyUrl
    : post.songUrl || (post as any)?.spotifyUrl;
  const songMetaForCard = isRepost ? post.originalPost?.songMeta : post.songMeta;
  const contentText = isRepost ? post.originalPost?.content : post.content;

  return (
    <>
      <Dialog open={isCommentsOpen} onOpenChange={setIsCommentsOpen}>
        <article
          id={`thread-post-${post.id}`}
          className={cn(
            'w-full min-w-0 rounded-2xl sm:rounded-3xl border bg-card/75 shadow-lg overflow-hidden transition-all duration-300',
            isHighlighted ? 'border-primary ring-2 ring-primary/30' : 'border-border/50',
            isEditing && 'ring-2 ring-primary/25'
          )}
          style={{
            backdropFilter: 'blur(18px) saturate(145%)',
            WebkitBackdropFilter: 'blur(18px) saturate(145%)',
          }}
        >
          {isRepost && (
            <div className="px-4 sm:px-5 pt-3.5 text-xs font-medium text-muted-foreground flex items-center gap-1.5 min-w-0">
              <Repeat className="h-3.5 w-3.5 text-primary shrink-0" />
              <Link href={`/profile/${post.author.id}`} className="hover:underline font-semibold truncate">
                @{post.author.username}
              </Link>{' '}
              <span className="shrink-0">reposted</span>
            </div>
          )}

          <header className="flex items-center justify-between gap-2 sm:gap-3 px-4 sm:px-5 pt-4 pb-3 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <Link href={`/profile/${mainAuthor.id}`} className="shrink-0">
                <Avatar className="h-10 w-10 border border-border/50">
                  <AvatarImage src={mainAuthor.avatarUrl} alt={mainAuthor.displayName} />
                  <AvatarFallback>
                    {mainAuthor.username.substring(0, 1).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
              </Link>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Link
                    href={`/profile/${mainAuthor.id}`}
                    className="font-semibold text-sm text-foreground hover:underline truncate"
                  >
                    {mainAuthor.displayName || `@${mainAuthor.username}`}
                  </Link>
                  {post.isPinned && (
                    <Pin className="h-3.5 w-3.5 text-primary shrink-0" />
                  )}
                </div>
                <p className="text-xs text-muted-foreground truncate">
                  @{mainAuthor.username} · {formatPostDate(displayTimestamp)}
                </p>
              </div>
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Thread actions"
                  className="h-11 w-11 rounded-full text-muted-foreground hover:text-foreground shrink-0"
                >
                  <EllipsisVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48 rounded-2xl">
                {canManage && post.type === 'original' && !isEditing && (
                  <>
                    <DropdownMenuItem onClick={handlePinPost} className="gap-2">
                      <Pin className="h-4 w-4" />
                      {post.isPinned ? 'Unpin Thread' : 'Pin Thread'}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setIsEditing(true)} className="gap-2">
                      <Edit className="h-4 w-4" />
                      Edit Inline
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuItem onClick={handleCopyLink} className="gap-2">
                  <LinkIcon className="h-4 w-4" /> Copy Thread Link
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleHideAction} className="gap-2">
                  <EyeOff className="h-4 w-4" />{' '}
                  {canManage ? 'Move to Archives' : 'Hide from Feed'}
                </DropdownMenuItem>
                {canManage && (
                  <DropdownMenuItem
                    className="text-destructive focus:bg-destructive/10 focus:text-destructive gap-2"
                    onSelect={(e) => {
                      e.preventDefault();
                      setIsDeleteDialogOpen(true);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete Thread
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </header>

          <div className="px-4 sm:px-5 pb-4 space-y-3.5 min-w-0">
            {isEditing ? (
              <div className="space-y-3">
                <Textarea
                  value={editedContent}
                  onChange={(e) => setEditedContent(e.target.value)}
                  className="min-h-[110px] text-sm bg-muted/40 border-border/40 rounded-2xl"
                  disabled={isUpdating}
                />
                <div className="flex justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsEditing(false)}
                    disabled={isUpdating}
                    className="min-h-[40px] rounded-xl"
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleSaveUpdate}
                    disabled={isUpdating || !editedContent.trim()}
                    className="min-h-[40px] rounded-xl px-4"
                  >
                    {isUpdating ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="mr-2 h-4 w-4" />
                    )}
                    Save
                  </Button>
                </div>
              </div>
            ) : (
              contentText && (
                <p className="whitespace-pre-line break-words [overflow-wrap:anywhere] text-sm sm:text-base leading-relaxed text-foreground/95">
                  {renderPostContentWithReviewLinks(contentText)}
                </p>
              )
            )}

            {shelfNoteReviewForCard && reviewLinkForCard ? (
              <Link href={reviewLinkForCard} className="block group/review">
                <div className="rounded-2xl border border-border/60 bg-muted/25 hover:bg-muted/45 transition-colors p-3.5 sm:p-4 flex gap-3.5 sm:gap-4 items-start">
                  <div
                    style={{
                      aspectRatio: aspectRatioCss,
                      borderRadius: `${Math.min(displayConfig.cardRadius, 12)}px`,
                    }}
                    className={cn(
                      'relative w-16 sm:w-20 overflow-hidden shrink-0 bg-muted shadow-md',
                      displayConfig.cardBorder && 'border border-border/40'
                    )}
                  >
                    <BookCoverImage
                      src={shelfNoteReviewForCard.coverImageUrl || storyCoverForCard}
                      alt={shelfNoteReviewForCard.storyTitle}
                      iconClassName="h-5 w-5"
                      imgClassName="group-hover/review:scale-[1.04] transition-transform duration-300"
                    />
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="font-medium">Book Review</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-0.5 font-semibold text-foreground tabular-nums">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        {formatShelfRatingNumber(shelfNoteReviewForCard.rating)}
                      </span>
                      {getReadingStateLabel(shelfNoteReviewForCard.readingState) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{getReadingStateLabel(shelfNoteReviewForCard.readingState)}</span>
                        </>
                      )}
                    </p>

                    <h3 className="font-headline font-bold text-base leading-snug text-foreground group-hover/review:text-primary transition-colors line-clamp-2">
                      {shelfNoteReviewForCard.storyTitle}
                    </h3>

                    {shelfNoteReviewForCard.containsSpoilers ? (
                      <p className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
                        <SpoilerIcon className="h-3.5 w-3.5 shrink-0" />
                        <span>Contains spoilers · Tap to view full review</span>
                      </p>
                    ) : (
                      <p className="text-xs sm:text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                        {shelfNoteReviewForCard.headline ||
                          (shelfNoteReviewForCard.favoriteLine
                            ? `“${shelfNoteReviewForCard.favoriteLine}”`
                            : shelfNoteReviewForCard.note) ||
                          'Tap to open the full public book review.'}
                      </p>
                    )}

                    <div className="pt-1 flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 font-semibold text-primary group-hover/review:translate-x-0.5 transition-transform">
                        <span>Read full review</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                      {shelfNoteReviewForCard.authorUsername && (
                        <span className="text-muted-foreground truncate">
                          by @{shelfNoteReviewForCard.authorUsername}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </Link>
            ) : storyIdForCard ? (
              <Link href={`/stories/${storyIdForCard}`} className="block">
                <div className="border border-border/50 rounded-2xl p-3 flex gap-3 hover:bg-muted/50 transition-colors bg-muted/25 group/story">
                  <div
                    style={{
                      aspectRatio: aspectRatioCss,
                      borderRadius: `${Math.min(displayConfig.cardRadius, 12)}px`,
                    }}
                    className={cn(
                      'relative w-12 overflow-hidden shrink-0 bg-muted',
                      displayConfig.cardBorder && 'border border-border/40'
                    )}
                  >
                    <BookCoverImage
                      src={storyCoverForCard}
                      alt={storyTitleForCard || 'Story'}
                      iconClassName="h-4 w-4"
                      imgClassName="group-hover/story:scale-[1.03]"
                    />
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-center">
                    <p className="font-semibold text-sm truncate group-hover/story:text-primary transition-colors">
                      {storyTitleForCard}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      Story · @{mainAuthor.username}
                    </p>
                  </div>
                </div>
              </Link>
            ) : null}

            {imageUrlForPreview && (
              <div
                className="relative w-full rounded-2xl overflow-hidden cursor-pointer border border-border/40 bg-black/5 dark:bg-black/25 group/image"
                onClick={() => setIsPreviewOpen(true)}
              >
                <img
                  src={optimizeCloudinaryUrl(imageUrlForPreview, { width: 1080, quality: 'auto:good' })}
                  alt="Thread media"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="w-full h-auto max-h-[75vh] object-contain mx-auto block group-hover/image:scale-[1.01] transition-transform duration-500"
                />
              </div>
            )}

            {(songUrlForCard || songMetaForCard) && (
              <SpotifyPlayer
                trackUrl={songUrlForCard}
                songMeta={songMetaForCard}
                readOnly
              />
            )}
          </div>

          <footer className="px-2 sm:px-3 py-1.5 border-t border-border/40 flex items-center justify-start gap-1 sm:gap-1.5">
            <ReactionButton
              postId={post.id}
              authorId={mainAuthor.id}
              parentCollection="feedPosts"
              initialReactionsCount={post.reactionsCount || 0}
              reactionCounts={post.reactionCounts}
            />

            <DialogTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="min-h-[44px] px-2.5 sm:px-3 text-muted-foreground hover:text-primary gap-1.5 rounded-xl text-xs font-semibold tabular-nums"
              >
                <MessageCircle className="h-4 w-4" />
                <span>{post.commentsCount || 0}</span>
              </Button>
            </DialogTrigger>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={isReposting}
                  className="min-h-[44px] px-2.5 sm:px-3 text-muted-foreground hover:text-primary gap-1.5 rounded-xl text-xs font-semibold tabular-nums"
                >
                  {isReposting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Repeat className="h-4 w-4" />
                  )}
                  <span>{post.repostCount || 0}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48 rounded-2xl">
                <DropdownMenuItem onClick={handleRepost} className="gap-2">
                  <Repeat className="h-4 w-4" />
                  Repost to Feed
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleCopyLink} className="gap-2">
                  <LinkIcon className="h-4 w-4" />
                  Copy Thread Link
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </footer>
        </article>

        <DialogContent className="max-w-lg p-0 overflow-hidden rounded-2xl sm:rounded-3xl">
          <DialogHeader className="p-4 sm:p-5 border-b border-border/40 bg-muted/30">
            <DialogTitle className="text-lg font-headline">Conversation</DialogTitle>
            <DialogDescription className="sr-only">
              Discussion thread for the selected post.
            </DialogDescription>
          </DialogHeader>
          <div className="p-3.5 sm:p-5 min-w-0">
            <ThreadPostComments postId={post.id} postAuthorId={mainAuthor.id} />
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-headline text-xl">
              Delete this thread?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This action is permanent and cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-[44px] rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-[44px] rounded-xl bg-destructive hover:bg-destructive/90 px-6"
              onClick={handleDeletePost}
            >
              Delete Permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
        <DialogContent className="p-0 border-0 bg-black/95 max-w-4xl">
          <DialogHeader className="sr-only">
            <DialogTitle>Image Preview</DialogTitle>
            <DialogDescription>Full-screen image view.</DialogDescription>
          </DialogHeader>
          {imageUrlForPreview && (
            <div className="relative w-full h-[85vh] flex items-center justify-center p-4">
              <img
                src={optimizeCloudinaryUrl(imageUrlForPreview, { width: 1800, quality: 'auto:good' })}
                alt="Thread preview"
                referrerPolicy="no-referrer"
                className="rounded-2xl object-contain max-w-full max-h-full w-auto h-auto"
              />
              <Button
                variant="secondary"
                size="icon"
                onClick={() => setIsPreviewOpen(false)}
                className="absolute top-5 right-5 h-11 w-11 rounded-full"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
