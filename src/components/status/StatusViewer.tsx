'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import type { User, StatusUpdate, UserSummary, ReactionType } from '@/types';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  X,
  Pause,
  Play,
  VolumeX,
  Volume2,
  Trash2,
  Repeat,
  Send,
  Loader2,
  Music,
  ChevronUp,
  Plus,
  Star,
  ArrowRight,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import NextImage from 'next/image';
import {
  Timestamp,
  doc,
  deleteDoc,
  updateDoc,
  runTransaction,
  serverTimestamp,
  collection,
  addDoc,
  query,
  where,
  getDocs,
  onSnapshot,
  increment,
} from 'firebase/firestore';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { db } from '@/lib/firebase';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import { Input } from '@/components/ui/input';
import { useRouter } from 'next/navigation';
import { ScrollArea } from '@/components/ui/scroll-area';
import { parseSafeTimestamp } from '@/lib/offline-db';
import { isAppOwner } from '@/lib/ownership';
import { getStatusMediaFilterClass } from '@/lib/statusFilters';
import { formatShelfRatingNumber } from '@/lib/shelf-notes';
import BookCoverImage from '@/components/shared/BookCoverImage';

type StatusReactionKey = 'love' | 'like' | 'haha' | 'wow' | 'sad' | 'angry';

interface StatusReactionOption {
  type: StatusReactionKey;
  emoji: string;
  label: string;
}

const STORY_REACTIONS: StatusReactionOption[] = [
  { type: 'love', emoji: '❤️', label: 'Love' },
  { type: 'like', emoji: '👍', label: 'Like' },
  { type: 'haha', emoji: '😂', label: 'Haha' },
  { type: 'wow', emoji: '😮', label: 'Wow' },
  { type: 'sad', emoji: '😢', label: 'Sad' },
  { type: 'angry', emoji: '😡', label: 'Angry' },
];

const REACTION_EMOJI_MAP: Record<string, string> = {
  love: '❤️',
  like: '👍',
  haha: '😂',
  wow: '😮',
  sad: '😢',
  angry: '😡',
  happy: '😊',
};

interface StatusReactionDoc {
  id: string;
  type: ReactionType;
  userId: string;
  timestamp: any;
  user?: UserSummary;
}

interface FloatingReaction {
  id: number;
  emoji: string;
  offsetX: number;
}

function formatRelativeTime(createdAt: any): string {
  const date = parseSafeTimestamp(createdAt);
  if (!date) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function StatusViewer({
  isOpen,
  onOpenChange,
  selectedUser,
  userStatuses,
  onNext,
  onPrev,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  selectedUser: User | null;
  userStatuses: StatusUpdate[];
  onNext: () => void;
  onPrev: () => void;
}) {
  const { user, addNotification } = useAuth();
  const router = useRouter();
  const [currentStatusIndex, setCurrentStatusIndex] = useState(0);
  const [animationKey, setAnimationKey] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);
  const bgAudioRef = useRef<HTMLAudioElement>(null);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const { toast } = useToast();

  // Interaction states
  const [replyMessage, setReplyMessage] = useState('');
  const [isReacting, setIsReacting] = useState(false);
  const [isReposting, setIsReposting] = useState(false);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [reactions, setReactions] = useState<StatusReactionDoc[]>([]);
  const [isReactionsPanelOpen, setIsReactionsPanelOpen] = useState(false);
  const [reactionFilter, setReactionFilter] = useState<string>('all');
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);

  const safeIndex =
    userStatuses && userStatuses.length > 0
      ? Math.min(currentStatusIndex, userStatuses.length - 1)
      : 0;
  const currentStatus = userStatuses && userStatuses[safeIndex];

  // Hide BottomNavigationBar whenever StatusViewer is open
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.dataset.statusViewerOpen = isOpen ? 'true' : 'false';
    window.dispatchEvent(new CustomEvent('status-viewer-visibility'));
    return () => {
      document.body.dataset.statusViewerOpen = 'false';
      window.dispatchEvent(new CustomEvent('status-viewer-visibility'));
    };
  }, [isOpen]);

  useEffect(() => {
    setCurrentStatusIndex(0);
    setAnimationKey((prev) => prev + 1);
    setIsPaused(false);
    setReplyMessage('');
    setIsReactionsPanelOpen(false);
    setReactionFilter('all');
  }, [selectedUser?.id]);

  // Listen to reactions on the active status in real time
  useEffect(() => {
    if (!isOpen || !currentStatus?.id) {
      setReactions([]);
      return;
    }

    const reactionsRef = collection(db, 'statusUpdates', currentStatus.id, 'reactions');
    const unsub = onSnapshot(
      reactionsRef,
      (snapshot) => {
        const list: StatusReactionDoc[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<StatusReactionDoc, 'id'>),
        }));
        list.sort((a, b) => {
          const timeA = parseSafeTimestamp(a.timestamp)?.getTime() || 0;
          const timeB = parseSafeTimestamp(b.timestamp)?.getTime() || 0;
          return timeB - timeA;
        });
        setReactions(list);
      },
      () => {
        setReactions([]);
      }
    );

    return () => unsub();
  }, [isOpen, currentStatus?.id]);

  const handleNext = useCallback(() => {
    setAnimationKey((prev) => prev + 1);
    setReplyMessage('');
    setIsReactionsPanelOpen(false);
    setReactionFilter('all');
    if (currentStatusIndex < userStatuses.length - 1) {
      setCurrentStatusIndex((prev) => prev + 1);
    } else {
      onNext();
    }
  }, [currentStatusIndex, userStatuses.length, onNext]);

  const handlePrev = useCallback(() => {
    setAnimationKey((prev) => prev + 1);
    setReplyMessage('');
    setIsReactionsPanelOpen(false);
    setReactionFilter('all');
    if (currentStatusIndex > 0) {
      setCurrentStatusIndex((prev) => prev - 1);
    } else {
      onPrev();
    }
  }, [currentStatusIndex, onPrev]);

  const effectivelyPaused = isPaused || isReactionsPanelOpen;

  useEffect(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    if (!isOpen || !userStatuses || userStatuses.length === 0 || effectivelyPaused || !currentStatus) {
      return;
    }

    const isVideo =
      currentStatus.mediaType === 'video' ||
      Boolean(
        currentStatus.images &&
          currentStatus.images.length > 0 &&
          (currentStatus.collageLayout || 'single') === 'single' &&
          currentStatus.images[0]?.mediaType === 'video'
      );
    let duration = 5000;

    const setupTimeout = (videoDuration: number | null) => {
      if (isVideo && videoDuration) {
        duration = videoDuration * 1000;
      }
      timeoutRef.current = setTimeout(() => {
        handleNext();
      }, duration);
    };

    if (isVideo) {
      const videoElement = videoRef.current;
      if (videoElement && videoElement.readyState > 0) {
        setupTimeout(videoElement.duration);
      } else if (videoElement) {
        const onLoadedMetadata = () => setupTimeout(videoElement.duration);
        videoElement.addEventListener('loadedmetadata', onLoadedMetadata);
        return () => videoElement.removeEventListener('loadedmetadata', onLoadedMetadata);
      } else {
        setupTimeout(15);
      }
    } else {
      setupTimeout(null);
    }

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [isOpen, currentStatusIndex, selectedUser, userStatuses, effectivelyPaused, currentStatus, handleNext]);

  const playableSongUrl = useMemo(() => {
    const preview = currentStatus?.songMeta?.previewUrl;
    if (preview) return preview;
    const raw = currentStatus?.songUrl || '';
    if (!raw || raw.includes('open.spotify.com')) return '';
    return raw;
  }, [currentStatus?.songMeta?.previewUrl, currentStatus?.songUrl]);

  useEffect(() => {
    if (bgAudioRef.current) {
      if (playableSongUrl && !effectivelyPaused && isOpen) {
        bgAudioRef.current.play().catch(() => {});
      } else {
        bgAudioRef.current.pause();
      }
    }
  }, [playableSongUrl, effectivelyPaused, isOpen]);

  useEffect(() => {
    const videoElement = videoRef.current;
    if (videoElement) {
      if (!effectivelyPaused && isOpen) {
        videoElement.play().catch(() => {});
      } else {
        videoElement.pause();
      }
    }
  }, [currentStatus, effectivelyPaused, isOpen]);

  const myReaction = useMemo(() => {
    if (!user) return null;
    return reactions.find((r) => r.id === user.id || r.userId === user.id)?.type || null;
  }, [reactions, user]);

  const reactionSummary = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of reactions) {
      counts[r.type] = (counts[r.type] || 0) + 1;
    }
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([type, count]) => ({
        type,
        emoji: REACTION_EMOJI_MAP[type] || '❤️',
        count,
      }));
  }, [reactions]);

  const filteredReactions = useMemo(() => {
    if (reactionFilter === 'all') return reactions;
    return reactions.filter((r) => r.type === reactionFilter);
  }, [reactions, reactionFilter]);

  const spawnFloatingEmoji = (emoji: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    const offsetX = Math.floor(Math.random() * 60) - 30;
    setFloatingReactions((prev) => [...prev, { id, emoji, offsetX }]);
    setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((item) => item.id !== id));
    }, 1100);
  };

  const handleReact = async (reactionType: StatusReactionKey) => {
    if (!user || !currentStatus || isReacting) return;
    setIsReacting(true);

    const emoji = REACTION_EMOJI_MAP[reactionType] || '❤️';
    const statusRef = doc(db, 'statusUpdates', currentStatus.id);
    const reactionRef = doc(db, 'statusUpdates', currentStatus.id, 'reactions', user.id);

    try {
      const actionTaken = await runTransaction<'added' | 'switched' | 'removed' | 'none'>(db, async (transaction) => {
        const statusSnap = await transaction.get(statusRef);
        const existingReactionSnap = await transaction.get(reactionRef);
        if (!statusSnap.exists()) return 'none';

        const statusData = statusSnap.data() as StatusUpdate;
        const currentCounts: Record<string, number> = { ...(statusData.reactionCounts || {}) };
        let total = statusData.reactionsCount || 0;
        let outcome: 'added' | 'switched' | 'removed' = 'added';

        if (existingReactionSnap.exists()) {
          const prevType = existingReactionSnap.data().type as string;
          if (prevType === reactionType) {
            outcome = 'removed';
            transaction.delete(reactionRef);
            currentCounts[prevType] = Math.max(0, (currentCounts[prevType] || 1) - 1);
            total = Math.max(0, total - 1);
          } else {
            outcome = 'switched';
            transaction.set(
              reactionRef,
              {
                type: reactionType,
                userId: user.id,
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
            currentCounts[prevType] = Math.max(0, (currentCounts[prevType] || 1) - 1);
            currentCounts[reactionType] = (currentCounts[reactionType] || 0) + 1;
          }
        } else {
          outcome = 'added';
          transaction.set(reactionRef, {
            type: reactionType,
            userId: user.id,
            timestamp: serverTimestamp(),
            user: {
              id: user.id,
              username: user.username,
              displayName: user.displayName || user.username,
              avatarUrl: user.avatarUrl || '',
            },
          });
          currentCounts[reactionType] = (currentCounts[reactionType] || 0) + 1;
          total += 1;
        }

        transaction.update(statusRef, {
          reactionsCount: total,
          reactionCounts: currentCounts,
        });
        return outcome;
      });

      if (actionTaken === 'added' || actionTaken === 'switched') {
        spawnFloatingEmoji(emoji);
        if (user.id !== currentStatus.authorId) {
          addNotification({
            userId: currentStatus.authorId,
            type: 'reaction',
            message: `reacted ${emoji} to your status.`,
            link: `/?status=${currentStatus.authorId}`,
            actor: {
              id: user.id,
              username: user.username,
              displayName: user.displayName,
              avatarUrl: user.avatarUrl,
            },
          }).catch(() => {});
        }
      }
    } catch {
      const permissionError = new FirestorePermissionError({
        path: statusRef.path,
        operation: 'update',
        requestResourceData: { reactionType },
      } satisfies SecurityRuleContext);
      errorEmitter.emit('permission-error', permissionError);
    } finally {
      setIsReacting(false);
    }
  };

  const handleRepost = async () => {
    if (!user || !currentStatus) return;
    setIsReposting(true);
    try {
      const repostData: any = {
        authorId: user.id,
        authorInfo: {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          avatarUrl: user.avatarUrl,
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        expiresAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
        status: 'published',
        isHidden: false,
        visibility: 'public',
        repostedFrom: { id: currentStatus.id, authorId: currentStatus.authorId },
        collageLayout: currentStatus.collageLayout || 'single',
      };

      if (currentStatus.images) repostData.images = currentStatus.images;
      if (currentStatus.mediaFilter) repostData.mediaFilter = currentStatus.mediaFilter;
      if (currentStatus.mediaFit) repostData.mediaFit = currentStatus.mediaFit;
      if (currentStatus.mediaUrl) {
        repostData.mediaUrl = currentStatus.mediaUrl;
        repostData.mediaType = currentStatus.mediaType;
        repostData.mediaTransform = currentStatus.mediaTransform;
      }
      if (currentStatus.note) repostData.note = currentStatus.note;
      if (currentStatus.backgroundStyle) repostData.backgroundStyle = currentStatus.backgroundStyle;
      if (currentStatus.spotifyUrl) repostData.spotifyUrl = currentStatus.spotifyUrl;
      if (currentStatus.songUrl) repostData.songUrl = currentStatus.songUrl;
      if (currentStatus.songMeta) repostData.songMeta = currentStatus.songMeta;
      if (currentStatus.stickers) repostData.stickers = currentStatus.stickers;
      if (currentStatus.mentions) repostData.mentions = currentStatus.mentions;
      if (currentStatus.textOverlay) {
        repostData.textOverlay = currentStatus.textOverlay;
        repostData.textOverlayStyle = currentStatus.textOverlayStyle;
        repostData.textOverlayPosition = currentStatus.textOverlayPosition;
        if (currentStatus.textOverlayTransform) {
          repostData.textOverlayTransform = currentStatus.textOverlayTransform;
        }
      }

      await addDoc(collection(db, 'statusUpdates'), repostData);

      await updateDoc(doc(db, 'statusUpdates', currentStatus.id), {
        repostsCount: increment(1),
      });

      if (user.id !== currentStatus.authorId) {
        await addNotification({
          userId: currentStatus.authorId,
          type: 'user_update',
          message: `shared your status to their story.`,
          link: `/?status=${user.id}`,
          actor: {
            id: user.id,
            username: user.username,
            displayName: user.displayName,
            avatarUrl: user.avatarUrl,
          },
        });
      }

      toast({ title: 'Shared to your status' });
      onOpenChange(false);
    } catch {
      toast({ title: 'Share failed', variant: 'destructive' });
    } finally {
      setIsReposting(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !currentStatus || !replyMessage.trim() || !selectedUser) return;
    setIsSendingMessage(true);

    try {
      const participants = [user.id, currentStatus.authorId].sort();
      const convsQuery = query(
        collection(db, 'conversations'),
        where('participantIds', '==', participants)
      );
      const convsSnap = await getDocs(convsQuery);

      let conversationId = '';
      if (convsSnap.empty) {
        const currentUserSummary: UserSummary = {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          avatarUrl: user.avatarUrl,
        };
        const authorSummary: UserSummary = {
          id: selectedUser.id,
          username: selectedUser.username,
          displayName: selectedUser.displayName,
          avatarUrl: selectedUser.avatarUrl,
        };

        const newConv = await addDoc(collection(db, 'conversations'), {
          participantIds: participants,
          participantInfo: { [user.id]: currentUserSummary, [selectedUser.id]: authorSummary },
          updatedAt: serverTimestamp(),
          isGroup: false,
          lastMessage: {
            id: '',
            content: replyMessage.trim(),
            senderId: user.id,
            timestamp: serverTimestamp(),
            isRead: false,
          },
        });
        conversationId = newConv.id;
      } else {
        conversationId = convsSnap.docs[0].id;
      }

      const addedMsgRef = await addDoc(collection(db, 'conversations', conversationId, 'messages'), {
        senderId: user.id,
        content: replyMessage.trim(),
        timestamp: serverTimestamp(),
        type: 'text',
        readBy: [user.id],
        statusContext: {
          id: currentStatus.id,
          thumbnail: currentStatus.mediaUrl || currentStatus.images?.[0]?.url || '',
          note: currentStatus.note || currentStatus.textOverlay || '',
        },
      });

      await updateDoc(doc(db, 'conversations', conversationId), {
        updatedAt: serverTimestamp(),
        'lastMessage.id': addedMsgRef.id,
        'lastMessage.content': replyMessage.trim(),
        'lastMessage.senderId': user.id,
        'lastMessage.timestamp': serverTimestamp(),
        'lastMessage.isRead': false,
      });

      if (user.id !== currentStatus.authorId) {
        addNotification({
          userId: currentStatus.authorId,
          type: 'user_update',
          message: `replied to your status: "${replyMessage.trim().slice(0, 40)}"`,
          link: `/notifications?tab=messages&c=${conversationId}`,
          actor: {
            id: user.id,
            username: user.username,
            displayName: user.displayName,
            avatarUrl: user.avatarUrl,
          },
        }).catch(() => {});
      }

      setReplyMessage('');
      setIsPaused(false);
      toast({
        title: 'Reply sent',
        description: `Sent to ${selectedUser.displayName || selectedUser.username}`,
      });
    } catch {
      toast({ title: 'Failed to send reply', variant: 'destructive' });
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleDeleteStatus = async () => {
    if (!currentStatus || !user) return;

    const statusRef = doc(db, 'statusUpdates', currentStatus.id);
    deleteDoc(statusRef)
      .then(() => {
        toast({ title: 'Status deleted' });
        if (userStatuses.length <= 1) {
          onOpenChange(false);
        } else if (currentStatusIndex >= userStatuses.length - 1) {
          setCurrentStatusIndex((prev) => Math.max(0, prev - 1));
        }
      })
      .catch(() => {
        const permissionError = new FirestorePermissionError({
          path: statusRef.path,
          operation: 'delete',
        } satisfies SecurityRuleContext);
        errorEmitter.emit('permission-error', permissionError);
      });
  };

  if (!selectedUser || !currentStatus) {
    return null;
  }

  const isMyStatus = Boolean(user && user.id === selectedUser.id);
  const canDelete = Boolean(
    user && (isAppOwner(user) || user.id === selectedUser.id)
  );
  const isNoteStatus = !!currentStatus.note || !!currentStatus.songUrl;
  const hasCollageVideo = Boolean(currentStatus.images?.some((img) => img.mediaType === 'video'));
  const isVideo = currentStatus.mediaType === 'video' || hasCollageVideo;
  const totalReactionsCount = Math.max(reactions.length, currentStatus.reactionsCount || 0);
  const activeFilterClass = getStatusMediaFilterClass(currentStatus.mediaFilter);
  const fitClass = currentStatus.mediaFit === 'contain' ? 'object-contain' : 'object-cover';

  const textStyle = {
    fontFamily:
      currentStatus.textOverlayStyle?.font === 'serif'
        ? 'Georgia, serif'
        : currentStatus.textOverlayStyle?.font === 'mono'
        ? 'monospace'
        : 'inherit',
    color: currentStatus.textOverlayStyle?.color || 'white',
    textAlign: currentStatus.textOverlayStyle?.alignment || 'center',
    textShadow:
      currentStatus.textOverlayStyle?.background === 'none'
        ? '0 2px 10px rgba(0,0,0,0.85)'
        : 'none',
    backgroundColor:
      currentStatus.textOverlayStyle?.background === 'solid'
        ? 'rgba(0,0,0,0.88)'
        : currentStatus.textOverlayStyle?.background === 'translucent'
        ? 'rgba(0,0,0,0.5)'
        : 'transparent',
    backdropFilter:
      currentStatus.textOverlayStyle?.background === 'translucent' ? 'blur(12px)' : undefined,
    padding: currentStatus.textOverlayStyle?.background !== 'none' ? '0.55rem 1rem' : '0',
    borderRadius: currentStatus.textOverlayStyle?.background !== 'none' ? '0.9rem' : '0',
  };

  const renderCollage = () => {
    if (!currentStatus.images || currentStatus.images.length === 0) return null;

    const gridStyles: Record<string, string> = {
      single: 'grid-cols-1 h-full',
      '2-v': 'grid-cols-2 h-full',
      '2-h': 'grid-rows-2 h-full',
      '3-t': 'grid-cols-2 grid-rows-2 h-full',
      '4-g': 'grid-cols-2 grid-rows-2 h-full',
    };

    const layout = currentStatus.collageLayout || 'single';
    const firstItem = currentStatus.images[0];
    const showAmbientBackdrop =
      layout === 'single' &&
      firstItem &&
      (currentStatus.mediaFit === 'contain' ||
        (currentStatus.mediaTransform?.scale ?? 1) < 1 ||
        ((currentStatus.mediaTransform?.rotation ?? 0) % 180) !== 0);

    return (
      <div className="relative w-full h-full overflow-hidden bg-zinc-950">
        {showAmbientBackdrop && (
          <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-55 scale-110 blur-3xl">
            {firstItem.mediaType === 'video' ? (
              <video
                src={firstItem.url}
                muted
                playsInline
                autoPlay
                loop
                className="w-full h-full object-cover"
              />
            ) : (
              <NextImage src={firstItem.url} alt="" fill className="object-cover" />
            )}
            <div className="absolute inset-0 bg-black/35" />
          </div>
        )}
        <div className={cn('relative grid w-full h-full gap-1 bg-transparent', gridStyles[layout])}>
          {currentStatus.images.map((img, i) => {
            const isSingleVideo = layout === 'single' && img.mediaType === 'video';
            return (
              <div
                key={i}
                className={cn(
                  'relative overflow-hidden',
                  layout === '3-t' && i === 0 && 'col-span-2 row-span-1',
                  layout === 'single' ? 'h-full' : 'bg-zinc-900'
                )}
                style={
                  layout === 'single' && currentStatus.mediaTransform
                    ? {
                        transform: `translate(${currentStatus.mediaTransform.x}px, ${currentStatus.mediaTransform.y}px) scale(${currentStatus.mediaTransform.scale}) rotate(${currentStatus.mediaTransform.rotation}deg)`,
                      }
                    : {}
                }
              >
                {img.mediaType === 'video' ? (
                  <video
                    key={`${currentStatus.id}-${i}`}
                    ref={isSingleVideo ? videoRef : undefined}
                    src={img.url}
                    autoPlay
                    playsInline
                    muted={isMuted}
                    loop
                    className={cn(
                      'w-full h-full',
                      layout === 'single' ? fitClass : 'object-cover',
                      activeFilterClass
                    )}
                  />
                ) : (
                  <NextImage
                    src={img.url}
                    alt=""
                    fill
                    className={cn(layout === 'single' ? fitClass : 'object-cover', activeFilterClass)}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="z-[150] p-0 m-0 bg-black border-0 max-w-md h-[100dvh] sm:h-[90vh] sm:max-h-[90vh] flex flex-col gap-0 rounded-none sm:rounded-2xl overflow-hidden backdrop-blur-none [&>button.absolute]:hidden">
        <DialogHeader className="sr-only">
          <DialogTitle>
            Status update from {selectedUser.displayName || selectedUser.username}
          </DialogTitle>
          <DialogDescription>
            A temporary status update from {selectedUser.username}.
          </DialogDescription>
        </DialogHeader>

        {playableSongUrl && (
          <audio
            ref={bgAudioRef}
            src={playableSongUrl}
            loop
            muted={isMuted}
            className="hidden"
          />
        )}

        {/* Top Progress Bars (Facebook Stories style) */}
        <div className="absolute top-2.5 left-3 right-3 flex gap-1.5 z-30">
          {userStatuses.map((status, index) => (
            <div key={index} className="h-1 flex-1 bg-white/30 rounded-full overflow-hidden">
              <div
                key={`${animationKey}-${index}`}
                className={cn(
                  'h-full bg-white rounded-full',
                  index < safeIndex ? 'w-full' : 'w-0',
                  index === safeIndex && 'animate-width-grow'
                )}
                style={{
                  animationPlayState: effectivelyPaused ? 'paused' : 'running',
                  animationDuration: status.mediaType === 'video' ? '15s' : '5s',
                }}
              />
            </div>
          ))}
        </div>

        {/* Top Header */}
        <div className="absolute top-0 left-0 right-0 z-20 p-4 pt-6 flex flex-col gap-2 bg-gradient-to-b from-black/75 via-black/30 to-transparent pointer-events-none">
          <div className="flex items-center justify-between pointer-events-auto gap-2">
            <div
              className="flex items-center gap-2.5 min-w-0 cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                onOpenChange(false);
                router.push(`/profile/${selectedUser.id}`);
              }}
            >
              <Avatar className="h-9 w-9 border-2 border-primary/80 shrink-0 shadow-md">
                <AvatarImage src={selectedUser.avatarUrl} />
                <AvatarFallback className="bg-muted text-primary font-bold text-xs">
                  {selectedUser.username?.substring(0, 1).toUpperCase() || 'U'}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-white text-sm font-bold truncate">
                    {isMyStatus ? 'My Status' : selectedUser.displayName || selectedUser.username}
                  </span>
                  <span className="text-white/70 text-[11px] font-medium shrink-0">
                    {formatRelativeTime(currentStatus.createdAt)}
                  </span>
                </div>
                {currentStatus.visibility === 'close-friends' && (
                  <span className="inline-block text-[9px] font-black uppercase tracking-widest text-emerald-400">
                    Close Friends
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <Button
                variant="ghost"
                size="icon"
                className="text-white hover:bg-white/15 rounded-full h-9 w-9"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsPaused((prev) => !prev);
                }}
                title={isPaused ? 'Play' : 'Pause'}
              >
                {isPaused ? <Play className="h-4 w-4 fill-white" /> : <Pause className="h-4 w-4" />}
              </Button>

              {(isVideo || currentStatus.songUrl) && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-white hover:bg-white/15 rounded-full h-9 w-9"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsMuted((prev) => !prev);
                  }}
                  title={isMuted ? 'Unmute' : 'Mute'}
                >
                  {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </Button>
              )}

              {!isMyStatus && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-white hover:bg-white/15 rounded-full h-9 w-9"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRepost();
                  }}
                  disabled={isReposting}
                  title="Share to your status"
                >
                  {isReposting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Repeat className="h-4 w-4" />
                  )}
                </Button>
              )}

              {isMyStatus && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-white hover:bg-white/15 rounded-full h-9 w-9"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenChange(false);
                    router.push('/status/create');
                  }}
                  title="Add new status"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              )}

              {canDelete && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-white hover:bg-red-500/25 hover:text-red-300 rounded-full h-9 w-9"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteStatus();
                  }}
                  title="Delete status"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}

              <Button
                variant="ghost"
                size="icon"
                className="text-white hover:bg-white/15 rounded-full h-8 w-8"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenChange(false);
                }}
                title="Close"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {(currentStatus.songUrl || currentStatus.songMeta) && (
            <div className="flex items-center gap-1.5 px-1 animate-in slide-in-from-left-2 duration-700 max-w-full">
              <div className="bg-black/45 backdrop-blur-md p-1.5 pr-3 rounded-full border border-white/15 flex items-center gap-2 pointer-events-auto max-w-[260px]">
                {currentStatus.songMeta?.cover ? (
                  <div className="relative h-7 w-7 rounded-full overflow-hidden shrink-0 border border-white/25">
                    <NextImage
                      src={currentStatus.songMeta.cover}
                      alt={currentStatus.songMeta.title}
                      fill
                      className={cn(
                        'object-cover',
                        !effectivelyPaused && !isMuted && 'animate-[spin_6s_linear_infinite]'
                      )}
                    />
                  </div>
                ) : (
                  <div className="h-6 w-6 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                    <Music
                      className={cn(
                        'h-3 w-3 text-white',
                        !effectivelyPaused && !isMuted && 'animate-pulse'
                      )}
                    />
                  </div>
                )}
                {currentStatus.songMeta?.title ? (
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-white truncate leading-tight">
                      {currentStatus.songMeta.title}
                    </p>
                    <p className="text-[9px] text-white/70 truncate leading-tight">
                      {currentStatus.songMeta.artist}
                    </p>
                  </div>
                ) : (
                  <span className="text-[9px] font-black uppercase tracking-widest text-white px-1">
                    Now Playing
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Main Story Canvas */}
        <div
          className="relative flex-1 flex items-center justify-center overflow-hidden transform-gpu"
          onClick={() => setIsPaused((prev) => !prev)}
        >
          {currentStatus.images && currentStatus.images.length > 0 ? (
            renderCollage()
          ) : currentStatus.mediaUrl ? (
            currentStatus.mediaType === 'video' ? (
              <video
                key={currentStatus.id}
                ref={videoRef}
                src={currentStatus.mediaUrl}
                autoPlay
                playsInline
                muted={isMuted}
                loop
                className={cn('w-full h-full', fitClass, activeFilterClass)}
              />
            ) : (
              <div
                className="relative w-full h-full"
                style={
                  currentStatus.mediaTransform
                    ? {
                        transform: `translate(${currentStatus.mediaTransform.x}px, ${currentStatus.mediaTransform.y}px) scale(${currentStatus.mediaTransform.scale}) rotate(${currentStatus.mediaTransform.rotation}deg)`,
                      }
                    : {}
                }
              >
                <NextImage
                  src={currentStatus.mediaUrl}
                  alt="Status Update"
                  fill
                  className={cn(fitClass, activeFilterClass)}
                  priority
                />
              </div>
            )
          ) : currentStatus.shelfNoteReview ? (
            <div
              className={cn(
                'absolute inset-0 flex items-center justify-center p-6 sm:p-8',
                currentStatus.backgroundStyle || 'bg-gradient-to-br from-slate-900 via-zinc-900 to-neutral-950'
              )}
            >
              <div className="w-full max-w-[290px] rounded-3xl bg-white/10 backdrop-blur-xl border border-white/20 p-5 sm:p-6 text-white shadow-2xl flex flex-col items-center text-center gap-4">
                <div className="w-28 aspect-[2/3] rounded-xl overflow-hidden bg-white/10 shadow-2xl border border-white/25">
                  <BookCoverImage
                    src={currentStatus.shelfNoteReview.coverImageUrl}
                    alt={currentStatus.shelfNoteReview.storyTitle}
                    iconClassName="h-7 w-7 text-white/70"
                  />
                </div>

                <div className="space-y-1.5 w-full">
                  <p className="font-headline font-bold text-base sm:text-lg leading-snug text-white line-clamp-2">
                    {currentStatus.shelfNoteReview.storyTitle}
                  </p>
                  <div className="inline-flex items-center justify-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => {
                      const r = currentStatus.shelfNoteReview!.rating;
                      const isFull = r >= n;
                      const isHalf = !isFull && r >= n - 0.5;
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
                      {formatShelfRatingNumber(currentStatus.shelfNoteReview.rating)}
                    </span>
                  </div>
                  {currentStatus.shelfNoteReview.moods && currentStatus.shelfNoteReview.moods.length > 0 && (
                    <p className="text-xs text-white/75 truncate">
                      {currentStatus.shelfNoteReview.moods.slice(0, 2).join(' · ')}
                    </p>
                  )}
                </div>

                {currentStatus.note && (
                  <p className="text-sm font-serif italic text-white/95 leading-relaxed line-clamp-4">
                    &ldquo;{currentStatus.note}&rdquo;
                  </p>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const target =
                      currentStatus.reviewLinkPath ||
                      `/stories/${encodeURIComponent(currentStatus.shelfNoteReview!.storyId)}`;
                    onOpenChange(false);
                    router.push(target);
                  }}
                  className="relative z-30 pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-white text-zinc-950 hover:bg-white/90 px-4 h-10 text-xs font-bold shadow-lg transition-transform active:scale-95"
                >
                  <span>
                    {currentStatus.reviewLinkPath?.startsWith('/reviews/')
                      ? 'Read full review'
                      : 'Open story'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : isNoteStatus ? (
            <div
              className={cn(
                'absolute inset-0 flex items-center justify-center p-8',
                currentStatus.backgroundStyle || 'bg-zinc-900'
              )}
            >
              {currentStatus.note && (
                <p
                  style={textStyle}
                  className={cn(
                    'text-white text-center font-bold whitespace-pre-line shadow-2xl',
                    currentStatus.note.length < 50 ? 'text-3xl' : 'text-xl'
                  )}
                >
                  {currentStatus.note}
                </p>
              )}
            </div>
          ) : null}

          {currentStatus.textOverlay && (
            <div
              className="absolute p-2 min-w-[140px] max-w-[85%] pointer-events-none"
              style={{
                left: `${currentStatus.textOverlayPosition?.x ?? 50}%`,
                top: `${currentStatus.textOverlayPosition?.y ?? 50}%`,
                transform: `translate(-50%, -50%) scale(${currentStatus.textOverlayTransform?.scale ?? 1}) rotate(${currentStatus.textOverlayTransform?.rotation ?? 0}deg)`,
              }}
            >
              <p style={textStyle} className="whitespace-pre-line text-xl font-bold break-words">
                {currentStatus.textOverlay}
              </p>
            </div>
          )}

          {/* Stickers */}
          {currentStatus.stickers?.map((s, idx) => (
            <div
              key={idx}
              className="absolute text-5xl select-none pointer-events-none"
              style={{
                left: `${s.position.x}%`,
                top: `${s.position.y}%`,
                transform: `translate(-50%, -50%) scale(${s.scale ?? 1}) rotate(${s.rotation ?? 0}deg)`,
              }}
            >
              {s.emoji}
            </div>
          ))}

          {/* Mentions */}
          {currentStatus.mentions?.map((m, idx) => (
            <button
              key={idx}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenChange(false);
                router.push(`/profile/${m.userId}`);
              }}
              className="absolute z-20 bg-white/20 backdrop-blur-md px-3 py-1 rounded-full border border-white/30 text-white font-black text-xs shadow-xl hover:bg-white/30 transition-colors"
              style={{
                left: `${m.position.x}%`,
                top: `${m.position.y}%`,
                transform: `translate(-50%, -50%) scale(${m.scale ?? 1}) rotate(${m.rotation ?? 0}deg)`,
              }}
            >
              @{m.username}
            </button>
          ))}

          {/* Floating reaction animations */}
          <div className="pointer-events-none absolute bottom-24 right-8 z-30">
            {floatingReactions.map((item) => (
              <span
                key={item.id}
                className="absolute bottom-0 text-3xl select-none"
                style={{
                  left: `${item.offsetX}px`,
                  animation: 'floatUpFade 1s ease-out forwards',
                }}
              >
                {item.emoji}
              </span>
            ))}
          </div>
        </div>

        {/* Left / Right Story Tap Zones */}
        <button
          type="button"
          aria-label="Previous status"
          onClick={(e) => {
            e.stopPropagation();
            handlePrev();
          }}
          className="absolute left-0 top-20 bottom-24 w-1/4 z-10 cursor-pointer outline-none"
        />
        <button
          type="button"
          aria-label="Next status"
          onClick={(e) => {
            e.stopPropagation();
            handleNext();
          }}
          className="absolute right-0 top-20 bottom-24 w-1/4 z-10 cursor-pointer outline-none"
        />

        {/* Bottom Area: Facebook Stories style */}
        {isMyStatus ? (
          /* Owner View: No reply/react bottom toolbar; show clean Reactions Summary pill to inspect who reacted */
          <div className="absolute bottom-0 left-0 right-0 z-30 p-4 pt-10 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none">
            <div className="flex items-center justify-between pointer-events-auto">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsReactionsPanelOpen(true);
                }}
                className="flex items-center gap-2.5 bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 rounded-full px-4 py-2 text-white transition-all active:scale-95 shadow-lg"
              >
                {reactionSummary.length > 0 ? (
                  <>
                    <div className="flex items-center -space-x-1">
                      {reactionSummary.slice(0, 3).map((item) => (
                        <span
                          key={item.type}
                          className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/50 text-xs ring-1 ring-white/20"
                        >
                          {item.emoji}
                        </span>
                      ))}
                    </div>
                    <span className="text-xs font-bold">
                      {totalReactionsCount} {totalReactionsCount === 1 ? 'Reaction' : 'Reactions'}
                    </span>
                  </>
                ) : (
                  <span className="text-xs font-semibold text-white/80">No reactions yet</span>
                )}
                <ChevronUp className="h-4 w-4 text-white/70" />
              </button>
            </div>
          </div>
        ) : (
          /* Viewer Mode: Facebook Stories bottom bar with Reply bar on left + Reactions beside it */
          <div className="absolute bottom-0 left-0 right-0 z-30 p-3 pb-4 pt-10 bg-gradient-to-t from-black/90 via-black/50 to-transparent">
            <div className="flex items-center gap-2">
              <form
                onSubmit={handleSendMessage}
                onClick={(e) => e.stopPropagation()}
                className="flex-1 min-w-0 relative"
              >
                <Input
                  value={replyMessage}
                  onChange={(e) => setReplyMessage(e.target.value)}
                  onFocus={() => setIsPaused(true)}
                  onBlur={() => setIsPaused(false)}
                  placeholder={`Reply to ${selectedUser.displayName || selectedUser.username}...`}
                  className="bg-white/15 border border-white/20 text-white placeholder:text-white/60 h-10 rounded-full pl-4 pr-10 text-sm focus-visible:ring-1 focus-visible:ring-white/40 focus:bg-white/20 transition-all shadow-inner"
                />
                {replyMessage.trim().length > 0 && (
                  <button
                    type="submit"
                    disabled={isSendingMessage}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white hover:text-primary transition-colors p-1"
                    title="Send reply"
                  >
                    {isSendingMessage ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </button>
                )}
              </form>

              {/* Facebook Stories Quick Reactions right next to Reply bar */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex items-center gap-1 overflow-x-auto scrollbar-none bg-white/10 backdrop-blur-md border border-white/15 rounded-full px-1.5 py-1 shrink-0 max-w-[55%]"
              >
                {STORY_REACTIONS.map((reaction) => {
                  const isActive = myReaction === reaction.type;
                  return (
                    <button
                      key={reaction.type}
                      type="button"
                      disabled={isReacting}
                      onClick={() => handleReact(reaction.type)}
                      title={reaction.label}
                      className={cn(
                        'h-8 w-8 rounded-full flex items-center justify-center text-lg transition-all duration-200 hover:scale-125 active:scale-90 shrink-0',
                        isActive
                          ? 'bg-white/25 ring-2 ring-white scale-110 shadow-md'
                          : 'hover:bg-white/15 opacity-90 hover:opacity-100'
                      )}
                    >
                      {reaction.emoji}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Owner Story Reactions Insight Drawer (shows who heart reacted or reacted with other emojis) */}
        {isMyStatus && isReactionsPanelOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 z-40 bg-black/60 backdrop-blur-sm flex flex-col justify-end animate-in fade-in duration-200"
          >
            <div
              className="flex-1"
              onClick={() => setIsReactionsPanelOpen(false)}
            />
            <div className="bg-zinc-950 border-t border-white/15 rounded-t-3xl max-h-[70%] flex flex-col shadow-2xl animate-in slide-in-from-bottom-8 duration-300">
              <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-white/10">
                <div>
                  <h3 className="text-white font-bold text-base">
                    Story Reactions
                  </h3>
                  <p className="text-xs text-white/50">
                    {reactions.length} {reactions.length === 1 ? 'person reacted' : 'people reacted'}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-white/70 hover:text-white hover:bg-white/10 rounded-full h-8 w-8"
                  onClick={() => setIsReactionsPanelOpen(false)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>

              {/* Filter Tabs by Reaction Type */}
              {reactions.length > 0 && (
                <div className="flex items-center gap-1.5 px-4 py-2.5 overflow-x-auto scrollbar-none border-b border-white/10">
                  <button
                    type="button"
                    onClick={() => setReactionFilter('all')}
                    className={cn(
                      'px-3 py-1 rounded-full text-xs font-bold transition-all shrink-0',
                      reactionFilter === 'all'
                        ? 'bg-white text-black'
                        : 'bg-white/10 text-white/80 hover:bg-white/20'
                    )}
                  >
                    All {reactions.length}
                  </button>
                  {reactionSummary.map((item) => (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() => setReactionFilter(item.type)}
                      className={cn(
                        'px-3 py-1 rounded-full text-xs font-bold transition-all flex items-center gap-1 shrink-0',
                        reactionFilter === item.type
                          ? 'bg-white text-black'
                          : 'bg-white/10 text-white/80 hover:bg-white/20'
                      )}
                    >
                      <span>{item.emoji}</span>
                      <span>{item.count}</span>
                    </button>
                  ))}
                </div>
              )}

              <ScrollArea className="flex-1 min-h-[180px] max-h-[45vh]">
                <div className="p-4 space-y-3">
                  {filteredReactions.length > 0 ? (
                    filteredReactions.map((r) => {
                      const reactorName =
                        r.user?.displayName || r.user?.username || 'Reader';
                      const reactorUsername = r.user?.username || 'user';
                      const emoji = REACTION_EMOJI_MAP[r.type] || '❤️';

                      return (
                        <div
                          key={r.id}
                          onClick={() => {
                            if (r.user?.id || r.userId) {
                              onOpenChange(false);
                              router.push(`/profile/${r.user?.id || r.userId}`);
                            }
                          }}
                          className="flex items-center justify-between gap-3 p-2 rounded-2xl hover:bg-white/5 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="relative shrink-0">
                              <Avatar className="h-10 w-10 border border-white/15">
                                <AvatarImage src={r.user?.avatarUrl} />
                                <AvatarFallback className="bg-zinc-800 text-white font-bold text-xs">
                                  {reactorUsername.substring(0, 1).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <span className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full bg-zinc-900 border border-white/20 flex items-center justify-center text-xs shadow">
                                {emoji}
                              </span>
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-white truncate">
                                {reactorName}
                              </p>
                              <p className="text-xs text-white/50 truncate">
                                @{reactorUsername}
                              </p>
                            </div>
                          </div>
                          <span className="text-xl shrink-0">{emoji}</span>
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-10 text-center space-y-1">
                      <p className="text-sm font-semibold text-white/70">
                        No reactions yet
                      </p>
                      <p className="text-xs text-white/40">
                        When someone reacts to your status, they&apos;ll appear here.
                      </p>
                    </div>
                  )}
                </div>
              </ScrollArea>
            </div>
          </div>
        )}

        <style>{`
          @keyframes floatUpFade {
            0% {
              opacity: 1;
              transform: translateY(0) scale(0.8);
            }
            40% {
              opacity: 1;
              transform: translateY(-48px) scale(1.25);
            }
            100% {
              opacity: 0;
              transform: translateY(-110px) scale(1);
            }
          }
        `}</style>
      </DialogContent>
    </Dialog>
  );
}