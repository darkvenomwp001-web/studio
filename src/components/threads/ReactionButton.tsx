'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ReactionType, Reaction } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ThumbsUp } from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  increment,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { ScrollArea } from '../ui/scroll-area';
import Link from 'next/link';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

const REACTION_OPTIONS = [
  { type: 'like' as const, emoji: '👍', label: 'Like', color: 'text-sky-500' },
  { type: 'love' as const, emoji: '❤️', label: 'Love', color: 'text-rose-500' },
  { type: 'haha' as const, emoji: '😂', label: 'Haha', color: 'text-amber-500' },
  { type: 'happy' as const, emoji: '😊', label: 'Warm', color: 'text-amber-400' },
  { type: 'sad' as const, emoji: '😢', label: 'Moved', color: 'text-blue-400' },
  { type: 'angry' as const, emoji: '😡', label: 'Fierce', color: 'text-orange-600' },
];

function ReactorsList({
  postId,
  parentCollection,
}: {
  postId: string;
  parentCollection: string;
}) {
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!db) return;
    const reactionsColRef = collection(db, parentCollection, postId, 'reactions');
    const unsubscribe = onSnapshot(
      reactionsColRef,
      (snapshot) => {
        const results: Reaction[] = [];
        snapshot.forEach((docSnap) => {
          results.push({ id: docSnap.id, ...docSnap.data() } as Reaction);
        });
        setReactions(results);
        setIsLoading(false);
      },
      () => {
        errorEmitter.emit(
          'permission-error',
          new FirestorePermissionError({
            path: `${parentCollection}/${postId}/reactions`,
            operation: 'list',
          } satisfies SecurityRuleContext)
        );
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [postId, parentCollection]);

  if (isLoading) {
    return (
      <div className="flex justify-center p-8">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    );
  }

  if (reactions.length === 0) {
    return <p className="p-8 text-center text-sm text-muted-foreground">No reactions yet.</p>;
  }

  return (
    <ScrollArea className="max-h-80">
      <div className="space-y-1 p-2">
        {reactions.map((react) => (
          <Link
            href={`/profile/${react.user.id}`}
            key={react.id}
            className="flex items-center gap-3 p-3 rounded-xl hover:bg-muted transition-colors group"
          >
            <div className="relative">
              <Avatar className="h-10 w-10 border border-border/40">
                <AvatarImage src={react.user.avatarUrl} alt={react.user.displayName} />
                <AvatarFallback>
                  {(react.user.username || 'U').substring(0, 1).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="absolute -bottom-1 -right-1 bg-background rounded-full p-0.5 shadow-sm border border-border/30 flex items-center justify-center">
                {REACTION_OPTIONS.find((o) => o.type === react.type) && (
                  <span className="text-xs">
                    {REACTION_OPTIONS.find((o) => o.type === react.type)!.emoji}
                  </span>
                )}
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm text-foreground truncate">
                @{react.user.username}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {react.user.displayName || react.user.username}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </ScrollArea>
  );
}

interface ReactionButtonProps {
  postId: string;
  authorId?: string;
  parentCollection?: 'feedPosts' | 'broadcasts' | 'annotations';
  initialReactionsCount: number;
  reactionCounts?: Record<string, number>;
  compact?: boolean;
}

export default function ReactionButton({
  postId,
  authorId,
  parentCollection = 'feedPosts',
  initialReactionsCount,
  reactionCounts = {},
  compact = false,
}: ReactionButtonProps) {
  const { user, addNotification } = useAuth();
  const { toast } = useToast();
  const [userReaction, setUserReaction] = useState<ReactionType | null>(null);
  const [liveReactionsCount, setLiveReactionsCount] = useState(initialReactionsCount);
  const [liveReactionCounts, setLiveReactionCounts] = useState(reactionCounts);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  const longPressTimer = useRef<NodeJS.Timeout | null>(null);
  const openedViaLongPressRef = useRef(false);

  useEffect(() => {
    if (!user || !postId || !db || !auth?.currentUser) return;
    const reactionRef = doc(db, parentCollection, postId, 'reactions', user.id);
    return onSnapshot(
      reactionRef,
      (docSnap) => {
        setUserReaction(docSnap.exists() ? (docSnap.data().type as ReactionType) : null);
      },
      () => {}
    );
  }, [postId, user?.id, parentCollection]);

  useEffect(() => {
    if (!postId || !db) return;
    const postRef = doc(db, parentCollection, postId);
    return onSnapshot(
      postRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setLiveReactionsCount(data.reactionsCount || 0);
          setLiveReactionCounts(data.reactionCounts || {});
        }
      },
      () => {}
    );
  }, [postId, parentCollection]);

  const handleReaction = async (type: ReactionType) => {
    if (!user || user.isAnonymous || !db) {
      toast({ title: 'Please sign in to react.' });
      return;
    }

    setIsProcessing(true);
    setIsPickerOpen(false);

    const postRef = doc(db, parentCollection, postId);
    const reactionRef = doc(db, parentCollection, postId, 'reactions', user.id);
    let wasNewReaction = false;

    try {
      await runTransaction(db, async (transaction) => {
        const reactionDoc = await transaction.get(reactionRef);
        const postDoc = await transaction.get(postRef);

        if (!postDoc.exists()) throw new Error('Target document does not exist.');

        if (reactionDoc.exists()) {
          const existingType = reactionDoc.data().type;
          if (existingType === type) {
            transaction.delete(reactionRef);
            transaction.update(postRef, {
              reactionsCount: increment(-1),
              [`reactionCounts.${existingType}`]: increment(-1),
            });
          } else {
            transaction.update(reactionRef, { type, timestamp: serverTimestamp() });
            transaction.update(postRef, {
              [`reactionCounts.${existingType}`]: increment(-1),
              [`reactionCounts.${type}`]: increment(1),
            });
          }
          wasNewReaction = false;
        } else {
          transaction.set(
            reactionRef,
            {
              userId: user.id,
              type,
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
          transaction.update(postRef, {
            reactionsCount: increment(1),
            [`reactionCounts.${type}`]: increment(1),
          });
          wasNewReaction = true;
        }
      });

      if (wasNewReaction && authorId && authorId !== user.id) {
        addNotification({
          userId: authorId,
          type: 'reaction',
          message: `reacted (${REACTION_OPTIONS.find((o) => o.type === type)?.emoji || type}) to your thread.`,
          link: `/threads?postId=${postId}`,
          actor: {
            id: user.id,
            username: user.username,
            displayName: user.displayName,
            avatarUrl: user.avatarUrl,
          },
        }).catch(() => {});
      }
    } catch {
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({
          path: reactionRef.path,
          operation: 'write',
          requestResourceData: { type },
        } satisfies SecurityRuleContext)
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDefaultToggle = () => {
    if (openedViaLongPressRef.current) {
      openedViaLongPressRef.current = false;
      return;
    }
    handleReaction(userReaction || 'like');
  };

  const startPress = () => {
    openedViaLongPressRef.current = false;
    longPressTimer.current = setTimeout(() => {
      openedViaLongPressRef.current = true;
      setIsPickerOpen(true);
    }, 450);
  };

  const endPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const currentOption = REACTION_OPTIONS.find((o) => o.type === userReaction);
  const summaryIcons = useMemo(() => {
    return REACTION_OPTIONS.filter((o) => (liveReactionCounts[o.type] || 0) > 0)
      .sort((a, b) => (liveReactionCounts[b.type] || 0) - (liveReactionCounts[a.type] || 0))
      .slice(0, 3);
  }, [liveReactionCounts]);

  return (
    <div className="flex items-center gap-1">
      <Popover open={isPickerOpen} onOpenChange={setIsPickerOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn(
              compact
                ? 'h-8 px-2 gap-1 rounded-md transition-colors text-xs font-medium'
                : 'min-h-[44px] px-3 gap-2 rounded-xl transition-all text-xs font-semibold',
              currentOption
                ? 'bg-primary/10 text-primary'
                : 'text-muted-foreground hover:text-primary hover:bg-primary/5'
            )}
            disabled={isProcessing}
            onClick={handleDefaultToggle}
            onMouseDown={startPress}
            onMouseUp={endPress}
            onMouseLeave={endPress}
            onTouchStart={startPress}
            onTouchEnd={endPress}
          >
            {isProcessing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : currentOption ? (
              <>
                <span className="text-base">{currentOption.emoji}</span>
                <span className={currentOption.color}>{currentOption.label}</span>
              </>
            ) : (
              <>
                <ThumbsUp className="h-4 w-4" />
                <span>Like</span>
              </>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="start"
          sideOffset={8}
          className={cn(
            'w-fit p-1.5 border shadow-lg',
            compact
              ? 'rounded-lg bg-popover border-border'
              : 'rounded-full bg-background/95 backdrop-blur-2xl border-border/60 shadow-2xl'
          )}
        >
          <div className="flex items-center gap-1">
            {REACTION_OPTIONS.map((option) => (
              <button
                type="button"
                key={option.type}
                title={option.label}
                onClick={() => handleReaction(option.type)}
                className={cn(
                  'h-10 w-10 rounded-full flex items-center justify-center transition-transform hover:scale-125 active:scale-95',
                  userReaction === option.type && 'bg-primary/15 ring-1 ring-primary'
                )}
              >
                <span className="text-xl select-none">{option.emoji}</span>
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>

      {liveReactionsCount > 0 && (
        <Dialog>
          <DialogTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={cn(
                'font-semibold text-xs text-muted-foreground hover:text-foreground tabular-nums',
                compact
                  ? 'h-8 px-1.5 gap-1 rounded-md'
                  : 'min-h-[44px] px-2.5 gap-1.5 rounded-xl'
              )}
            >
              <span className="flex -space-x-1">
                {summaryIcons.map((o) => (
                  <span key={o.type} className="text-xs">
                    {o.emoji}
                  </span>
                ))}
              </span>
              <span>{liveReactionsCount}</span>
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-sm rounded-3xl">
            <DialogHeader>
              <DialogTitle className="font-headline text-xl">Reactions</DialogTitle>
              <DialogDescription className="sr-only">
                Users who reacted to this post
              </DialogDescription>
            </DialogHeader>
            <ReactorsList postId={postId} parentCollection={parentCollection} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
