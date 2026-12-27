'use client';

import { useState, useEffect, FormEvent, useMemo, useRef } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Loader2,
  Send,
  EllipsisVertical,
  Edit3,
  Trash2,
  Save,
  Reply,
  X,
} from 'lucide-react';
import type { Comment as CommentType } from '@/types';
import { formatDistanceToNow } from 'date-fns';
import { useAuth } from '@/hooks/useAuth';
import { db } from '@/lib/firebase';
import {
  collection,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
  doc,
  limit,
  runTransaction,
  updateDoc,
} from 'firebase/firestore';
import Link from 'next/link';
import { useToast } from '@/hooks/use-toast';
import { ScrollArea } from '../ui/scroll-area';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import { notifyMentionedUsers } from '@/lib/notifyFollowers';
import { cn } from '@/lib/utils';
import { isAppOwner as checkAppOwner } from '@/lib/ownership';

interface ThreadCommentProps {
  comment: CommentType;
  allComments: CommentType[];
  isReply?: boolean;
  onReply: (comment: CommentType) => void;
  onUpdate: (commentId: string, content: string) => Promise<void>;
  onRequestDelete: (commentId: string) => void;
}

function ThreadCommentItem({
  comment,
  allComments,
  isReply = false,
  onReply,
  onUpdate,
  onRequestDelete,
}: ThreadCommentProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [isEditing, setIsEditing] = useState(false);
  const [editedContent, setEditedContent] = useState(comment.content);
  const [isProcessing, setIsProcessing] = useState(false);

  const isCommentAuthor = user?.id === comment.user.id;
  const isAppOwner = checkAppOwner(user);
  const canManage = isCommentAuthor || isAppOwner;

  const childReplies = useMemo(
    () => allComments.filter((c) => c.parentId === comment.id),
    [allComments, comment.id]
  );

  const handleUpdate = async () => {
    if (!editedContent.trim() || editedContent === comment.content) {
      setIsEditing(false);
      return;
    }
    setIsProcessing(true);
    try {
      await onUpdate(comment.id, editedContent.trim());
      setIsEditing(false);
      toast({ title: 'Comment updated' });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className={cn('space-y-2.5 min-w-0', isReply && 'ml-4 sm:ml-8 pl-2.5 sm:pl-3 border-l border-border/50')}>
      <div className="flex gap-2.5 sm:gap-3 group min-w-0">
        <Link href={`/profile/${comment.user.id}`} className="shrink-0">
          <Avatar className={cn('border border-border/40', isReply ? 'h-7 w-7' : 'h-8 w-8')}>
            <AvatarImage src={comment.user.avatarUrl} alt={comment.user.username} />
            <AvatarFallback>
              {comment.user.username.substring(0, 1).toUpperCase()}
            </AvatarFallback>
          </Avatar>
        </Link>
        <div className="flex-1 min-w-0">
          <div className="bg-muted/60 border border-border/30 p-3 rounded-2xl relative">
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <Link
                  href={`/profile/${comment.user.id}`}
                  className="font-semibold text-xs hover:underline truncate"
                >
                  {comment.user.displayName || `@${comment.user.username}`}
                </Link>
                <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                  ·{' '}
                  {comment.timestamp?.toDate
                    ? formatDistanceToNow(comment.timestamp.toDate(), { addSuffix: true })
                    : 'Just now'}
                </span>
              </div>

              {canManage && !isEditing && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Comment options"
                      className="h-8 w-8 text-muted-foreground hover:text-foreground shrink-0"
                    >
                      <EllipsisVertical className="h-3.5 w-3.5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-36 rounded-xl">
                    <DropdownMenuItem onClick={() => setIsEditing(true)} className="gap-2 text-xs">
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => onRequestDelete(comment.id)}
                      className="text-destructive focus:bg-destructive/10 focus:text-destructive gap-2 text-xs"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>

            {isEditing ? (
              <div className="space-y-2 mt-1">
                <Textarea
                  value={editedContent}
                  onChange={(e) => setEditedContent(e.target.value)}
                  className="min-h-[60px] text-sm bg-background rounded-xl"
                  disabled={isProcessing}
                />
                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setIsEditing(false)}
                    disabled={isProcessing}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleUpdate}
                    disabled={isProcessing || !editedContent.trim()}
                  >
                    {isProcessing ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Save className="h-3 w-3 mr-1" />
                    )}
                    Save
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-foreground/90 whitespace-pre-line break-words [overflow-wrap:anywhere] leading-relaxed">
                {comment.content}
              </p>
            )}
          </div>

          {!isEditing && user && (
            <div className="mt-1 px-1">
              <button
                type="button"
                onClick={() => onReply(comment)}
                className="text-[11px] font-semibold text-muted-foreground hover:text-primary inline-flex items-center gap-1 py-1"
              >
                <Reply className="h-3 w-3" /> Reply
              </button>
            </div>
          )}
        </div>
      </div>

      {childReplies.map((reply) => (
        <ThreadCommentItem
          key={reply.id}
          comment={reply}
          allComments={allComments}
          isReply
          onReply={onReply}
          onUpdate={onUpdate}
          onRequestDelete={onRequestDelete}
        />
      ))}
    </div>
  );
}

interface ThreadPostCommentsProps {
  postId: string;
  postAuthorId?: string;
  parentCollection?: string;
}

export default function ThreadPostComments({
  postId,
  postAuthorId,
  parentCollection = 'feedPosts',
}: ThreadPostCommentsProps) {
  const { user: currentUser, addNotification, loading: authLoading } = useAuth();
  const [newComment, setNewComment] = useState('');
  const [comments, setComments] = useState<CommentType[]>([]);
  const [isLoadingComments, setIsLoadingComments] = useState(true);
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [replyingTo, setReplyingTo] = useState<CommentType | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (!postId || !db) {
      setIsLoadingComments(false);
      return;
    }
    setIsLoadingComments(true);
    const commentsQuery = query(
      collection(db, parentCollection, postId, 'comments'),
      orderBy('timestamp', 'asc'),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      commentsQuery,
      (querySnapshot) => {
        const fetchedComments = querySnapshot.docs.map(
          (docSnap) => ({ id: docSnap.id, ...docSnap.data() } as CommentType)
        );
        setComments(fetchedComments);
        setIsLoadingComments(false);
      },
      () => {
        errorEmitter.emit(
          'permission-error',
          new FirestorePermissionError({
            path: `${parentCollection}/${postId}/comments`,
            operation: 'list',
          } satisfies SecurityRuleContext)
        );
        setIsLoadingComments(false);
      }
    );

    return () => unsubscribe();
  }, [postId, parentCollection]);

  const topLevelComments = useMemo(
    () => comments.filter((c) => !c.parentId),
    [comments]
  );

  const handleStartReply = (target: CommentType) => {
    setReplyingTo(target);
    if (!newComment.includes(`@${target.user.username}`)) {
      setNewComment(`@${target.user.username} ${newComment}`.trimStart());
    }
    textareaRef.current?.focus();
  };

  const handleSubmitComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser || !newComment.trim() || !postId || !db) return;

    setIsPostingComment(true);
    const cleanText = newComment.trim();
    const commentData: any = {
      user: {
        id: currentUser.id,
        username: currentUser.username,
        displayName: currentUser.displayName || currentUser.username,
        avatarUrl: currentUser.avatarUrl || '',
      },
      content: cleanText,
      parentId: replyingTo ? (replyingTo.parentId || replyingTo.id) : null,
      timestamp: serverTimestamp(),
    };

    const postRef = doc(db, parentCollection, postId);
    const commentsRef = collection(postRef, 'comments');

    try {
      await runTransaction(db, async (transaction) => {
        const postDoc = await transaction.get(postRef);
        if (!postDoc.exists()) throw new Error('Post does not exist.');
        const newCommentsCount = (postDoc.data().commentsCount || 0) + 1;
        transaction.update(postRef, { commentsCount: newCommentsCount });
        transaction.set(doc(commentsRef), commentData);
      });

      const linkPath = `/threads?postId=${postId}`;
      const actorSummary = {
        id: currentUser.id,
        username: currentUser.username,
        displayName: currentUser.displayName,
        avatarUrl: currentUser.avatarUrl,
      };
      const notifiedIds = [currentUser.id];

      if (replyingTo && replyingTo.user.id !== currentUser.id) {
        notifiedIds.push(replyingTo.user.id);
        addNotification({
          userId: replyingTo.user.id,
          type: 'comment_reply',
          message: `replied to your comment: "${cleanText.slice(0, 60)}"`,
          link: linkPath,
          actor: actorSummary,
        }).catch(() => {});
      }

      if (postAuthorId && !notifiedIds.includes(postAuthorId)) {
        notifiedIds.push(postAuthorId);
        addNotification({
          userId: postAuthorId,
          type: 'comment',
          message: `commented on your thread: "${cleanText.slice(0, 60)}"`,
          link: linkPath,
          actor: actorSummary,
        }).catch(() => {});
      }

      if (cleanText.includes('@')) {
        notifyMentionedUsers({
          text: cleanText,
          actor: actorSummary,
          link: linkPath,
          contextLabel: 'in a thread comment',
          excludeUserIds: notifiedIds,
        }).catch(() => {});
      }

      setNewComment('');
      setReplyingTo(null);
      toast({ title: 'Comment posted' });
    } catch {
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({
          path: `${parentCollection}/${postId}/comments`,
          operation: 'create',
          requestResourceData: commentData,
        } satisfies SecurityRuleContext)
      );
    } finally {
      setIsPostingComment(false);
    }
  };

  const handleUpdateComment = async (commentId: string, content: string) => {
    if (!db) return;
    const commentRef = doc(db, parentCollection, postId, 'comments', commentId);
    try {
      await updateDoc(commentRef, { content, updatedAt: serverTimestamp() });
    } catch {
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({
          path: commentRef.path,
          operation: 'update',
          requestResourceData: { content },
        } satisfies SecurityRuleContext)
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetId || !db) return;
    const postRef = doc(db, parentCollection, postId);
    const commentRef = doc(db, parentCollection, postId, 'comments', deleteTargetId);

    try {
      await runTransaction(db, async (transaction) => {
        const postDoc = await transaction.get(postRef);
        if (!postDoc.exists()) throw new Error('Post not found');
        const newCount = Math.max(0, (postDoc.data().commentsCount || 0) - 1);
        transaction.update(postRef, { commentsCount: newCount });
        transaction.delete(commentRef);
      });
      toast({ title: 'Comment deleted' });
    } catch {
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({
          path: commentRef.path,
          operation: 'delete',
        } satisfies SecurityRuleContext)
      );
    } finally {
      setDeleteTargetId(null);
    }
  };

  return (
    <>
      <div className="flex flex-col h-[62dvh] max-h-[520px] min-w-0 w-full">
        <ScrollArea className="flex-1 pr-2 sm:pr-3 min-w-0">
          <div className="space-y-4 pb-4 min-w-0">
            {isLoadingComments ? (
              <div className="flex justify-center items-center py-10">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : topLevelComments.length > 0 ? (
              topLevelComments.map((comment) => (
                <ThreadCommentItem
                  key={comment.id}
                  comment={comment}
                  allComments={comments}
                  onReply={handleStartReply}
                  onUpdate={handleUpdateComment}
                  onRequestDelete={setDeleteTargetId}
                />
              ))
            ) : (
              <p className="text-muted-foreground text-center py-12 text-sm">
                No replies yet. Start the conversation below.
              </p>
            )}
          </div>
        </ScrollArea>

        <div className="mt-3 pt-3 border-t border-border/40 space-y-2 min-w-0">
          {replyingTo && (
            <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-primary/10 text-xs">
              <span className="text-primary font-medium truncate">
                Replying to @{replyingTo.user.username}
              </span>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                className="text-muted-foreground hover:text-foreground shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {!authLoading && currentUser ? (
            <form onSubmit={handleSubmitComment} className="flex items-end gap-2 min-w-0 w-full">
              <Avatar className="h-8 w-8 border shrink-0 mb-1">
                <AvatarImage src={currentUser.avatarUrl} alt={currentUser.displayName} />
                <AvatarFallback>
                  {currentUser.username?.substring(0, 1).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <Textarea
                ref={textareaRef}
                placeholder="Write a reply..."
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] max-h-28 text-sm rounded-2xl bg-muted/40 border-border/40 resize-none"
                rows={1}
                disabled={isPostingComment}
              />
              <Button
                type="submit"
                size="icon"
                className="rounded-full shrink-0 h-11 w-11 shadow-md"
                disabled={isPostingComment || !newComment.trim()}
              >
                {isPostingComment ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </form>
          ) : (
            <p className="text-muted-foreground text-center text-sm py-2">
              <Link href="/auth/signin" className="text-primary font-semibold hover:underline">
                Sign in
              </Link>{' '}
              to join the conversation.
            </p>
          )}
        </div>
      </div>

      <AlertDialog open={!!deleteTargetId} onOpenChange={(o) => !o && setDeleteTargetId(null)}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-headline text-xl">Delete comment?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. The comment will be permanently removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-[44px] rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-[44px] rounded-xl bg-destructive hover:bg-destructive/90 px-6"
              onClick={handleConfirmDelete}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
