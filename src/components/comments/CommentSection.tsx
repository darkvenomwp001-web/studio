'use client';

import { useState, useEffect, useMemo, useRef, FormEvent, ChangeEvent } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import {
  MessageSquare as MessageSquareIcon,
  Loader2,
  Edit3,
  Trash2,
  MoreHorizontal,
  Smile,
  EyeOff,
  X,
  ImagePlus,
  AtSign,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Quote,
  Search,
} from 'lucide-react';
import type { Comment as CommentType, Story, UserSummary } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { db } from '@/lib/firebase';
import { uploadToCloudinary } from '@/lib/cloudinary';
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
  getDocs,
  limit,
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
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import dynamic from 'next/dynamic';
import type { EmojiClickData } from 'emoji-picker-react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const EmojiPicker = dynamic(() => import('emoji-picker-react'), {
  ssr: false,
  loading: () => (
    <div className="w-[300px] h-[340px] flex items-center justify-center bg-popover">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    </div>
  ),
});

const CommentGifPicker = dynamic(() => import('@/components/comments/CommentGifPicker'), {
  ssr: false,
  loading: () => (
    <div className="mb-2.5 h-44 rounded-2xl border border-border/70 bg-popover flex items-center justify-center">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    </div>
  ),
});

const QUICK_REACTION_EMOJIS = ['😜', '🥺', '😁', '🥰', '😂', '😳', '😏'];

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

function extractChapterLines(htmlOrText?: string): string[] {
  if (!htmlOrText) return [];
  const withBreaks = htmlOrText
    .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  return withBreaks
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 6);
}

function renderCommentTextWithMentions(text: string) {
  if (!text) return null;
  const parts = text.split(/(@[a-zA-Z0-9_.-]{2,30})/g);
  return parts.map((part, idx) => {
    if (/^@[a-zA-Z0-9_.-]{2,30}$/.test(part)) {
      return (
        <span key={idx} className="font-medium text-primary">
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

interface CommentItemProps {
  comment: CommentType;
  allComments: CommentType[];
  storyAuthorId?: string;
  depth?: number;
  activeReplyTargetId: string | null;
  onStartReply: (comment: CommentType) => void;
  onCommentUpdate: (commentId: string, newContent: string) => Promise<void>;
  onRequestDelete: (commentId: string) => void;
  onPreviewImage: (url: string) => void;
  expandedThreadIds: Record<string, boolean>;
  onToggleThread: (commentId: string) => void;
  canWrite: boolean;
}

function CommentItem({
  comment,
  allComments,
  storyAuthorId,
  depth = 0,
  activeReplyTargetId,
  onStartReply,
  onCommentUpdate,
  onRequestDelete,
  onPreviewImage,
  expandedThreadIds,
  onToggleThread,
  canWrite,
}: CommentItemProps) {
  const { user: currentUser } = useAuth();
  const { showIsland } = useDynamicIsland();
  const { toast } = useToast();

  const [isEditing, setIsEditing] = useState(false);
  const [editedContent, setEditedContent] = useState(comment.content || '');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isRevealed, setIsRevealed] = useState(!comment.isSpoiler);

  const replies = useMemo(
    () =>
      allComments
        .filter((c) => c.parentId === comment.id)
        .sort((a, b) => {
          const timeA = a.timestamp instanceof Timestamp ? a.timestamp.toMillis() : new Date(a.timestamp || 0).getTime();
          const timeB = b.timestamp instanceof Timestamp ? b.timestamp.toMillis() : new Date(b.timestamp || 0).getTime();
          return timeA - timeB;
        }),
    [allComments, comment.id]
  );

  const showReplies = Boolean(expandedThreadIds[comment.id]);
  const isOwner = currentUser?.id === comment.user.id;
  const isStoryAuthor = Boolean(storyAuthorId && comment.user.id === storyAuthorId);
  const isReplyingHere = activeReplyTargetId === comment.id;
  const hasMedia = Boolean(comment.imageUrl || comment.gifUrl);

  useEffect(() => {
    if (!isEditing) {
      setEditedContent(comment.content || '');
    }
  }, [comment.content, isEditing]);

  const handleSaveEdit = async () => {
    const trimmed = editedContent.trim();
    if (!trimmed && !hasMedia) {
      toast({ title: 'Comment cannot be empty', variant: 'destructive' });
      return;
    }
    if (trimmed === (comment.content || '')) {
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

  const authorDisplay = comment.user.displayName || comment.user.username || 'Reader';
  const mediaSrc = comment.gifUrl || comment.imageUrl;

  return (
    <div className={cn('flex gap-3', depth === 0 ? 'py-3.5' : 'pt-3 pb-1')}>
      <Link href={`/profile/${comment.user.id}`} className="shrink-0 mt-0.5">
        <Avatar className={cn('border border-border/50', depth === 0 ? 'h-9 w-9' : 'h-7 w-7')}>
          <AvatarImage src={comment.user.avatarUrl} alt={authorDisplay} />
          <AvatarFallback className="text-xs font-semibold bg-muted text-foreground">
            {authorDisplay.substring(0, 2).toUpperCase()}
          </AvatarFallback>
        </Avatar>
      </Link>

      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap leading-tight">
            <Link
              href={`/profile/${comment.user.id}`}
              className="text-[13px] font-medium text-muted-foreground hover:text-foreground hover:underline truncate max-w-[200px] sm:max-w-xs"
            >
              {authorDisplay}
            </Link>
            {isStoryAuthor && (
              <>
                <span aria-hidden="true" className="text-muted-foreground/60 text-xs">·</span>
                <span className="text-xs font-medium text-primary">Author</span>
              </>
            )}
            {comment.isSpoiler && (
              <>
                <span aria-hidden="true" className="text-muted-foreground/60 text-xs">·</span>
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
                  className="h-8 w-8 -mr-2 -mt-1 rounded-full text-muted-foreground hover:text-foreground shrink-0"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="rounded-xl border-border/60 min-w-[140px]">
                <DropdownMenuItem
                  onClick={() => {
                    setEditedContent(comment.content || '');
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
              rows={2}
              className="text-sm bg-muted/40 border-border/60 focus-visible:ring-primary/30 rounded-xl"
              disabled={isSavingEdit}
            />
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={handleSaveEdit}
                disabled={isSavingEdit}
                className="rounded-full px-4 h-8 text-xs"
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
                className="rounded-full px-3 h-8 text-xs"
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-1 space-y-2">
            {comment.quote && (
              <div className="rounded-xl bg-muted/40 border border-border/50 px-3 py-2">
                <p className="text-xs italic text-muted-foreground line-clamp-2 font-serif">
                  “{comment.quote}”
                </p>
              </div>
            )}

            <div className="relative">
              <div
                className={cn(
                  'space-y-2 transition-all duration-300',
                  comment.isSpoiler && !isRevealed && 'blur-md select-none opacity-40 pointer-events-none'
                )}
              >
                {comment.content && (
                  <p className="text-[14.5px] sm:text-[15px] text-foreground whitespace-pre-line break-words leading-snug">
                    {renderCommentTextWithMentions(comment.content)}
                  </p>
                )}

                {mediaSrc && (
                  <div className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => onPreviewImage(mediaSrc)}
                      className="block rounded-2xl overflow-hidden border border-border/50 bg-muted/30 max-w-[230px] sm:max-w-[260px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <img
                        src={mediaSrc}
                        alt={comment.gifUrl ? 'Comment GIF' : 'Comment photo'}
                        loading="lazy"
                        className="max-h-60 w-auto object-cover"
                      />
                    </button>
                  </div>
                )}
              </div>

              {comment.isSpoiler && !isRevealed && (
                <button
                  type="button"
                  onClick={() => setIsRevealed(true)}
                  className="absolute inset-0 flex items-center justify-center rounded-xl cursor-pointer min-h-[44px]"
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
          <div className="flex items-center gap-4 mt-1">
            <span className="text-xs text-muted-foreground tabular-nums">
              {formatCompactTime(comment.timestamp)}
            </span>
            {canWrite && (
              <button
                type="button"
                onClick={() => onStartReply(comment)}
                className={cn(
                  'min-h-[32px] px-1 inline-flex items-center text-xs font-medium transition-colors rounded',
                  isReplyingHere ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                Reply
              </button>
            )}
          </div>
        )}

        {replies.length > 0 && (
          <button
            type="button"
            onClick={() => onToggleThread(comment.id)}
            className="mt-1 min-h-[34px] inline-flex items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <span className="w-5 h-px bg-border" aria-hidden="true" />
            <span>
              {showReplies
                ? 'Hide replies'
                : `View ${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}`}
            </span>
            {showReplies ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        )}

        {showReplies && replies.length > 0 && (
          <div className="mt-0.5 space-y-0.5">
            {replies.map((reply) => (
              <CommentItem
                key={reply.id}
                comment={reply}
                allComments={allComments}
                storyAuthorId={storyAuthorId}
                depth={depth + 1}
                activeReplyTargetId={activeReplyTargetId}
                onStartReply={onStartReply}
                onCommentUpdate={onCommentUpdate}
                onRequestDelete={onRequestDelete}
                onPreviewImage={onPreviewImage}
                expandedThreadIds={expandedThreadIds}
                onToggleThread={onToggleThread}
                canWrite={canWrite}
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
  storyAuthor?: UserSummary;
  chapterContent?: string;
  chapterTitle?: string;
  chapterOrder?: number;
}

export default function CommentSection({
  storyId,
  chapterId,
  quote,
  storyAuthorId,
  storyAuthor,
  chapterContent,
  chapterOrder,
}: CommentSectionProps) {
  const { user: currentUser, addNotification, loading: authLoading } = useAuth();
  const { showIsland } = useDynamicIsland();
  const { toast } = useToast();

  const [draftText, setDraftText] = useState('');
  const [attachedImageUrl, setAttachedImageUrl] = useState<string | null>(null);
  const [attachedGifUrl, setAttachedGifUrl] = useState<string | null>(null);
  const [selectedQuote, setSelectedQuote] = useState<string | null>(quote || null);
  const [isSpoiler, setIsSpoiler] = useState(false);

  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [activeSubPanel, setActiveSubPanel] = useState<'none' | 'gif' | 'quote'>('none');
  const [emojiPopoverOpen, setEmojiPopoverOpen] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  const [allComments, setAllComments] = useState<CommentType[]>([]);
  const [isLoadingComments, setIsLoadingComments] = useState(true);
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [activeReplyTarget, setActiveReplyTarget] = useState<CommentType | null>(null);
  const [expandedThreadIds, setExpandedThreadIds] = useState<Record<string, boolean>>({});
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  const [quoteSearch, setQuoteSearch] = useState('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [remoteMentionUsers, setRemoteMentionUsers] = useState<UserSummary[]>([]);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSelectedQuote(quote || null);
  }, [quote]);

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

  const chapterLines = useMemo(() => extractChapterLines(chapterContent), [chapterContent]);

  const filteredChapterLines = useMemo(() => {
    const q = quoteSearch.trim().toLowerCase();
    if (!q) return chapterLines.slice(0, 60);
    return chapterLines.filter((line) => line.toLowerCase().includes(q)).slice(0, 40);
  }, [chapterLines, quoteSearch]);

  // Build local candidate pool for @mentions (story author + chapter commenters)
  const localMentionCandidates = useMemo(() => {
    const map = new Map<string, UserSummary>();
    if (storyAuthor?.id && storyAuthor.id !== currentUser?.id && storyAuthor.username) {
      map.set(storyAuthor.id, storyAuthor);
    }
    allComments.forEach((c) => {
      if (c.user?.id && c.user.id !== currentUser?.id && c.user.username) {
        map.set(c.user.id, c.user);
      }
    });
    return Array.from(map.values());
  }, [storyAuthor, allComments, currentUser?.id]);

  // Detect active @mention query at end of cursor/draft
  useEffect(() => {
    if (!isComposerOpen) {
      setMentionQuery(null);
      return;
    }
    const match = draftText.match(/(?:^|\s)@([a-zA-Z0-9_.-]{0,24})$/);
    if (match) {
      setMentionQuery(match[1].toLowerCase());
    } else {
      setMentionQuery(null);
    }
  }, [draftText, isComposerOpen]);

  // Query Firestore usernames smoothly when typing after @
  useEffect(() => {
    if (mentionQuery === null || mentionQuery.length === 0 || !db) {
      setRemoteMentionUsers([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const usersQ = query(
          collection(db, 'users'),
          where('username', '>=', mentionQuery),
          where('username', '<=', `${mentionQuery}\uf8ff`),
          limit(6)
        );
        const snap = await getDocs(usersQ);
        if (cancelled) return;
        const found: UserSummary[] = snap.docs
          .filter((d) => d.id !== currentUser?.id)
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              username: data.username,
              displayName: data.displayName || data.username,
              avatarUrl: data.avatarUrl,
            };
          })
          .filter((u) => Boolean(u.username));
        setRemoteMentionUsers(found);
      } catch {
        if (!cancelled) setRemoteMentionUsers([]);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [mentionQuery, currentUser?.id]);

  const mentionSuggestions = useMemo(() => {
    if (mentionQuery === null) return [];
    const merged = new Map<string, UserSummary>();
    [...localMentionCandidates, ...remoteMentionUsers].forEach((u) => {
      if (!u.username) return;
      const matches =
        mentionQuery === '' ||
        u.username.toLowerCase().includes(mentionQuery) ||
        (u.displayName || '').toLowerCase().includes(mentionQuery);
      if (matches) {
        merged.set(u.id, u);
      }
    });
    return Array.from(merged.values()).slice(0, 6);
  }, [mentionQuery, localMentionCandidates, remoteMentionUsers]);

  const topLevelComments = useMemo(
    () =>
      allComments
        .filter((comment) => !comment.parentId)
        .sort((a, b) => {
          const timeA = a.timestamp instanceof Timestamp ? a.timestamp.toMillis() : new Date(a.timestamp || 0).getTime();
          const timeB = b.timestamp instanceof Timestamp ? b.timestamp.toMillis() : new Date(b.timestamp || 0).getTime();
          return sortOrder === 'newest' ? timeB - timeA : timeA - timeB;
        }),
    [allComments, sortOrder]
  );

  const focusComposer = () => {
    setIsComposerOpen(true);
    setTimeout(() => {
      textareaRef.current?.focus();
    }, 40);
  };

  const handleInsertMentionTrigger = () => {
    setIsComposerOpen(true);
    setActiveSubPanel('none');
    setDraftText((prev) => {
      if (/(?:^|\s)@[a-zA-Z0-9_.-]*$/.test(prev)) return prev;
      const spacer = prev.length > 0 && !/\s$/.test(prev) ? ' ' : '';
      return `${prev}${spacer}@`;
    });
    setTimeout(() => {
      textareaRef.current?.focus();
    }, 40);
  };

  const handlePickMentionUser = (target: UserSummary) => {
    setDraftText((prev) =>
      prev.replace(/(^|\s)@[a-zA-Z0-9_.-]{0,24}$/, `$1@${target.username} `)
    );
    setMentionQuery(null);
    setTimeout(() => {
      textareaRef.current?.focus();
    }, 20);
  };

  const handlePhotoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentUser) return;

    if (!file.type.startsWith('image/')) {
      toast({ title: 'Please choose an image file', variant: 'destructive' });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: 'Image must be under 10 MB', variant: 'destructive' });
      return;
    }

    setIsComposerOpen(true);
    setActiveSubPanel('none');
    setIsUploadingPhoto(true);
    try {
      const uploadedUrl = await uploadToCloudinary(file, 'image');
      setAttachedImageUrl(uploadedUrl);
      setAttachedGifUrl(null);
    } catch (err: any) {
      toast({
        title: 'Photo upload failed',
        description: err?.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleSelectGif = (gifUrl: string) => {
    setAttachedGifUrl(gifUrl);
    setAttachedImageUrl(null);
    setActiveSubPanel('none');
    focusComposer();
  };

  const canSubmit = Boolean(
    !isUploadingPhoto && (draftText.trim() || attachedImageUrl || attachedGifUrl)
  );

  const handleSubmitComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser || !canSubmit || isPostingComment || !storyId || !chapterId || !db) return;

    const trimmedContent = draftText.trim();
    const parentComment = activeReplyTarget;

    const commentData: Record<string, unknown> = {
      user: {
        id: currentUser.id,
        username: currentUser.username,
        displayName: currentUser.displayName || currentUser.username,
        avatarUrl: currentUser.avatarUrl || '',
      },
      storyId,
      chapterId,
      parentId: parentComment?.id || null,
      content: trimmedContent,
      timestamp: serverTimestamp(),
      likes: 0,
      isSpoiler,
    };

    if (attachedImageUrl) {
      commentData.imageUrl = attachedImageUrl;
    }
    if (attachedGifUrl) {
      commentData.gifUrl = attachedGifUrl;
    }
    if (selectedQuote && !parentComment) {
      commentData.quote = selectedQuote;
    }

    const storyRef = doc(db, 'stories', storyId);
    let resolvedAuthorId: string | null = null;
    let storyTitle = '';

    setIsPostingComment(true);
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

      setDraftText('');
      setAttachedImageUrl(null);
      setAttachedGifUrl(null);
      setIsSpoiler(false);
      setActiveReplyTarget(null);
      setActiveSubPanel('none');
      setMentionQuery(null);
      setIsComposerOpen(false);

      showIsland({
        title: parentComment ? 'Reply posted' : 'Comment posted',
        type: 'success',
        image: currentUser.avatarUrl,
      });

      const previewSnippet =
        trimmedContent.slice(0, 80) || (attachedGifUrl ? 'sent a GIF' : 'shared a photo');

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
          message: `replied to your comment on "${storyTitle}": "${previewSnippet}"`,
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

      if (trimmedContent) {
        await notifyMentionedUsers({
          text: trimmedContent,
          actor: currentUser,
          link: commentLink,
          excludeUserIds: Array.from(notified),
          contextLabel: `a comment on "${storyTitle}"`,
        }).catch(() => {});
      }

      dispatchEvent(new CustomEvent('revalidate-story', { detail: { storyId } }));
    } catch (error) {
      console.error('Comment submit error:', error);
      toast({ title: 'Could not post comment', variant: 'destructive' });
    } finally {
      setIsPostingComment(false);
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

  const handleStartReply = (target: CommentType) => {
    setActiveReplyTarget(target);
    setActiveSubPanel('none');
    focusComposer();
  };

  const canWrite = Boolean(!authLoading && currentUser);
  const currentUserDisplay = currentUser?.displayName || currentUser?.username || 'You';
  const replyAuthorName =
    activeReplyTarget?.user.displayName || activeReplyTarget?.user.username || 'Reader';

  return (
    <>
      <section className="space-y-3">
        {/* TikTok-style centered count & clean sort toggle */}
        <div className="flex items-center justify-center relative py-1">
          <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <span className="tabular-nums">{allComments.length}</span>
            <span>{allComments.length === 1 ? 'comment' : 'comments'}</span>
          </div>

          {topLevelComments.length > 1 && (
            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
              aria-label={`Sort comments (${sortOrder === 'newest' ? 'Newest first' : 'Oldest first'})`}
              title={sortOrder === 'newest' ? 'Newest first' : 'Oldest first'}
              className="absolute right-0 h-9 px-2.5 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>{sortOrder === 'newest' ? 'Newest' : 'Oldest'}</span>
            </button>
          )}
        </div>

        {isLoadingComments ? (
          <div className="flex justify-center items-center py-16">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
          </div>
        ) : topLevelComments.length > 0 ? (
          <div className="divide-y divide-border/40">
            {topLevelComments.map((comment) => (
              <CommentItem
                key={comment.id}
                comment={comment}
                allComments={allComments}
                storyAuthorId={storyAuthorId}
                activeReplyTargetId={activeReplyTarget?.id || null}
                onStartReply={handleStartReply}
                onCommentUpdate={handleCommentUpdate}
                onRequestDelete={(id) => setPendingDeleteId(id)}
                onPreviewImage={(url) => setPreviewImageUrl(url)}
                expandedThreadIds={expandedThreadIds}
                onToggleThread={(id) =>
                  setExpandedThreadIds((prev) => ({ ...prev, [id]: !prev[id] }))
                }
                canWrite={canWrite}
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-16 space-y-2">
            <MessageSquareIcon className="h-10 w-10 mx-auto text-muted-foreground/35" />
            <p className="text-sm font-medium text-foreground">No comments yet</p>
            <p className="text-xs text-muted-foreground">Be the first to react to this part.</p>
          </div>
        )}
      </section>

      {/* Sticky TikTok-style Bottom Comment Composer */}
      <div className="fixed bottom-0 inset-x-0 z-30 pointer-events-none">
        <div className="pointer-events-auto max-w-2xl mx-auto bg-background/95 backdrop-blur-xl border-t border-border/60 shadow-[0_-8px_28px_rgba(0,0,0,0.06)] dark:shadow-[0_-8px_28px_rgba(0,0,0,0.4)] px-3.5 pt-2 pb-[max(0.65rem,env(safe-area-inset-bottom))]">
          {!authLoading && !currentUser ? (
            <Link
              href="/auth/signin"
              className="flex items-center gap-3 py-1 group"
            >
              <Avatar className="h-9 w-9 border border-border/50 shrink-0">
                <AvatarFallback className="bg-muted text-muted-foreground text-xs font-medium">
                  ?
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 h-11 rounded-full bg-muted/65 border border-border/50 px-4 flex items-center text-sm text-muted-foreground group-hover:bg-muted transition-colors">
                Sign in to add comment...
              </div>
            </Link>
          ) : currentUser ? (
            <>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoFileChange}
                className="hidden"
              />

              {!isComposerOpen ? (
                <div className="flex items-center gap-2.5 py-0.5">
                  <Avatar className="h-9 w-9 border border-border/50 shrink-0">
                    <AvatarImage src={currentUser.avatarUrl} alt={currentUserDisplay} />
                    <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                      {currentUserDisplay.substring(0, 1).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>

                  <div className="flex-1 min-w-0 h-11 rounded-full bg-muted/65 hover:bg-muted/85 border border-border/50 pl-4 pr-1.5 flex items-center justify-between gap-1 transition-colors">
                    <button
                      type="button"
                      onClick={focusComposer}
                      className="flex-1 min-w-0 h-full text-left text-sm text-muted-foreground truncate"
                    >
                      {selectedQuote
                        ? 'Comment on this line...'
                        : 'Add comment...'}
                    </button>

                    <div className="flex items-center shrink-0">
                      <button
                        type="button"
                        aria-label="Add photo"
                        onClick={() => photoInputRef.current?.click()}
                        className="h-9 w-9 rounded-full inline-flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <ImagePlus className="h-[18px] w-[18px]" />
                      </button>

                      <button
                        type="button"
                        aria-label="Add GIF"
                        onClick={() => {
                          setIsComposerOpen(true);
                          setActiveSubPanel('gif');
                        }}
                        className="h-9 w-9 rounded-full inline-flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <span className="text-[10px] font-bold tracking-tight border border-current rounded px-1 py-0.5 leading-none">
                          GIF
                        </span>
                      </button>

                      <button
                        type="button"
                        aria-label="Mention reader"
                        onClick={handleInsertMentionTrigger}
                        className="h-9 w-9 rounded-full inline-flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <AtSign className="h-[18px] w-[18px]" />
                      </button>

                      <button
                        type="button"
                        aria-label="Add emoji"
                        onClick={() => {
                          focusComposer();
                          setEmojiPopoverOpen(true);
                        }}
                        className="h-9 w-9 rounded-full inline-flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <Smile className="h-[18px] w-[18px]" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitComment} className="space-y-2">
                  {/* Chapter Line Quote Picker Drawer (New Reader Feature) */}
                  {activeSubPanel === 'quote' && (
                    <div className="mb-2 rounded-2xl border border-border/70 bg-popover text-popover-foreground shadow-xl overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-150">
                      <div className="px-3 pt-2.5 pb-2 border-b border-border/50 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground">
                            Quote a line{chapterOrder ? ` · Part ${chapterOrder}` : ''}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Close line picker"
                            onClick={() => setActiveSubPanel('none')}
                            className="h-7 w-7 rounded-full text-muted-foreground hover:text-foreground"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                        <div className="relative">
                          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <Input
                            value={quoteSearch}
                            onChange={(e) => setQuoteSearch(e.target.value)}
                            placeholder="Find a line in this part..."
                            className="h-8 rounded-full bg-muted/60 border-border/50 pl-8 pr-3 text-xs"
                          />
                        </div>
                      </div>
                      <div className="max-h-48 overflow-y-auto divide-y divide-border/40">
                        {filteredChapterLines.length > 0 ? (
                          filteredChapterLines.map((line, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                setSelectedQuote(line);
                                setActiveSubPanel('none');
                                focusComposer();
                              }}
                              className="w-full text-left px-3.5 py-2.5 text-xs font-serif text-foreground/90 hover:bg-muted/60 transition-colors line-clamp-2"
                            >
                              “{line}”
                            </button>
                          ))
                        ) : (
                          <p className="py-6 text-center text-xs text-muted-foreground">
                            No matching lines found in this part.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Importable GIF Picker Drawer */}
                  {activeSubPanel === 'gif' && (
                    <CommentGifPicker
                      onSelectGif={handleSelectGif}
                      onClose={() => setActiveSubPanel('none')}
                    />
                  )}

                  {/* @Mention Suggestions */}
                  {mentionQuery !== null && mentionSuggestions.length > 0 && (
                    <div className="mb-1.5 rounded-2xl border border-border/70 bg-popover shadow-lg overflow-hidden max-h-44 overflow-y-auto">
                      {mentionSuggestions.map((candidate) => {
                        const isStoryWriter = Boolean(storyAuthorId && candidate.id === storyAuthorId);
                        return (
                          <button
                            key={candidate.id}
                            type="button"
                            onClick={() => handlePickMentionUser(candidate)}
                            className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-muted/60 transition-colors"
                          >
                            <Avatar className="h-7 w-7 border border-border/50 shrink-0">
                              <AvatarImage src={candidate.avatarUrl} alt={candidate.username} />
                              <AvatarFallback className="text-[10px] font-semibold">
                                {(candidate.displayName || candidate.username).substring(0, 1).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-foreground truncate">
                                {candidate.displayName || candidate.username}
                                {isStoryWriter && (
                                  <span className="ml-1.5 text-[11px] font-medium text-primary">
                                    Author
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-muted-foreground truncate">
                                @{candidate.username}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Quick-tap Emoji Reaction Bar */}
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <div className="flex items-center justify-between flex-1 max-w-sm">
                      {QUICK_REACTION_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => {
                            setDraftText((prev) => prev + emoji);
                            textareaRef.current?.focus();
                          }}
                          className="h-8 w-8 rounded-full inline-flex items-center justify-center text-xl hover:scale-110 active:scale-95 transition-transform"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      aria-label="Collapse comment box"
                      onClick={() => {
                        setIsComposerOpen(false);
                        setActiveSubPanel('none');
                        setEmojiPopoverOpen(false);
                      }}
                      className="h-8 w-8 rounded-full inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors shrink-0"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Active Reply Target */}
                  {activeReplyTarget && (
                    <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-muted/50 text-xs text-muted-foreground">
                      <span className="truncate">
                        Replying to <span className="font-medium text-foreground">{replyAuthorName}</span>
                      </span>
                      <button
                        type="button"
                        aria-label="Cancel reply"
                        onClick={() => setActiveReplyTarget(null)}
                        className="text-muted-foreground hover:text-foreground shrink-0"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Attached Quote / Photo / GIF Preview */}
                  {(selectedQuote && !activeReplyTarget) || attachedImageUrl || attachedGifUrl || isUploadingPhoto ? (
                    <div className="flex items-center gap-2.5 flex-wrap">
                      {selectedQuote && !activeReplyTarget && (
                        <div className="flex-1 min-w-[180px] flex items-center justify-between gap-2 rounded-xl bg-muted/50 border border-border/50 px-3 py-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <Quote className="h-3.5 w-3.5 text-primary shrink-0" />
                            <p className="text-xs italic font-serif text-foreground/85 truncate">
                              “{selectedQuote}”
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label="Remove quoted line"
                            onClick={() => setSelectedQuote(null)}
                            className="text-muted-foreground hover:text-foreground shrink-0"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      {(isUploadingPhoto || attachedImageUrl || attachedGifUrl) && (
                        <div className="relative h-16 w-16 rounded-xl overflow-hidden border border-border/60 bg-muted/40 shrink-0 flex items-center justify-center">
                          {isUploadingPhoto ? (
                            <Loader2 className="h-5 w-5 animate-spin text-primary" />
                          ) : (
                            <>
                              <img
                                src={attachedGifUrl || attachedImageUrl || ''}
                                alt="Attached media"
                                className="h-full w-full object-cover"
                              />
                              <button
                                type="button"
                                aria-label="Remove attachment"
                                onClick={() => {
                                  setAttachedImageUrl(null);
                                  setAttachedGifUrl(null);
                                }}
                                className="absolute top-1 right-1 h-5 w-5 rounded-full bg-background/90 text-foreground flex items-center justify-center shadow-sm"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ) : null}

                  {/* Main Text Input Row */}
                  <div className="rounded-2xl bg-muted/60 border border-border/50 px-3 py-2.5 focus-within:border-primary/40 transition-colors">
                    <div className="flex items-start gap-2.5">
                      <Avatar className="h-8 w-8 border border-border/50 shrink-0 mt-0.5">
                        <AvatarImage src={currentUser.avatarUrl} alt={currentUserDisplay} />
                        <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                          {currentUserDisplay.substring(0, 1).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>

                      <Textarea
                        ref={textareaRef}
                        id="comment-textarea"
                        placeholder={
                          activeReplyTarget
                            ? `Reply to ${replyAuthorName}...`
                            : 'Add comment...'
                        }
                        value={draftText}
                        onChange={(e) => setDraftText(e.target.value)}
                        rows={2}
                        disabled={isPostingComment}
                        className="min-h-[40px] max-h-[120px] resize-none rounded-none border-0 border-transparent bg-transparent p-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 text-sm sm:text-[15px] leading-relaxed shadow-none"
                      />
                    </div>
                  </div>

                  {/* Clean Icon Toolbar + Circular Send */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        aria-label="Upload photo"
                        title="Add photo"
                        onClick={() => photoInputRef.current?.click()}
                        disabled={isUploadingPhoto}
                        className="h-9 w-9 rounded-full inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                      >
                        <ImagePlus className="h-[18px] w-[18px]" />
                      </button>

                      <button
                        type="button"
                        aria-label="Add or import GIF"
                        title="GIFs & import GIF"
                        onClick={() =>
                          setActiveSubPanel((prev) => (prev === 'gif' ? 'none' : 'gif'))
                        }
                        className={cn(
                          'h-9 w-9 rounded-full inline-flex items-center justify-center transition-colors',
                          activeSubPanel === 'gif'
                            ? 'bg-primary/15 text-primary'
                            : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                        )}
                      >
                        <span className="text-[10px] font-bold tracking-tight border border-current rounded px-1 py-0.5 leading-none">
                          GIF
                        </span>
                      </button>

                      <button
                        type="button"
                        aria-label="Mention reader"
                        title="Mention @user"
                        onClick={handleInsertMentionTrigger}
                        className="h-9 w-9 rounded-full inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                      >
                        <AtSign className="h-[18px] w-[18px]" />
                      </button>

                      <Popover open={emojiPopoverOpen} onOpenChange={setEmojiPopoverOpen}>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            aria-label="Add emoji"
                            title="Emoji"
                            className={cn(
                              'h-9 w-9 rounded-full inline-flex items-center justify-center transition-colors',
                              emojiPopoverOpen
                                ? 'bg-primary/15 text-primary'
                                : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                            )}
                          >
                            <Smile className="h-[18px] w-[18px]" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent
                          className="w-auto p-0 border-none shadow-2xl rounded-2xl overflow-hidden"
                          side="top"
                          align="start"
                        >
                          <EmojiPicker
                            onEmojiClick={(d: EmojiClickData) => {
                              setDraftText((prev) => prev + d.emoji);
                            }}
                            theme={'auto' as any}
                          />
                        </PopoverContent>
                      </Popover>

                      <button
                        type="button"
                        aria-label="Mark as spoiler"
                        title={isSpoiler ? 'Marked as spoiler' : 'Mark as spoiler'}
                        onClick={() => setIsSpoiler((prev) => !prev)}
                        className={cn(
                          'h-9 w-9 rounded-full inline-flex items-center justify-center transition-colors',
                          isSpoiler
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                        )}
                      >
                        <EyeOff className="h-[18px] w-[18px]" />
                      </button>

                      {chapterLines.length > 0 && !activeReplyTarget && (
                        <button
                          type="button"
                          aria-label="Quote a line from this chapter"
                          title="Quote a line from this chapter"
                          onClick={() =>
                            setActiveSubPanel((prev) => (prev === 'quote' ? 'none' : 'quote'))
                          }
                          className={cn(
                            'h-9 w-9 rounded-full inline-flex items-center justify-center transition-colors',
                            activeSubPanel === 'quote' || Boolean(selectedQuote)
                              ? 'bg-primary/15 text-primary'
                              : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                          )}
                        >
                          <Quote className="h-[17px] w-[17px]" />
                        </button>
                      )}
                    </div>

                    <Button
                      type="submit"
                      size="icon"
                      aria-label="Post comment"
                      disabled={isPostingComment || !canSubmit}
                      className="h-9 w-9 rounded-full shrink-0"
                    >
                      {isPostingComment ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ArrowUp className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </form>
              )}
            </>
          ) : null}
        </div>
      </div>

      {/* Fullscreen Image Lightbox Preview */}
      <Dialog
        open={Boolean(previewImageUrl)}
        onOpenChange={(open) => {
          if (!open) setPreviewImageUrl(null);
        }}
      >
        <DialogContent className="max-w-xl p-2 bg-background/95 backdrop-blur-xl border-border/60 rounded-2xl">
          <DialogTitle className="sr-only">Comment attachment preview</DialogTitle>
          {previewImageUrl && (
            <img
              src={previewImageUrl}
              alt="Full comment attachment"
              className="w-full max-h-[80vh] object-contain rounded-xl"
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(pendingDeleteId)}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteId(null);
        }}
      >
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