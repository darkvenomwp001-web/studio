'use client';

import { useState, useEffect, FormEvent } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  MessageSquare as MessageSquareIcon,
  Loader2,
  Edit3,
  Trash2,
  MoreHorizontal,
  Smile,
  EyeOff,
  Send,
  X,
} from 'lucide-react';
import type { Comment as CommentType, Story } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { db } from '@/lib/firebase';
import { notifyMentionedUsers } from '@/lib/notifyFollowers';
import {
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  updateDoc,
  doc,
  serverTimestamp,
  Timestamp,
  runTransaction,
} from 'firebase/firestore';
import Link from 'next/link';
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import EmojiPicker, { type EmojiClickData } from 'emoji-picker-react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

function formatCompactTime(ts: unknown): string {
  if (!ts) return 'Just now';
  let date: Date;
  if (ts instanceof Timestamp) {
    date = ts.toDate();
  } else if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    date = new Date(ts);
  } else {
    return 'Just now';
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  const diffWk = Math.floor(diffDay / 7);
  if (diffWk < 5) return `${diffWk}w`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

interface CommentItemProps {
  comment: CommentType;
  allComments: CommentType[];
  storyAuthorId?: string;
  depth?: number;
  activeReplyTargetId: string | null;
  onStartReply: (comment: CommentType) => void;
  onCancelReply: () => void;
  onSubmitReply: (parentId: string, content: string, isSpoiler: boolean) => Promise<boolean>;
  onCommentUpdate: (commentId: string, newContent: string) => Promise<void>;
  onRequestDelete: (commentId: string) => void;
  expandedThreadIds: Record<string, boolean>;
  onToggleThread: (commentId: string) => void;
  canWrite: boolean;
  currentUserAvatar?: string;
  currentUserName?: string;
}

function CommentItem({
  comment,
  allComments,
  storyAuthorId,
  depth = 0,
  activeReplyTargetId,
  onStartReply,
  onCancelReply,
  onSubmitReply,
  onCommentUpdate,
  onRequestDelete,
  expandedThreadIds,
  onToggleThread,
  canWrite,
  currentUserAvatar,
  currentUserName,
}: CommentItemProps) {
  const { user: currentUser } = useAuth();
  const { showIsland } = useDynamicIsland();
  const { toast } = useToast();

  const [isEditing, setIsEditing] = useState(false);
  const [editedContent, setEditedContent] = useState(comment.content);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isRevealed, setIsRevealed] = useState(!comment.isSpoiler);

  const [replyText, setReplyText] = useState('');
  const [replySpoiler, setReplySpoiler] = useState(false);
  const [isPostingReply, setIsPostingReply] = useState(false);

  const replies = allComments
    .filter((c) => c.parentId === comment.id)
    .sort((a, b) => {
      const timeA = a.timestamp instanceof Timestamp ? a.timestamp.toMillis() : new Date(a.timestamp || 0).getTime();
      const timeB = b.timestamp instanceof Timestamp ? b.timestamp.toMillis() : new Date(b.timestamp || 0).getTime();
      return timeA - timeB;
    });

  const showReplies = Boolean(expandedThreadIds[comment.id]);
  const isOwner = currentUser?.id === comment.user.id;
  const isStoryAuthor = Boolean(storyAuthorId && comment.user.id === storyAuthorId);
  const isReplyingHere = activeReplyTargetId === comment.id;

  useEffect(() => {
    if (!isEditing) {
      setEditedContent(comment.content);
    }
  }, [comment.content, isEditing]);

  const handleSaveEdit = async () => {
    const trimmed = editedContent.trim();
    if (!trimmed) {
      toast({ title: 'Comment cannot be empty', variant: 'destructive' });
      return;
    }
    if (trimmed === comment.content) {
      setIsEditing(false);
      return;
    }
    setIsSavingEdit(true);
    try {
      await onCommentUpdate(comment.id, trimmed);
      setIsEditing(false);
      showIsland({ title: 'Comment updated', type: 'success' });
    } catch {
      toast({ title: 'Could not update comment', variant: 'destructive' });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleLocalReplySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!replyText.trim() || isPostingReply) return;
    setIsPostingReply(true);
    const ok = await onSubmitReply(comment.id, replyText.trim(), replySpoiler);
    setIsPostingReply(false);
    if (ok) {
      setReplyText('');
      setReplySpoiler(false);
      onCancelReply();
    }
  };

  const authorDisplay = comment.user.displayName || comment.user.username || 'Reader';

  return (
    <div className={cn('flex gap-3', depth === 0 ? 'py-4' : 'pt-3 pb-1')}>
      <div className="flex flex-col items-center shrink-0">
        <Link href={`/profile/${comment.user.id}`} className="shrink-0">
          <Avatar className={cn('border border-border/60', depth === 0 ? 'h-9 w-9' : 'h-7 w-7')}>
            <AvatarImage src={comment.user.avatarUrl} alt={authorDisplay} />
            <AvatarFallback className="text-xs font-semibold bg-muted text-foreground">
              {authorDisplay.substring(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
        </Link>
        {showReplies && replies.length > 0 && (
          <div className="w-px flex-1 bg-border/70 mt-2 min-h-[16px]" aria-hidden="true" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap text-xs">
            <Link
              href={`/profile/${comment.user.id}`}
              className="font-semibold text-[13px] text-foreground hover:underline truncate max-w-[180px] sm:max-w-xs"
            >
              {authorDisplay}
            </Link>
            {isStoryAuthor && (
              <>
                <span aria-hidden="true" className="text-muted-foreground">·</span>
                <span className="text-xs font-medium text-primary">Author</span>
              </>
            )}
            <span aria-hidden="true" className="text-muted-foreground">·</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {formatCompactTime(comment.timestamp)}
            </span>
            {comment.isSpoiler && (
              <>
                <span aria-hidden="true" className="text-muted-foreground">·</span>
                <span className="text-xs font-medium text-amber-600 dark:text-amber-400">Spoiler</span>
              </>
            )}
          </div>

          {isOwner && !isEditing && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Comment options"
                  className="h-9 w-9 -mr-2 rounded-full text-muted-foreground hover:text-foreground shrink-0"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="rounded-xl border-border/60 min-w-[140px]">
                <DropdownMenuItem
                  onClick={() => {
                    setEditedContent(comment.content);
                    setIsEditing(true);
                  }}
                  className="gap-2 cursor-pointer"
                >
                  <Edit3 className="h-4 w-4" />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => onRequestDelete(comment.id)}
                  className="gap-2 text-destructive focus:bg-destructive/10 focus:text-destructive cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        {isEditing ? (
          <div className="mt-2 space-y-2">
            <Textarea
              value={editedContent}
              onChange={(e) => setEditedContent(e.target.value)}
              rows={3}
              className="text-sm bg-muted/30 border-border/60 focus-visible:ring-primary/30 rounded-xl"
              disabled={isSavingEdit}
            />
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={handleSaveEdit}
                disabled={isSavingEdit}
                className="rounded-full px-4 h-9"
              >
                {isSavingEdit && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Save
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setIsEditing(false)}
                disabled={isSavingEdit}
                className="rounded-full px-4 h-9"
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-1">
            {comment.quote && (
              <div className="mb-2 rounded-xl bg-muted/40 border border-border/50 px-3 py-2">
                <p className="text-xs italic text-muted-foreground line-clamp-2 font-serif">
                  “{comment.quote}”
                </p>
              </div>
            )}

            <div className="relative">
              <p
                className={cn(
                  'text-sm sm:text-[15px] text-foreground/90 whitespace-pre-line break-words leading-relaxed transition-all duration-300',
                  comment.isSpoiler && !isRevealed && 'blur-md select-none opacity-40'
                )}
              >
                {comment.content}
              </p>

              {comment.isSpoiler && !isRevealed && (
                <button
                  type="button"
                  onClick={() => setIsRevealed(true)}
                  className="absolute inset-0 flex items-center justify-center rounded-lg cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 bg-background/90 backdrop-blur-sm border border-border px-3 py-1.5 rounded-full text-xs font-medium text-foreground shadow-sm">
                    <EyeOff className="h-3.5 w-3.5 text-amber-500" />
                    Spoiler · Tap to view
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {!isEditing && (
          <div className="flex items-center gap-4 mt-1.5">
            {canWrite && (
              <button
                type="button"
                onClick={() => (isReplyingHere ? onCancelReply() : onStartReply(comment))}
                className={cn(
                  'min-h-[36px] -ml-1.5 px-1.5 inline-flex items-center text-xs font-medium transition-colors rounded-md',
                  isReplyingHere ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {isReplyingHere ? 'Cancel reply' : 'Reply'}
              </button>
            )}
            {typeof comment.likes === 'number' && comment.likes > 0 && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {comment.likes} {comment.likes === 1 ? 'like' : 'likes'}
              </span>
            )}
          </div>
        )}

        {isReplyingHere && canWrite && (
          <form
            onSubmit={handleLocalReplySubmit}
            className="mt-2.5 rounded-2xl bg-muted/35 border border-border/60 p-3 space-y-2.5 animate-in fade-in duration-150"
          >
            <div className="flex items-start gap-2.5">
              <Avatar className="h-7 w-7 border border-border/60 shrink-0 mt-0.5">
                <AvatarImage src={currentUserAvatar} alt={currentUserName || 'You'} />
                <AvatarFallback className="text-[11px] font-semibold bg-primary/10 text-primary">
                  {(currentUserName || 'U').substring(0, 1).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <Textarea
                autoFocus
                rows={2}
                placeholder={`Reply to ${authorDisplay}...`}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                disabled={isPostingReply}
                className="min-h-[44px] resize-none rounded-none border-0 border-transparent bg-transparent p-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 text-sm leading-relaxed shadow-none"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40">
              <div className="flex items-center gap-1">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Add emoji"
                      className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground"
                    >
                      <Smile className="h-4 w-4" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0 border-none shadow-2xl rounded-2xl overflow-hidden" side="top">
                    <EmojiPicker onEmojiClick={(d: EmojiClickData) => setReplyText((prev) => prev + d.emoji)} theme={'dark' as any} />
                  </PopoverContent>
                </Popover>

                <button
                  type="button"
                  onClick={() => setReplySpoiler((prev) => !prev)}
                  className={cn(
                    'h-9 px-2.5 rounded-full inline-flex items-center gap-1.5 text-xs font-medium transition-colors',
                    replySpoiler
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                  )}
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  Spoiler
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onCancelReply}
                  disabled={isPostingReply}
                  className="h-9 px-3 rounded-full text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isPostingReply || !replyText.trim()}
                  className="h-9 px-4 rounded-full text-xs font-medium gap-1.5"
                >
                  {isPostingReply ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Reply
                </Button>
              </div>
            </div>
          </form>
        )}

        {replies.length > 0 && (
          <button
            type="button"
            onClick={() => onToggleThread(comment.id)}
            className="mt-1 min-h-[36px] inline-flex items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <span className="w-5 h-px bg-border" aria-hidden="true" />
            {showReplies
              ? 'Hide replies'
              : `View ${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}`}
          </button>
        )}

        {showReplies && replies.length > 0 && (
          <div className="mt-1 space-y-1">
            {replies.map((reply) => (
              <CommentItem
                key={reply.id}
                comment={reply}
                allComments={allComments}
                storyAuthorId={storyAuthorId}
                depth={depth + 1}
                activeReplyTargetId={activeReplyTargetId}
                onStartReply={onStartReply}
                onCancelReply={onCancelReply}
                onSubmitReply={onSubmitReply}
                onCommentUpdate={onCommentUpdate}
                onRequestDelete={onRequestDelete}
                expandedThreadIds={expandedThreadIds}
                onToggleThread={onToggleThread}
                canWrite={canWrite}
                currentUserAvatar={currentUserAvatar}
                currentUserName={currentUserName}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface CommentSectionProps {
  storyId: string;
  chapterId: string;
  quote?: string;
  storyAuthorId?: string;
}

export default function CommentSection({
  storyId,
  chapterId,
  quote,
  storyAuthorId,
}: CommentSectionProps) {
  const { user: currentUser, addNotification, loading: authLoading } = useAuth();
  const { showIsland } = useDynamicIsland();
  const { toast } = useToast();

  const [newComment, setNewComment] = useState('');
  const [allComments, setAllComments] = useState<CommentType[]>([]);
  const [isLoadingComments, setIsLoadingComments] = useState(true);
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [activeReplyTarget, setActiveReplyTarget] = useState<CommentType | null>(null);
  const [expandedThreadIds, setExpandedThreadIds] = useState<Record<string, boolean>>({});
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!storyId || !chapterId) {
      setIsLoadingComments(false);
      return;
    }
    setIsLoadingComments(true);
    const commentsQuery = query(
      collection(db, 'comments'),
      where('storyId', '==', storyId),
      where('chapterId', '==', chapterId),
      orderBy('timestamp', 'asc')
    );

    const unsubscribe = onSnapshot(
      commentsQuery,
      (querySnapshot) => {
        const fetchedComments = querySnapshot.docs.map(
          (d) =>
            ({
              id: d.id,
              ...d.data(),
            } as CommentType)
        );
        setAllComments(fetchedComments);
        setIsLoadingComments(false);
      },
      (error) => {
        console.warn('Comment stream error:', error);
        setIsLoadingComments(false);
      }
    );

    return () => unsubscribe();
  }, [storyId, chapterId]);

  const topLevelComments = allComments
    .filter((comment) => !comment.parentId)
    .sort((a, b) => {
      const timeA = a.timestamp instanceof Timestamp ? a.timestamp.toMillis() : new Date(a.timestamp || 0).getTime();
      const timeB = b.timestamp instanceof Timestamp ? b.timestamp.toMillis() : new Date(b.timestamp || 0).getTime();
      return sortOrder === 'newest' ? timeB - timeA : timeA - timeB;
    });

  const postCommentOrReply = async (
    content: string,
    spoilerFlag: boolean,
    parentComment: CommentType | null
  ): Promise<boolean> => {
    if (!currentUser || !content.trim() || !storyId || !chapterId || !db) return false;

    const trimmedContent = content.trim();
    const commentData: Record<string, unknown> = {
      user: {
        id: currentUser.id,
        username: currentUser.username,
        displayName: currentUser.displayName || currentUser.username,
        avatarUrl: currentUser.avatarUrl,
      },
      storyId,
      chapterId,
      parentId: parentComment?.id || null,
      content: trimmedContent,
      timestamp: serverTimestamp(),
      likes: 0,
      isSpoiler: spoilerFlag,
    };

    if (quote && !parentComment) {
      commentData.quote = quote;
    }

    const storyRef = doc(db, 'stories', storyId);
    let resolvedAuthorId: string | null = null;
    let storyTitle = '';

    try {
      await runTransaction(db, async (transaction) => {
        const storySnap = await transaction.get(storyRef);
        if (!storySnap.exists()) throw new Error('Story not found');

        const storyData = storySnap.data() as Story;
        if (storyData.allowComments === false) {
          throw new Error('COMMENTS_DISABLED');
        }
        resolvedAuthorId = storyData.author.id;
        storyTitle = storyData.title;
        const updatedChapters = storyData.chapters.map((ch) => {
          if (ch.id === chapterId) {
            return { ...ch, commentsCount: (ch.commentsCount || 0) + 1 };
          }
          return ch;
        });

        transaction.update(storyRef, { chapters: updatedChapters });
        transaction.set(doc(collection(db, 'comments')), commentData);
      });

      if (parentComment) {
        setExpandedThreadIds((prev) => ({ ...prev, [parentComment.id]: true }));
      }

      showIsland({
        title: parentComment ? 'Reply posted' : 'Comment posted',
        type: 'success',
        image: currentUser.avatarUrl,
      });

      const notified = new Set<string>([currentUser.id]);
      const commentLink = `/stories/${storyId}/read/${chapterId}/comments`;
      const actorSummary = {
        id: currentUser.id,
        username: currentUser.username,
        displayName: currentUser.displayName || currentUser.username,
        avatarUrl: currentUser.avatarUrl || '',
      };

      if (parentComment && parentComment.user.id && !notified.has(parentComment.user.id)) {
        notified.add(parentComment.user.id);
        await addNotification({
          userId: parentComment.user.id,
          type: 'comment_reply',
          message: `replied to your comment on "${storyTitle}": "${trimmedContent.slice(0, 80)}"`,
          link: commentLink,
          actor: actorSummary,
        }).catch(() => {});
      }

      if (resolvedAuthorId && !notified.has(resolvedAuthorId)) {
        notified.add(resolvedAuthorId);
        await addNotification({
          userId: resolvedAuthorId,
          type: 'comment',
          message: `commented on your story "${storyTitle}".`,
          link: commentLink,
          actor: actorSummary,
        }).catch(() => {});
      }

      await notifyMentionedUsers({
        text: trimmedContent,
        actor: currentUser,
        link: commentLink,
        excludeUserIds: Array.from(notified),
        contextLabel: `a comment on "${storyTitle}"`,
      }).catch(() => {});

      dispatchEvent(new CustomEvent('revalidate-story', { detail: { storyId } }));
      return true;
    } catch (error) {
      console.error('Comment submit error:', error);
      toast({ title: 'Could not post comment', variant: 'destructive' });
      return false;
    }
  };

  const handleSubmitTopComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!newComment.trim() || isPostingComment) return;
    setIsPostingComment(true);
    const ok = await postCommentOrReply(newComment, isSpoiler, null);
    setIsPostingComment(false);
    if (ok) {
      setNewComment('');
      setIsSpoiler(false);
    }
  };

  const handleCommentUpdate = async (commentId: string, newContent: string) => {
    const commentRef = doc(db, 'comments', commentId);
    return updateDoc(commentRef, { content: newContent });
  };

  const handleConfirmDelete = async () => {
    const targetId = pendingDeleteId;
    if (!targetId) return;
    setPendingDeleteId(null);

    try {
      const storyRef = doc(db, 'stories', storyId);
      await runTransaction(db, async (transaction) => {
        const storySnap = await transaction.get(storyRef);
        if (!storySnap.exists()) throw new Error('Story not found');

        const storyData = storySnap.data() as Story;
        const updatedChapters = storyData.chapters.map((ch) => {
          if (ch.id === chapterId) {
            return { ...ch, commentsCount: Math.max(0, (ch.commentsCount || 0) - 1) };
          }
          return ch;
        });

        transaction.update(storyRef, { chapters: updatedChapters });
        transaction.delete(doc(db, 'comments', targetId));
      });
      showIsland({ title: 'Comment deleted', type: 'success' });
    } catch {
      toast({ title: 'Could not delete comment', variant: 'destructive' });
    }
  };

  const canWrite = Boolean(!authLoading && currentUser);
  const currentUserDisplay = currentUser?.displayName || currentUser?.username || 'You';

  return (
    <>
      <section className="space-y-5">
        {canWrite && currentUser && (
          <form
            onSubmit={handleSubmitTopComment}
            className="rounded-2xl bg-muted/35 border border-border/60 p-3.5 sm:p-4 space-y-3 focus-within:border-primary/40 transition-colors"
          >
            <div className="flex items-start gap-3">
              <Avatar className="h-9 w-9 border border-border/60 shrink-0 mt-0.5">
                <AvatarImage src={currentUser.avatarUrl} alt={currentUserDisplay} />
                <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                  {currentUserDisplay.substring(0, 1).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <Textarea
                id="comment-textarea"
                placeholder={quote ? 'Share your thought on this line...' : 'Write a comment...'}
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                rows={2}
                disabled={isPostingComment}
                className="min-h-[48px] resize-none rounded-none border-0 border-transparent bg-transparent p-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 text-sm sm:text-[15px] leading-relaxed shadow-none"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40">
              <div className="flex items-center gap-1">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Add emoji"
                      className="h-10 w-10 rounded-full text-muted-foreground hover:text-foreground"
                    >
                      <Smile className="h-4 w-4" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0 border-none shadow-2xl rounded-2xl overflow-hidden" side="top">
                    <EmojiPicker onEmojiClick={(d: EmojiClickData) => setNewComment((prev) => prev + d.emoji)} theme={'dark' as any} />
                  </PopoverContent>
                </Popover>

                <button
                  type="button"
                  onClick={() => setIsSpoiler((prev) => !prev)}
                  className={cn(
                    'h-10 px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium transition-colors',
                    isSpoiler
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                  )}
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  Spoiler
                </button>
              </div>

              <div className="flex items-center gap-2">
                {newComment.trim().length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Clear draft"
                    onClick={() => setNewComment('')}
                    className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
                <Button
                  type="submit"
                  disabled={isPostingComment || !newComment.trim()}
                  className="h-10 px-5 rounded-full text-sm font-medium gap-2"
                >
                  {isPostingComment ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  Post
                </Button>
              </div>
            </div>
          </form>
        )}

        {!authLoading && !currentUser && (
          <div className="rounded-2xl border border-border/60 bg-muted/25 py-5 px-4 text-center">
            <p className="text-sm text-muted-foreground">
              <Link href="/auth/signin" className="text-primary font-medium hover:underline">
                Sign in
              </Link>{' '}
              to leave a comment or reply.
            </p>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <span>Comments</span>
            <span aria-hidden="true" className="text-muted-foreground">·</span>
            <span className="text-muted-foreground font-medium tabular-nums">
              {allComments.length}
            </span>
          </div>

          {topLevelComments.length > 1 && (
            <div className="flex items-center gap-1 p-1 rounded-full bg-muted/50 border border-border/50">
              <button
                type="button"
                onClick={() => setSortOrder('newest')}
                className={cn(
                  'px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap',
                  sortOrder === 'newest'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Newest
              </button>
              <button
                type="button"
                onClick={() => setSortOrder('oldest')}
                className={cn(
                  'px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap',
                  sortOrder === 'oldest'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Oldest
              </button>
            </div>
          )}
        </div>

        {isLoadingComments ? (
          <div className="flex justify-center items-center py-16">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
          </div>
        ) : topLevelComments.length > 0 ? (
          <div className="divide-y divide-border/50">
            {topLevelComments.map((comment) => (
              <CommentItem
                key={comment.id}
                comment={comment}
                allComments={allComments}
                storyAuthorId={storyAuthorId}
                activeReplyTargetId={activeReplyTarget?.id || null}
                onStartReply={(target) => setActiveReplyTarget(target)}
                onCancelReply={() => setActiveReplyTarget(null)}
                onSubmitReply={async (parentId, content, spoilerFlag) => {
                  const target = allComments.find((c) => c.id === parentId) || activeReplyTarget;
                  return postCommentOrReply(content, spoilerFlag, target || null);
                }}
                onCommentUpdate={handleCommentUpdate}
                onRequestDelete={(id) => setPendingDeleteId(id)}
                expandedThreadIds={expandedThreadIds}
                onToggleThread={(id) =>
                  setExpandedThreadIds((prev) => ({ ...prev, [id]: !prev[id] }))
                }
                canWrite={canWrite}
                currentUserAvatar={currentUser?.avatarUrl}
                currentUserName={currentUserDisplay}
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-16 space-y-2">
            <MessageSquareIcon className="h-10 w-10 mx-auto text-muted-foreground/40" />
            <p className="text-sm font-medium text-foreground">No comments yet</p>
            <p className="text-xs text-muted-foreground">Be the first to share a thought.</p>
          </div>
        )}
      </section>

      <AlertDialog open={Boolean(pendingDeleteId)} onOpenChange={(open) => { if (!open) setPendingDeleteId(null); }}>
        <AlertDialogContent className="rounded-2xl border border-border shadow-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete comment?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove your comment.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full px-5">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-full px-6"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}