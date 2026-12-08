'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import NextImage from 'next/image';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogClose,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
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
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowLeft,
  BarChart3,
  BellOff,
  CalendarClock,
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Flame,
  Forward,
  Gift,
  Heart,
  ImageIcon,
  Link as LinkIcon,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  MoreHorizontal,
  Music,
  Pin,
  Plus,
  Quote,
  Reply,
  Search,
  Send,
  ShieldBan,
  SmilePlus,
  Sparkles,
  Square,
  Timer,
  Trash2,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import { cn } from '@/lib/utils';
import type {
  Conversation,
  Message,
  ScheduledMessage,
  SongMeta,
  StatusUpdate,
  User as AppUserType,
  UserSummary,
} from '@/types';
import { db, rtdb } from '@/lib/firebase';
import { onDisconnect, onValue, ref, remove, set } from 'firebase/database';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { FirestorePermissionError } from '@/firebase/errors';
import { errorEmitter } from '@/firebase/error-emitter';
import SpotifyPlayer from '@/components/shared/SpotifyPlayer';
import SongSearch from '@/components/status/SongSearch';
import StatusViewer from '@/components/status/StatusViewer';
import { sendRemotePush } from '@/lib/push-client';
import { getNotificationAdminConfig, resolveNotificationContent } from '@/lib/notification-templates';
import {
  CHAT_THEMES,
  QUICK_REACT_EMOJIS,
  REACTION_OPTIONS,
  VANISH_DURATIONS,
  canMessageTargetUser,
  clientCancelScheduledMessage,
  clientDeleteExpiredDisappearingMessage,
  clientDeleteMessageForMe,
  clientDispatchScheduledMessage,
  clientEditMessage,
  clientMarkMessageRevealed,
  clientScheduleMessage,
  clientSetQuickEmoji,
  clientSetThreadNickname,
  clientStampDisappearingExpiry,
  clientToggleArchiveThread,
  clientToggleIgnoreThread,
  clientToggleMessageReaction,
  clientToggleMuteThread,
  clientTogglePinThread,
  clientToggleVanishMode,
  clientUnsendMessage,
  clientVotePoll,
  formatDuration,
  formatPreciseTimestamp,
  parseSafeDate,
} from './chatHelpers';

type FolderTab = 'chats' | 'requests' | 'archived';

export default function MessagesWorkspace() {
  const { user: currentUser, updateUserProfile } = useAuth();
  const { showIsland } = useDynamicIsland();
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessageContent, setNewMessageContent] = useState('');

  const [isLoadingConversations, setIsLoadingConversations] = useState(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isSendingMessage, setIsSendingMessage] = useState(false);

  const [folderTab, setFolderTab] = useState<FolderTab>('chats');
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [isChatSearchOpen, setIsChatSearchOpen] = useState(false);
  const [chatSearch, setChatSearch] = useState('');

  const [isAddMutualsDialogOpen, setIsAddMutualsDialogOpen] = useState(false);
  const [searchUsername, setSearchUsername] = useState('');
  const [searchedUsers, setSearchedUsers] = useState<UserSummary[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);

  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');
  const [userStatuses, setUserStatuses] = useState<Record<string, 'online' | 'offline'>>({});
  const [otherUserTyping, setOtherUserTyping] = useState(false);
  const [otherUserPrefs, setOtherUserPrefs] = useState<Partial<AppUserType> | null>(null);

  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'chat' | 'media' | 'audio' | 'links'>('chat');

  // Dialogs & menus
  const [mgmtMenuConv, setMgmtMenuConv] = useState<Conversation | null>(null);
  const [deleteTargetConv, setDeleteTargetConv] = useState<Conversation | null>(null);
  const [nicknameDialogOpen, setNicknameDialogOpen] = useState(false);
  const [nicknameValue, setNicknameValue] = useState('');
  const [blockDialogOpen, setBlockDialogOpen] = useState(false);

  // Forwarding
  const [isForwardDialogOpen, setIsForwardDialogOpen] = useState(false);
  const [forwardingMessage, setForwardingMessage] = useState<Message | null>(null);
  const [forwardSearch, setForwardSearch] = useState('');
  const [isForwarding, setIsForwarding] = useState(false);

  // Statuses
  const [statusMap, setStatusMap] = useState<Map<string, StatusUpdate[]>>(new Map());
  const [isStatusViewerOpen, setIsStatusViewerOpen] = useState(false);
  const [selectedUserForStatus, setSelectedUserForStatus] = useState<AppUserType | null>(null);

  // Media preview & music
  const [fullScreenMedia, setFullScreenMedia] = useState<string | null>(null);
  const [isMusicToolActive, setIsMusicToolActive] = useState(false);

  // 5 New Real-Time Messenger / Instagram Features State
  const [isComposerToolsOpen, setIsComposerToolsOpen] = useState(false);
  // (1) Scheduled Messages
  const [scheduledByConv, setScheduledByConv] = useState<Record<string, ScheduledMessage[]>>({});
  const [isScheduleDialogOpen, setIsScheduleDialogOpen] = useState(false);
  const [scheduleDateTime, setScheduleDateTime] = useState('');
  const [isScheduling, setIsScheduling] = useState(false);
  const [showScheduledQueue, setShowScheduledQueue] = useState(false);
  const dispatchingScheduledRef = useRef<Set<string>>(new Set());
  // (2) Vanish Mode live ticker & cleanup guard
  const [nowTick, setNowTick] = useState(() => Date.now());
  const stampedExpiryRef = useRef<Set<string>>(new Set());
  const deletedExpiredRef = useRef<Set<string>>(new Set());
  // (3) Live In-Chat Polls
  const [isPollDialogOpen, setIsPollDialogOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);
  const [isSendingPoll, setIsSendingPoll] = useState(false);
  // (4) View-Once & Secret Tap-to-Reveal
  const [composerRevealMode, setComposerRevealMode] = useState<'none' | 'tap_reveal' | 'view_once'>('none');
  const [viewOnceActiveMsg, setViewOnceActiveMsg] = useState<Message | null>(null);
  // (5) Double-Tap Heart & Bubble Actions Menu
  const [heartBurstMsgId, setHeartBurstMsgId] = useState<string | null>(null);
  const [openMenuMsgId, setOpenMenuMsgId] = useState<string | null>(null);
  const lastBubbleTapRef = useRef<{ id: string; time: number } | null>(null);
  const bubblePressTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Voice recording
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const cancelRecordingRef = useRef(false);

  // Scroll & gesture refs
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const handledDeepLinkRef = useRef<string | null>(null);

  // Live derived activeConversation synced with real-time snapshot
  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId]
  );

  // Safely manage ObjectURL lifecycle for attachment preview
  useEffect(() => {
    if (!imageFile) {
      setImagePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const getOtherParticipant = useCallback(
    (conversation: Conversation): (UserSummary & { bio?: string }) | undefined => {
      if (!currentUser) return undefined;
      const otherId = conversation.participantIds.find((id) => id !== currentUser.id);
      return otherId ? conversation.participantInfo?.[otherId] : undefined;
    },
    [currentUser]
  );

  const scrollToBottom = useCallback((smooth = true) => {
    messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  useEffect(() => {
    if (!showScrollBottom) {
      scrollToBottom(true);
    }
  }, [messages.length, otherUserTyping, showScrollBottom, scrollToBottom]);

  // RTDB Presence listener
  useEffect(() => {
    if (!rtdb) return;
    const statusRef = ref(rtdb, 'status');
    const unsub = onValue(statusRef, (snapshot) => {
      const data = snapshot.val() || {};
      const statuses: Record<string, 'online' | 'offline'> = {};
      Object.keys(data).forEach((uid) => {
        statuses[uid] = data[uid]?.state || 'offline';
      });
      setUserStatuses(statuses);
    });
    return () => unsub();
  }, []);

  // Derive active friends strip (friends online right now or with active stories, excluding blocked)
  const onlineFriends = useMemo(() => {
    if (!currentUser) return [];
    const blocked = currentUser.blockedUserIds || [];
    const list: UserSummary[] = [];
    conversations.forEach((conv) => {
      const other = getOtherParticipant(conv);
      if (!other || blocked.includes(other.id)) return;
      if (userStatuses[other.id] === 'online' || statusMap.has(other.id)) {
        list.push(other);
      }
    });
    return Array.from(new Map(list.map((u) => [u.id, u])).values());
  }, [currentUser, conversations, userStatuses, statusMap, getOtherParticipant]);

  // Status Updates listener
  useEffect(() => {
    if (!currentUser || !db) return;
    const now = Timestamp.now();
    const q = query(
      collection(db, 'statusUpdates'),
      where('status', '==', 'published'),
      where('expiresAt', '>', now),
      where('isHidden', '==', false)
    );
    return onSnapshot(q, (snap) => {
      const smap = new Map<string, StatusUpdate[]>();
      snap.docs.forEach((d) => {
        const data = { id: d.id, ...d.data() } as StatusUpdate;
        if (!smap.has(data.authorId)) smap.set(data.authorId, []);
        smap.get(data.authorId)!.push(data);
      });
      setStatusMap(smap);
    });
  }, [currentUser]);

  // Conversations listener
  useEffect(() => {
    if (!currentUser?.id || !db) {
      setIsLoadingConversations(false);
      return;
    }
    const q = query(
      collection(db, 'conversations'),
      where('participantIds', 'array-contains', currentUser.id),
      orderBy('updatedAt', 'desc')
    );
    return onSnapshot(
      q,
      (snapshot) => {
        setConversations(snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Conversation)));
        setIsLoadingConversations(false);
      },
      () => {
        setIsLoadingConversations(false);
      }
    );
  }, [currentUser?.id]);

  // Fetch other participant live privacy & block preferences when switching active conversation
  useEffect(() => {
    if (!activeConversation || !currentUser || !db) {
      setOtherUserPrefs(null);
      return;
    }
    const otherId = activeConversation.participantIds.find((id) => id !== currentUser.id);
    if (!otherId) return;
    const unsub = onSnapshot(doc(db, 'users', otherId), (snap) => {
      if (snap.exists()) {
        setOtherUserPrefs({ ...(snap.data() as Omit<AppUserType, 'id'>), id: snap.id });
      }
    });
    return () => unsub();
  }, [activeConversation?.id, currentUser?.id]);

  // RTDB typing indicator listener & cleanup when switching conversations
  useEffect(() => {
    setOtherUserTyping(false);
    if (!activeConversation?.id || !currentUser?.id || !rtdb) return;

    const otherId = activeConversation.participantIds.find((id) => id !== currentUser.id);
    if (!otherId) return;

    const otherTypingRef = ref(rtdb, `typing/${activeConversation.id}/${otherId}`);
    const unsub = onValue(otherTypingRef, (snapshot) => {
      setOtherUserTyping(!!snapshot.val());
    });

    const myTypingRef = ref(rtdb, `typing/${activeConversation.id}/${currentUser.id}`);
    onDisconnect(myTypingRef).remove().catch(() => {});

    return () => {
      unsub();
      remove(myTypingRef).catch(() => {});
    };
  }, [activeConversation?.id, currentUser?.id]);

  // Messages listener + Read Receipts
  useEffect(() => {
    if (!activeConversation?.id || !db) {
      setMessages([]);
      return;
    }
    setIsLoadingMessages(true);
    const convId = activeConversation.id;
    const q = query(
      collection(db, 'conversations', convId, 'messages'),
      orderBy('timestamp', 'asc'),
      limit(250)
    );

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const fetched = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Message));
        const visible = fetched.filter((m) => !m.deletedFor?.includes(currentUser?.id || ''));
        setMessages(visible);
        setIsLoadingMessages(false);

        // Mark unread incoming messages as read if readReceipts enabled
        const allowReceipts = currentUser?.privacySettings?.readReceipts !== false;
        if (currentUser && allowReceipts) {
          const unreadIncoming = visible.filter(
            (m) => m.senderId !== currentUser.id && !m.readBy?.includes(currentUser.id)
          );
          if (unreadIncoming.length > 0 && db) {
            const firestore = db;
            const batch = writeBatch(firestore);
            unreadIncoming.slice(-20).forEach((m) => {
              batch.update(doc(firestore, 'conversations', convId, 'messages', m.id), {
                readBy: arrayUnion(currentUser.id),
              });
            });
            batch.commit().catch(() => {});
          }
        }
      },
      () => {
        setIsLoadingMessages(false);
      }
    );

    if (
      currentUser &&
      activeConversation.lastMessage?.senderId !== currentUser.id &&
      activeConversation.lastMessage?.isRead === false
    ) {
      updateDoc(doc(db, 'conversations', convId), {
        'lastMessage.isRead': true,
      }).catch(() => {});
    }

    return () => unsub();
  }, [
    activeConversation?.id,
    activeConversation?.lastMessage?.id,
    activeConversation?.lastMessage?.isRead,
    activeConversation?.lastMessage?.senderId,
    currentUser?.id,
    currentUser?.privacySettings?.readReceipts,
  ]);

  // Real-Time Scheduled Messages Listeners (active conversation + recent threads so scheduled sends fire even when browsing list)
  useEffect(() => {
    if (!currentUser?.id || !db) {
      setScheduledByConv({});
      return;
    }
    const targetIds = Array.from(
      new Set([
        ...(activeConvId ? [activeConvId] : []),
        ...conversations.slice(0, 10).map((c) => c.id),
      ])
    ).filter(Boolean);

    if (targetIds.length === 0) {
      setScheduledByConv({});
      return;
    }

    const firestore = db;
    const unsubs = targetIds.map((cid) => {
      const q = query(
        collection(firestore, 'conversations', cid, 'scheduledMessages'),
        where('senderId', '==', currentUser.id)
      );
      return onSnapshot(
        q,
        (snap) => {
          const items = snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as ScheduledMessage))
            .filter((item) => item.status === 'pending')
            .sort((a, b) => {
              const at = parseSafeDate(a.scheduledFor)?.getTime() || 0;
              const bt = parseSafeDate(b.scheduledFor)?.getTime() || 0;
              return at - bt;
            });
          setScheduledByConv((prev) => ({ ...prev, [cid]: items }));
        },
        () => {}
      );
    });

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [currentUser?.id, activeConvId, conversations.length]);

  const activeScheduledMessages = useMemo(
    () => (activeConvId ? scheduledByConv[activeConvId] || [] : []),
    [scheduledByConv, activeConvId]
  );

  // Live 1-second ticker for disappearing countdowns & scheduled auto-dispatch
  const hasActiveTimers = useMemo(() => {
    const anyScheduled = Object.values(scheduledByConv).some((arr) => arr.length > 0);
    const anyDisappearing = messages.some((m) => m.isDisappearing && !m.isUnsent);
    return anyScheduled || anyDisappearing;
  }, [scheduledByConv, messages]);

  useEffect(() => {
    if (!hasActiveTimers) return;
    setNowTick(Date.now());
    const timer = setInterval(() => {
      setNowTick(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [hasActiveTimers]);

  // Auto-dispatch due Scheduled Messages atomically via Firestore transaction
  useEffect(() => {
    if (!currentUser?.id) return;
    Object.entries(scheduledByConv).forEach(([cid, list]) => {
      list.forEach((item) => {
        const dueDate = parseSafeDate(item.scheduledFor);
        if (!dueDate) return;
        if (dueDate.getTime() <= nowTick && !dispatchingScheduledRef.current.has(item.id)) {
          dispatchingScheduledRef.current.add(item.id);
          clientDispatchScheduledMessage(cid, item)
            .then((res) => {
              if (res.dispatched) {
                showIsland({
                  title: 'Scheduled message sent',
                  description: item.content?.slice(0, 40) || 'Attachment dispatched',
                  type: 'success',
                });
                const conv = conversations.find((c) => c.id === cid);
                const recipients = (conv?.participantIds || []).filter(
                  (id) => id !== currentUser.id && !conv?.mutedBy?.includes(id) && !conv?.ignoredBy?.includes(id)
                );
                if (recipients.length > 0) {
                  const rawBody =
                    item.revealMode === 'view_once' || item.revealMode === 'tap_reveal'
                      ? 'Sent a secret message'
                      : item.content?.slice(0, 120) || 'Sent an attachment';
                  void getNotificationAdminConfig().then((cfg) => {
                    const resolved = resolveNotificationContent(cfg, 'direct_message', {
                      actorName: currentUser.displayName || `@${currentUser.username}`,
                      actorUsername: currentUser.username,
                      rawMessage: rawBody,
                    });
                    if (!resolved.enabled) return;
                    return sendRemotePush({
                      recipientIds: recipients,
                      title: resolved.title,
                      body: resolved.message,
                      url: `/notifications?conversationId=${cid}`,
                      tag: `chat-${cid}-${item.id || Date.now()}`,
                      icon: currentUser.avatarUrl,
                    });
                  });
                }
              }
            })
            .finally(() => {
              dispatchingScheduledRef.current.delete(item.id);
            });
        }
      });
    });
  }, [scheduledByConv, nowTick, currentUser?.id, showIsland]);

  // Real-Time Vanish Mode: Stamp expiresAt once seen by peer & purge expired messages
  useEffect(() => {
    if (!activeConversation?.id || !currentUser?.id) return;
    const otherId = activeConversation.participantIds.find((id) => id !== currentUser.id);
    if (!otherId) return;

    messages.forEach((msg) => {
      if (!msg.isDisappearing || msg.isUnsent) return;
      const seenByPeer = msg.senderId === currentUser.id ? msg.readBy?.includes(otherId) : msg.readBy?.includes(currentUser.id);

      if (seenByPeer && !msg.expiresAt && !stampedExpiryRef.current.has(msg.id)) {
        stampedExpiryRef.current.add(msg.id);
        clientStampDisappearingExpiry(
          activeConversation.id,
          msg.id,
          msg.disappearDuration || activeConversation.vanishMode?.durationSeconds || 30
        );
      }

      const expDate = parseSafeDate(msg.expiresAt);
      if (expDate && expDate.getTime() <= nowTick && !deletedExpiredRef.current.has(msg.id)) {
        deletedExpiredRef.current.add(msg.id);
        clientDeleteExpiredDisappearingMessage(activeConversation.id, msg.id);
      }
    });
  }, [messages, nowTick, activeConversation?.id, activeConversation?.participantIds, activeConversation?.vanishMode?.durationSeconds, currentUser?.id]);

  const handleSelectConversation = useCallback((conversation: Conversation) => {
    setActiveConvId(conversation.id);
    setMobileView('chat');
    setViewMode('chat');
    setReplyingTo(null);
    setEditingMessage(null);
    setIsChatSearchOpen(false);
    setChatSearch('');
    setShowScrollBottom(false);
    setIsComposerToolsOpen(false);
    setShowScheduledQueue(false);
    setComposerRevealMode('none');
  }, []);

  const handleStartNewConversation = useCallback(
    async (targetUser: Partial<AppUserType>) => {
      if (!currentUser || !targetUser?.id || !db) return;

      const check = canMessageTargetUser(currentUser, targetUser);
      if (!check.allowed) {
        toast({
          title: 'Cannot start thread',
          description: check.reason,
          variant: 'destructive',
        });
        return;
      }

      const participants = [currentUser.id, targetUser.id].sort();
      try {
        const existingLocal = conversations.find(
          (c) =>
            !c.isGroup &&
            c.participantIds.length === 2 &&
            c.participantIds.includes(currentUser.id) &&
            c.participantIds.includes(targetUser.id!)
        );
        if (existingLocal) {
          handleSelectConversation(existingLocal);
          setIsAddMutualsDialogOpen(false);
          return;
        }

        const q = query(collection(db, 'conversations'), where('participantIds', '==', participants));
        const snap = await getDocs(q);

        if (!snap.empty) {
          handleSelectConversation({ id: snap.docs[0].id, ...snap.docs[0].data() } as Conversation);
        } else {
          const newConvData = {
            participantIds: participants,
            participantInfo: {
              [currentUser.id]: {
                id: currentUser.id,
                username: currentUser.username,
                displayName: currentUser.displayName || currentUser.username,
                avatarUrl: currentUser.avatarUrl || '',
              },
              [targetUser.id]: {
                id: targetUser.id,
                username: targetUser.username || 'user',
                displayName: targetUser.displayName || targetUser.username || 'User',
                avatarUrl: targetUser.avatarUrl || '',
              },
            },
            updatedAt: serverTimestamp(),
            lastMessage: {
              id: '',
              content: 'Started a thread.',
              senderId: '',
              timestamp: serverTimestamp(),
              isRead: true,
            },
            isGroup: false,
            themeColor: 'hsl(var(--primary))',
          };
          const newConv = await addDoc(collection(db, 'conversations'), newConvData);
          setConversations((prev) => [
            { id: newConv.id, ...newConvData } as unknown as Conversation,
            ...prev,
          ]);
          handleSelectConversation({ id: newConv.id, ...newConvData } as unknown as Conversation);
        }
        setIsAddMutualsDialogOpen(false);
      } catch (error) {
        errorEmitter.emit(
          'permission-error',
          new FirestorePermissionError({
            path: 'conversations',
            operation: 'create',
          })
        );
      }
    },
    [currentUser, conversations, handleSelectConversation, toast]
  );

  // Handle URL deep links: ?startConversationWith=... or ?c=...
  useEffect(() => {
    if (!currentUser || !db || isLoadingConversations) return;
    const startWith = searchParams.get('startConversationWith');
    const convParam = searchParams.get('c');

    if (convParam && handledDeepLinkRef.current !== `c:${convParam}`) {
      const target = conversations.find((c) => c.id === convParam);
      if (target) {
        handledDeepLinkRef.current = `c:${convParam}`;
        handleSelectConversation(target);
        return;
      }
    }

    if (startWith && startWith !== currentUser.id && handledDeepLinkRef.current !== `u:${startWith}`) {
      handledDeepLinkRef.current = `u:${startWith}`;
      getDoc(doc(db, 'users', startWith))
        .then((snap) => {
          if (snap.exists()) {
            handleStartNewConversation({ ...(snap.data() as Omit<AppUserType, 'id'>), id: snap.id });
          } else {
            toast({ title: 'User not found', variant: 'destructive' });
          }
        })
        .catch(() => {});
    }
  }, [
    currentUser,
    isLoadingConversations,
    searchParams,
    conversations,
    handleSelectConversation,
    handleStartNewConversation,
    toast,
  ]);

  const uploadMedia = async (file: File): Promise<string> => {
    const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
    if (!cloudName || !uploadPreset) {
      throw new Error('Media upload preset not configured.');
    }
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', uploadPreset);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`, {
      method: 'POST',
      body: formData,
    });
    const data = await res.json();
    if (!data?.secure_url) throw new Error('Upload failed');
    return data.secure_url;
  };

  const emitTyping = useCallback(
    (active: boolean) => {
      if (!activeConversation?.id || !currentUser?.id || !rtdb) return;
      const typingRef = ref(rtdb, `typing/${activeConversation.id}/${currentUser.id}`);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

      if (active) {
        set(typingRef, true).catch(() => {});
        typingTimeoutRef.current = setTimeout(() => {
          remove(typingRef).catch(() => {});
        }, 3500);
      } else {
        remove(typingRef).catch(() => {});
      }
    },
    [activeConversation?.id, currentUser?.id]
  );

  const handleSendMessage = async (
    contentInput?: string,
    explicitMediaUrl?: string,
    type: Message['type'] = 'text',
    targetConversationId?: string,
    songMeta?: SongMeta | null
  ) => {
    const targetId = targetConversationId || activeConversation?.id;
    const finalContent = contentInput !== undefined ? contentInput : newMessageContent;
    if (!currentUser || !targetId || !db) return;
    if (!finalContent.trim() && !imageFile && !explicitMediaUrl) return;

    // Check block status on current conversation
    if (!targetConversationId && otherUserPrefs) {
      const allowedCheck = canMessageTargetUser(currentUser, otherUserPrefs);
      if (!allowedCheck.allowed && (currentUser.blockedUserIds?.includes(otherUserPrefs.id || '') || otherUserPrefs.blockedUserIds?.includes(currentUser.id))) {
        toast({ title: 'Message blocked', description: allowedCheck.reason, variant: 'destructive' });
        return;
      }
    }

    if (editingMessage && type === 'text' && !targetConversationId && activeConversation) {
      setIsSendingMessage(true);
      const result = await clientEditMessage(
        activeConversation,
        editingMessage.id,
        currentUser.id,
        finalContent.trim()
      );
      if (result.success) {
        setNewMessageContent('');
        setEditingMessage(null);
      } else {
        toast({ title: 'Edit failed', description: result.error, variant: 'destructive' });
      }
      setIsSendingMessage(false);
      return;
    }

    setIsSendingMessage(true);
    let mediaUrl = explicitMediaUrl || '';
    let resolvedType: Message['type'] = type;

    if (imageFile && !explicitMediaUrl) {
      try {
        resolvedType = imageFile.type.startsWith('video/') ? 'video' : 'image';
        mediaUrl = await uploadMedia(imageFile);
      } catch (err: any) {
        toast({
          title: 'Upload failed',
          description: err?.message || 'Could not upload media.',
          variant: 'destructive',
        });
        setIsSendingMessage(false);
        return;
      }
    }

    const replyAuthorUsername =
      !targetConversationId && replyingTo
        ? activeConversation?.participantInfo?.[replyingTo.senderId]?.username || 'user'
        : null;

    const isVanishActive = Boolean(!targetConversationId && activeConversation?.vanishMode?.enabled);
    const activeReveal = !targetConversationId ? composerRevealMode : 'none';

    const messageData: any = {
      senderId: currentUser.id,
      content: finalContent.trim(),
      timestamp: serverTimestamp(),
      type: mediaUrl ? (resolvedType === 'text' ? 'image' : resolvedType) : 'text',
      mediaUrl: mediaUrl || null,
      songMeta: songMeta || null,
      isDisappearing: isVanishActive,
      disappearDuration: isVanishActive ? activeConversation?.vanishMode?.durationSeconds || 30 : null,
      revealMode: activeReveal,
      revealedBy: [],
      viewedBy: [],
      replyTo:
        !targetConversationId && replyingTo
          ? {
              id: replyingTo.id,
              content:
                replyingTo.content ||
                (replyingTo.type === 'image'
                  ? 'Photo'
                  : replyingTo.type === 'audio'
                    ? 'Voice Note'
                    : replyingTo.type === 'poll'
                      ? `Poll: ${replyingTo.poll?.question || 'Question'}`
                      : 'Attachment'),
              username: replyAuthorUsername || 'user',
            }
          : null,
      reactions: {},
      readBy: [currentUser.id],
      deletedFor: [],
      isPinned: false,
    };

    const convRef = doc(db, 'conversations', targetId);
    const messagesColRef = collection(convRef, 'messages');

    try {
      emitTyping(false);
      const messageRef = await addDoc(messagesColRef, messageData);
      const summaryContent =
        activeReveal === 'view_once'
          ? 'Sent a view-once secret'
          : activeReveal === 'tap_reveal'
            ? 'Sent a secret message'
            : messageData.type === 'music' && songMeta?.title
              ? `🎵 ${songMeta.title} · ${songMeta.artist}`
              : messageData.content ||
                (messageData.type === 'audio'
                  ? 'Sent a voice note'
                  : messageData.type === 'video'
                    ? 'Sent a video'
                    : messageData.type === 'music'
                      ? 'Shared a track'
                      : 'Sent a photo');

      await updateDoc(convRef, {
        lastMessage: {
          id: messageRef.id,
          content: summaryContent.slice(0, 140),
          senderId: currentUser.id,
          timestamp: serverTimestamp(),
          isRead: false,
        },
        updatedAt: serverTimestamp(),
      });

      const targetConv = conversations.find((c) => c.id === targetId) || activeConversation;
      const pushRecipients = (targetConv?.participantIds || []).filter(
        (id) =>
          id !== currentUser.id &&
          !targetConv?.mutedBy?.includes(id) &&
          !targetConv?.ignoredBy?.includes(id)
      );
      if (pushRecipients.length > 0) {
        const cfg = await getNotificationAdminConfig();
        const resolved = resolveNotificationContent(cfg, 'direct_message', {
          actorName: currentUser.displayName || `@${currentUser.username}`,
          actorUsername: currentUser.username,
          rawMessage: isVanishActive ? 'Sent a disappearing message' : summaryContent.slice(0, 140),
        });
        if (resolved.enabled) {
          await sendRemotePush({
            recipientIds: pushRecipients,
            title: resolved.title,
            body: resolved.message,
            url: `/notifications?conversationId=${targetId}`,
            tag: `chat-${targetId}-${Date.now()}`,
            icon: currentUser.avatarUrl,
          });
        }
      }

      if (!targetConversationId) {
        setNewMessageContent('');
        setImageFile(null);
        setReplyingTo(null);
        setComposerRevealMode('none');
        setIsComposerToolsOpen(false);
      }
    } catch {
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({
          path: `conversations/${targetId}/messages`,
          operation: 'create',
          requestResourceData: messageData,
        })
      );
    } finally {
      setIsSendingMessage(false);
    }
  };

  // Schedule Message Handler
  const handleConfirmSchedule = async (overrideDate?: Date) => {
    if (!currentUser || !activeConversation) return;
    const targetDate = overrideDate || (scheduleDateTime ? new Date(scheduleDateTime) : null);
    if (!targetDate || isNaN(targetDate.getTime())) {
      toast({ title: 'Pick a valid date and time', variant: 'destructive' });
      return;
    }
    if (targetDate.getTime() <= Date.now() + 10_000) {
      toast({ title: 'Schedule time must be in the future', variant: 'destructive' });
      return;
    }
    if (!newMessageContent.trim() && !imageFile) {
      toast({ title: 'Write a message or attach media first', variant: 'destructive' });
      return;
    }

    setIsScheduling(true);
    let mediaUrl: string | null = null;
    let resolvedType: Message['type'] = 'text';
    if (imageFile) {
      try {
        resolvedType = imageFile.type.startsWith('video/') ? 'video' : 'image';
        mediaUrl = await uploadMedia(imageFile);
      } catch (err: any) {
        toast({ title: 'Upload failed', description: err?.message, variant: 'destructive' });
        setIsScheduling(false);
        return;
      }
    }

    const replyAuthorUsername = replyingTo
      ? activeConversation.participantInfo?.[replyingTo.senderId]?.username || 'user'
      : 'user';

    const res = await clientScheduleMessage(activeConversation.id, {
      senderId: currentUser.id,
      content: newMessageContent.trim(),
      type: resolvedType,
      mediaUrl,
      scheduledFor: targetDate,
      revealMode: composerRevealMode,
      replyTo: replyingTo
        ? {
            id: replyingTo.id,
            content: replyingTo.content || 'Attachment',
            username: replyAuthorUsername,
          }
        : null,
    });

    setIsScheduling(false);
    if (res.success) {
      setIsScheduleDialogOpen(false);
      setScheduleDateTime('');
      setNewMessageContent('');
      setImageFile(null);
      setReplyingTo(null);
      setComposerRevealMode('none');
      setIsComposerToolsOpen(false);
      setShowScheduledQueue(true);
      showIsland({
        title: 'Message scheduled',
        description: `Queued for ${format(targetDate, 'MMM d, h:mm a')}`,
        type: 'success',
      });
    } else {
      toast({ title: 'Scheduling failed', description: res.error, variant: 'destructive' });
    }
  };

  // Interactive Poll Handler
  const handleSendPoll = async () => {
    if (!currentUser || !activeConversation || !db) return;
    const cleanQ = pollQuestion.trim();
    const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!cleanQ) {
      toast({ title: 'Enter a poll question', variant: 'destructive' });
      return;
    }
    if (cleanOpts.length < 2) {
      toast({ title: 'Add at least 2 options', variant: 'destructive' });
      return;
    }
    setIsSendingPoll(true);
    try {
      const convRef = doc(db, 'conversations', activeConversation.id);
      const isVanishActive = Boolean(activeConversation.vanishMode?.enabled);
      const pollPayload = {
        question: cleanQ,
        allowMultiple: pollAllowMultiple,
        options: cleanOpts.map((text, idx) => ({
          id: `opt_${Date.now()}_${idx}`,
          text,
          voterIds: [],
        })),
      };
      const msgRef = await addDoc(collection(convRef, 'messages'), {
        senderId: currentUser.id,
        content: cleanQ,
        timestamp: serverTimestamp(),
        type: 'poll',
        mediaUrl: null,
        poll: pollPayload,
        isDisappearing: isVanishActive,
        disappearDuration: isVanishActive ? activeConversation.vanishMode?.durationSeconds || 30 : null,
        revealMode: 'none',
        reactions: {},
        readBy: [currentUser.id],
        deletedFor: [],
        isPinned: false,
      });
      await updateDoc(convRef, {
        lastMessage: {
          id: msgRef.id,
          content: `Poll: ${cleanQ}`.slice(0, 140),
          senderId: currentUser.id,
          timestamp: serverTimestamp(),
          isRead: false,
        },
        updatedAt: serverTimestamp(),
      });
      setIsPollDialogOpen(false);
      setPollQuestion('');
      setPollOptions(['', '']);
      setPollAllowMultiple(false);
      setIsComposerToolsOpen(false);
    } catch {
      toast({ title: 'Could not send poll', variant: 'destructive' });
    } finally {
      setIsSendingPoll(false);
    }
  };

  // Voice Note Recording
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];
      cancelRecordingRef.current = false;

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        if (cancelRecordingRef.current) return;
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (audioBlob.size < 500) return;
        const file = new File([audioBlob], 'voice-note.webm', { type: 'audio/webm' });
        try {
          const url = await uploadMedia(file);
          await handleSendMessage('', url, 'audio');
        } catch {
          toast({ title: 'Could not send voice note', variant: 'destructive' });
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingDuration(0);
      recordingIntervalRef.current = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);
      if (typeof window !== 'undefined' && window.navigator?.vibrate) {
        window.navigator.vibrate(40);
      }
    } catch {
      toast({ title: 'Microphone access denied', variant: 'destructive' });
    }
  };

  const stopRecording = (cancel = false) => {
    cancelRecordingRef.current = cancel;
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (recordingIntervalRef.current) {
        clearInterval(recordingIntervalRef.current);
        recordingIntervalRef.current = null;
      }
    }
  };

  const handleReaction = async (message: Message, emoji: string) => {
    if (!currentUser || !activeConversation) return;
    try {
      await clientToggleMessageReaction(activeConversation.id, message, currentUser.id, emoji);
    } catch {
      toast({ title: 'Reaction failed', variant: 'destructive' });
    }
  };

  const handleTogglePinMessage = async (message: Message) => {
    if (!activeConversation || !db) return;
    try {
      await updateDoc(doc(db, 'conversations', activeConversation.id, 'messages', message.id), {
        isPinned: !message.isPinned,
      });
      toast({ title: message.isPinned ? 'Message unpinned' : 'Message pinned' });
    } catch {
      toast({ title: 'Failed to update pin', variant: 'destructive' });
    }
  };

  const handleSetTheme = async (color: string) => {
    if (!activeConversation || !db) return;
    try {
      await updateDoc(doc(db, 'conversations', activeConversation.id), { themeColor: color });
      toast({ title: 'Chat theme updated' });
    } catch {
      toast({ title: 'Failed to update theme', variant: 'destructive' });
    }
  };

  const handleSaveNickname = async () => {
    if (!activeConversation) return;
    const otherId = getOtherParticipant(activeConversation)?.id;
    if (!otherId) return;
    const res = await clientSetThreadNickname(activeConversation.id, otherId, nicknameValue);
    if (res.success) {
      toast({ title: nicknameValue.trim() ? 'Nickname saved' : 'Nickname cleared' });
      setNicknameDialogOpen(false);
    } else {
      toast({ title: 'Update failed', description: res.error, variant: 'destructive' });
    }
  };

  const handleMute = async (conv: Conversation) => {
    if (!currentUser) return;
    const isMuted = Boolean(conv.mutedBy?.includes(currentUser.id));
    const res = await clientToggleMuteThread(conv.id, currentUser.id, !isMuted);
    if (res.success) {
      toast({ title: isMuted ? 'Notifications restored' : 'Thread muted' });
    }
  };

  const handleToggleBlock = async () => {
    if (!currentUser || !activeConversation) return;
    const other = getOtherParticipant(activeConversation);
    if (!other?.id) return;
    const isBlocked = Boolean(currentUser.blockedUserIds?.includes(other.id));
    const updatedBlocked = isBlocked
      ? (currentUser.blockedUserIds || []).filter((id) => id !== other.id)
      : [...(currentUser.blockedUserIds || []), other.id];
    await updateUserProfile({ blockedUserIds: updatedBlocked });
    setBlockDialogOpen(false);
    toast({
      title: isBlocked ? `Unblocked @${other.username}` : `Blocked @${other.username}`,
    });
  };

  const handleDeleteForMe = async (messageId: string) => {
    if (!activeConversation || !currentUser) return;
    const result = await clientDeleteMessageForMe(activeConversation.id, messageId, currentUser.id);
    if (result.success) toast({ title: 'Removed for you' });
  };

  const handleUnsend = async (messageId: string) => {
    if (!activeConversation || !currentUser) return;
    const result = await clientUnsendMessage(activeConversation, messageId, currentUser.id);
    if (result.success) toast({ title: 'Message unsent' });
    else toast({ title: 'Could not unsend', description: result.error, variant: 'destructive' });
  };

  const handleForwardMessage = (message: Message) => {
    setForwardingMessage(message);
    setIsForwardDialogOpen(true);
  };

  const handlePerformForward = async (targetConv: Conversation) => {
    if (!forwardingMessage || !currentUser) return;
    setIsForwarding(true);
    try {
      await handleSendMessage(
        forwardingMessage.content,
        forwardingMessage.mediaUrl || undefined,
        forwardingMessage.type,
        targetConv.id,
        forwardingMessage.songMeta || null
      );
      toast({ title: `Forwarded to @${getOtherParticipant(targetConv)?.username}` });
      setIsForwardDialogOpen(false);
    } catch {
      toast({ title: 'Forward failed', variant: 'destructive' });
    } finally {
      setIsForwarding(false);
    }
  };

  const handleDeleteThread = async (convId: string) => {
    if (!currentUser || !db) return;
    try {
      await deleteDoc(doc(db, 'conversations', convId));
      if (activeConvId === convId) {
        setActiveConvId(null);
        setMobileView('list');
      }
      showIsland({ title: 'Thread deleted', type: 'success' });
      setMgmtMenuConv(null);
      setDeleteTargetConv(null);
    } catch {
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({ path: `conversations/${convId}`, operation: 'delete' })
      );
    }
  };

  // User search for New Conversation modal
  const performUserSearch = useCallback(
    async (term: string) => {
      if (!term.trim() || !currentUser || !db) {
        setSearchedUsers([]);
        return;
      }
      setIsSearchingUsers(true);
      try {
        const clean = term.trim().toLowerCase().replace(/^@/, '');
        const q = query(
          collection(db, 'users'),
          where('username', '>=', clean),
          where('username', '<=', clean + '\uf8ff'),
          limit(10)
        );
        const snapshot = await getDocs(q);
        setSearchedUsers(
          snapshot.docs
            .filter((d) => d.id !== currentUser.id && !currentUser.blockedUserIds?.includes(d.id))
            .map((d) => ({ id: d.id, ...d.data() } as UserSummary))
        );
      } catch {
        setSearchedUsers([]);
      } finally {
        setIsSearchingUsers(false);
      }
    },
    [currentUser]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchUsername.trim()) performUserSearch(searchUsername);
      else setSearchedUsers([]);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchUsername, performUserSearch]);

  const filteredConversations = useMemo(() => {
    if (!currentUser) return [];
    const uid = currentUser.id;
    const term = sidebarSearch.trim().toLowerCase();

    const byFolder = conversations.filter((conv) => {
      const isArchived = Boolean(conv.archivedBy?.includes(uid));
      const isIgnored = Boolean(conv.ignoredBy?.includes(uid));
      if (folderTab === 'archived') return isArchived;
      if (folderTab === 'requests') return isIgnored && !isArchived;
      return !isArchived && !isIgnored;
    });

    const filtered = term
      ? byFolder.filter((conv) => {
          const other = getOtherParticipant(conv);
          const nick = conv.nicknames?.[other?.id || ''] || '';
          return (
            other?.username?.toLowerCase().includes(term) ||
            other?.displayName?.toLowerCase().includes(term) ||
            nick.toLowerCase().includes(term) ||
            conv.lastMessage?.content?.toLowerCase().includes(term)
          );
        })
      : byFolder;

    // Sort Pinned first, then by updatedAt descending
    return [...filtered].sort((a, b) => {
      const aPinned = a.pinnedBy?.includes(uid) ? 1 : 0;
      const bPinned = b.pinnedBy?.includes(uid) ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      const aTime = parseSafeDate(a.updatedAt)?.getTime() || 0;
      const bTime = parseSafeDate(b.updatedAt)?.getTime() || 0;
      return bTime - aTime;
    });
  }, [conversations, folderTab, sidebarSearch, currentUser, getOtherParticipant]);

  const folderCounts = useMemo(() => {
    if (!currentUser) return { chats: 0, requests: 0, archived: 0 };
    const uid = currentUser.id;
    let chats = 0;
    let requests = 0;
    let archived = 0;
    conversations.forEach((c) => {
      if (c.archivedBy?.includes(uid)) archived++;
      else if (c.ignoredBy?.includes(uid)) requests++;
      else chats++;
    });
    return { chats, requests, archived };
  }, [conversations, currentUser]);

  const filteredMessages = useMemo(() => {
    const nonExpired = messages.filter((m) => {
      if (!m.isDisappearing || !m.expiresAt) return true;
      const exp = parseSafeDate(m.expiresAt);
      return !exp || exp.getTime() > nowTick;
    });
    if (!chatSearch.trim()) return nonExpired;
    const term = chatSearch.toLowerCase();
    return nonExpired.filter((m) => m.content?.toLowerCase().includes(term));
  }, [messages, chatSearch, nowTick]);

  const filteredForwardConvs = useMemo(() => {
    if (!forwardSearch.trim()) return conversations;
    const term = forwardSearch.toLowerCase();
    return conversations.filter((conv) => {
      const other = getOtherParticipant(conv);
      return (
        other?.username?.toLowerCase().includes(term) ||
        other?.displayName?.toLowerCase().includes(term)
      );
    });
  }, [conversations, forwardSearch, getOtherParticipant]);

  const pinnedMessages = useMemo(() => messages.filter((m) => m.isPinned && !m.isUnsent), [messages]);
  const mediaMessages = useMemo(
    () => messages.filter((m) => !m.isUnsent && (m.type === 'image' || m.type === 'video') && m.mediaUrl),
    [messages]
  );

  const activeOther = activeConversation ? getOtherParticipant(activeConversation) : undefined;
  const activeIsBlocked = Boolean(
    currentUser &&
      activeOther &&
      (currentUser.blockedUserIds?.includes(activeOther.id) ||
        otherUserPrefs?.blockedUserIds?.includes(currentUser.id))
  );
  const showOtherOnlineStatus =
    activeOther &&
    !activeIsBlocked &&
    otherUserPrefs?.privacySettings?.onlineStatus !== 'none' &&
    userStatuses[activeOther.id] === 'online';

  const lastOutgoingMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].senderId === currentUser?.id && !messages[i].isUnsent) {
        return messages[i].id;
      }
    }
    return null;
  }, [messages, currentUser?.id]);

  const handleSaveMedia = async (url: string) => {
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `dvhideout-media-${Date.now()}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
      toast({ title: 'Media downloaded' });
    } catch {
      toast({ title: 'Could not download file', variant: 'destructive' });
    }
  };

  return (
    <div
      className="flex w-full min-w-0 max-w-7xl mx-auto h-[calc(100dvh-13rem)] min-h-[420px] md:h-[760px] border border-border/50 rounded-2xl sm:rounded-[2rem] bg-card/75 shadow-2xl overflow-hidden"
      style={{
        backdropFilter: 'blur(22px) saturate(155%)',
        WebkitBackdropFilter: 'blur(22px) saturate(155%)',
      }}
    >
      {/* Left Sidebar: Conversations & Active Strip */}
      <aside
        className={cn(
          'w-full min-w-0 overflow-hidden md:w-[340px] lg:w-[360px] md:border-r border-border/40 flex flex-col bg-background/50',
          mobileView === 'chat' ? 'hidden md:flex' : 'flex'
        )}
      >
        <div className="p-3.5 sm:p-5 pb-3 space-y-3.5 sm:space-y-4 min-w-0">
          <div className="flex justify-between items-center">
            <div>
              <h2 className="text-2xl font-headline font-bold tracking-tight">Messages</h2>
              <p className="text-xs text-muted-foreground">Real-time encrypted threads</p>
            </div>
            <Button
              variant="outline"
              size="icon"
              aria-label="New message"
              className="rounded-full h-11 w-11 shadow-sm border-border/60 hover:bg-primary/10 hover:text-primary"
              onClick={() => setIsAddMutualsDialogOpen(true)}
            >
              <Plus className="h-5 w-5" />
            </Button>
          </div>

          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search people or messages..."
              className="pl-10 pr-9 h-11 rounded-2xl bg-muted/40 border-border/40 text-sm"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
            />
            {sidebarSearch && (
              <button
                type="button"
                onClick={() => setSidebarSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Folder Tabs: Chats / Requests / Archived */}
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-muted/40 p-1 border border-border/30">
            {(
              [
                { id: 'chats', label: 'Chats', count: folderCounts.chats },
                { id: 'requests', label: 'Requests', count: folderCounts.requests },
                { id: 'archived', label: 'Archived', count: folderCounts.archived },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFolderTab(tab.id)}
                className={cn(
                  'min-h-[38px] rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1 whitespace-nowrap',
                  folderTab === tab.id
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span className="text-[11px] opacity-65 tabular-nums">({tab.count})</span>
                )}
              </button>
            ))}
          </div>

          {/* Active Friends & Status Strip */}
          {folderTab === 'chats' && (
            <ScrollArea className="w-full min-w-0 whitespace-nowrap">
              <div className="flex w-max gap-3 pb-2">
                {currentUser && (
                  <button
                    type="button"
                    onClick={() => router.push('/status/create')}
                    className="flex flex-col items-center gap-1.5 shrink-0 group focus:outline-none"
                  >
                    <div className="relative">
                      <div
                        className={cn(
                          'w-[52px] h-[52px] p-0.5 rounded-full',
                          statusMap.has(currentUser.id)
                            ? 'bg-gradient-to-tr from-amber-500 via-rose-500 to-primary'
                            : 'border border-border/60'
                        )}
                      >
                        <Avatar className="h-12 w-12 border-2 border-background group-hover:scale-105 transition-transform">
                          <AvatarImage src={currentUser.avatarUrl} />
                          <AvatarFallback className="font-bold">
                            {currentUser.username.substring(0, 1).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                      </div>
                      <span className="absolute bottom-0 right-0 w-5 h-5 bg-primary text-primary-foreground rounded-full flex items-center justify-center border-2 border-background shadow">
                        <Plus className="h-3 w-3" />
                      </span>
                    </div>
                    <span className="text-[11px] font-medium text-muted-foreground w-14 truncate">
                      Your Note
                    </span>
                  </button>
                )}

                {onlineFriends.map((friend) => {
                  const hasStatus = statusMap.has(friend.id);
                  const isOnline = userStatuses[friend.id] === 'online';
                  const matchingConv = conversations.find(
                    (c) => !c.isGroup && c.participantIds.includes(friend.id)
                  );
                  return (
                    <button
                      type="button"
                      key={friend.id}
                      onClick={() => {
                        if (hasStatus) {
                          setSelectedUserForStatus(friend as AppUserType);
                          setIsStatusViewerOpen(true);
                        } else if (matchingConv) {
                          handleSelectConversation(matchingConv);
                        }
                      }}
                      className="flex flex-col items-center gap-1.5 shrink-0 group focus:outline-none"
                    >
                      <div className="relative">
                        <div
                          className={cn(
                            'p-0.5 rounded-full',
                            hasStatus && 'bg-gradient-to-tr from-amber-500 via-rose-500 to-primary'
                          )}
                        >
                          <Avatar className="h-12 w-12 border-2 border-background shadow-sm group-hover:scale-105 transition-transform">
                            <AvatarImage src={friend.avatarUrl} />
                            <AvatarFallback className="font-bold">
                              {friend.username.substring(0, 1).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                        </div>
                        {isOnline && (
                          <span className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 bg-emerald-500 rounded-full border-2 border-background" />
                        )}
                      </div>
                      <span className="text-[11px] font-medium text-foreground/80 truncate w-14 text-center">
                        @{friend.username}
                      </span>
                    </button>
                  );
                })}
              </div>
              <ScrollBar orientation="horizontal" className="hidden" />
            </ScrollArea>
          )}
        </div>

        {/* Thread List */}
        <ScrollArea className="flex-1 min-w-0">
          <div className="px-2.5 sm:px-3 pb-16 space-y-1">
            {isLoadingConversations ? (
              <div className="flex justify-center py-14">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : filteredConversations.length > 0 ? (
              filteredConversations.map((conv) => {
                const other = getOtherParticipant(conv);
                const isActive = activeConversation?.id === conv.id;
                const isUnread =
                  conv.lastMessage?.senderId !== currentUser?.id &&
                  conv.lastMessage?.isRead === false;
                const isOnline =
                  Boolean(other && userStatuses[other.id] === 'online') &&
                  !currentUser?.blockedUserIds?.includes(other?.id || '');
                const isPinned = Boolean(conv.pinnedBy?.includes(currentUser?.id || ''));
                const isMuted = Boolean(conv.mutedBy?.includes(currentUser?.id || ''));
                const date = parseSafeDate(conv.updatedAt);
                const nickname = conv.nicknames?.[other?.id || ''];
                const displayName = nickname || other?.displayName || `@${other?.username || 'user'}`;

                return (
                  <div
                    key={conv.id}
                    onPointerDown={(e) => {
                      pointerStartRef.current = { x: e.clientX, y: e.clientY };
                      longPressTimerRef.current = setTimeout(() => {
                        if (typeof window !== 'undefined' && window.navigator?.vibrate) {
                          window.navigator.vibrate(40);
                        }
                        setMgmtMenuConv(conv);
                      }, 550);
                    }}
                    onPointerMove={(e) => {
                      if (!pointerStartRef.current || !longPressTimerRef.current) return;
                      const dx = Math.abs(e.clientX - pointerStartRef.current.x);
                      const dy = Math.abs(e.clientY - pointerStartRef.current.y);
                      if (dx > 10 || dy > 10) {
                        clearTimeout(longPressTimerRef.current);
                        longPressTimerRef.current = null;
                      }
                    }}
                    onPointerUp={() => {
                      if (longPressTimerRef.current) {
                        clearTimeout(longPressTimerRef.current);
                        longPressTimerRef.current = null;
                      }
                    }}
                    onPointerCancel={() => {
                      if (longPressTimerRef.current) {
                        clearTimeout(longPressTimerRef.current);
                        longPressTimerRef.current = null;
                      }
                    }}
                    onClick={() => handleSelectConversation(conv)}
                    className={cn(
                      'flex items-center gap-3.5 p-3 cursor-pointer rounded-2xl transition-all group relative select-none min-h-[68px]',
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-lg shadow-primary/20'
                        : 'hover:bg-muted/55'
                    )}
                  >
                    <div className="relative shrink-0">
                      <div
                        className={cn(
                          'p-0.5 rounded-full',
                          other && statusMap.has(other.id)
                            ? 'bg-gradient-to-tr from-amber-500 via-rose-500 to-primary'
                            : ''
                        )}
                      >
                        <Avatar className="h-12 w-12 border-2 border-background shadow-sm">
                          <AvatarImage src={other?.avatarUrl} />
                          <AvatarFallback className="bg-muted text-primary font-bold">
                            {other?.username?.substring(0, 2).toUpperCase() || '??'}
                          </AvatarFallback>
                        </Avatar>
                      </div>
                      {isOnline && (
                        <span className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 bg-emerald-500 rounded-full border-2 border-background" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-center gap-2">
                        <span
                          className={cn(
                            'text-sm truncate flex items-center gap-1.5',
                            isUnread ? 'font-bold' : 'font-semibold'
                          )}
                        >
                          {isPinned && <Pin className="h-3 w-3 shrink-0 opacity-80" />}
                          <span className="truncate">{displayName}</span>
                          {isMuted && <VolumeX className="h-3 w-3 shrink-0 opacity-60" />}
                        </span>
                        <span
                          className={cn(
                            'text-[11px] shrink-0 tabular-nums',
                            isActive ? 'text-primary-foreground/80' : 'text-muted-foreground'
                          )}
                        >
                          {date ? formatDistanceToNow(date, { addSuffix: false }) : ''}
                        </span>
                      </div>
                      <p
                        className={cn(
                          'text-xs truncate mt-0.5',
                          isActive
                            ? 'text-primary-foreground/85'
                            : isUnread
                              ? 'font-semibold text-foreground'
                              : 'text-muted-foreground'
                        )}
                      >
                        {conv.lastMessage?.senderId === currentUser?.id ? 'You: ' : ''}
                        {conv.lastMessage?.content || 'Started a thread'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isUnread && !isActive && (
                        <span className="w-2.5 h-2.5 bg-primary rounded-full" />
                      )}
                      <button
                        type="button"
                        aria-label="Thread options"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMgmtMenuConv(conv);
                        }}
                        className={cn(
                          'h-9 w-9 rounded-full flex items-center justify-center transition-opacity sm:opacity-0 sm:group-hover:opacity-100',
                          isActive
                            ? 'text-primary-foreground hover:bg-white/15'
                            : 'text-muted-foreground hover:bg-muted'
                        )}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-16 px-6 space-y-2 text-muted-foreground">
                <MessageSquare className="h-10 w-10 mx-auto opacity-30" />
                <p className="text-sm font-medium text-foreground">
                  {folderTab === 'archived'
                    ? 'No archived threads'
                    : folderTab === 'requests'
                      ? 'No ignored threads'
                      : 'No conversations yet'}
                </p>
                {folderTab === 'chats' && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsAddMutualsDialogOpen(true)}
                    className="mt-2 min-h-[40px] rounded-xl"
                  >
                    Start a Conversation
                  </Button>
                )}
              </div>
            )}
          </div>
        </ScrollArea>
      </aside>

      {/* Main Conversation View */}
      <main
        className={cn(
          'flex-1 min-w-0 w-full flex flex-col bg-background/40 h-full max-w-full overflow-hidden relative',
          mobileView === 'chat' ? 'flex' : 'hidden md:flex'
        )}
      >
        {activeConversation ? (
          <>
            {/* Chat Header */}
            <header className="px-2.5 sm:px-4 py-2.5 sm:py-3 border-b border-border/40 bg-card/70 backdrop-blur-xl flex items-center justify-between gap-1.5 sm:gap-2 z-10 min-w-0">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Back to thread list"
                  className="md:hidden shrink-0 h-11 w-11 rounded-full"
                  onClick={() => setMobileView('list')}
                >
                  <ArrowLeft className="h-5 w-5" />
                </Button>
                {activeOther && (
                  <Link href={`/profile/${activeOther.id}`} className="relative shrink-0">
                    <Avatar className="h-10 w-10 border border-border/60 shadow-sm">
                      <AvatarImage src={activeOther.avatarUrl} />
                      <AvatarFallback className="font-bold">
                        {activeOther.username.substring(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    {showOtherOnlineStatus && (
                      <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 rounded-full border-2 border-background" />
                    )}
                  </Link>
                )}
                <div className="min-w-0">
                  <h3 className="font-semibold text-sm sm:text-base truncate">
                    {activeConversation.nicknames?.[activeOther?.id || ''] ||
                      activeOther?.displayName ||
                      `@${activeOther?.username || 'user'}`}
                  </h3>
                  <p className="text-xs text-muted-foreground truncate">
                    {otherUserTyping ? (
                      <span className="text-primary font-medium">Typing...</span>
                    ) : showOtherOnlineStatus ? (
                      <span className="text-emerald-500 font-medium">Active now</span>
                    ) : (
                      `@${activeOther?.username || 'user'}`
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                <Button
                  type="button"
                  variant={activeConversation.vanishMode?.enabled ? 'secondary' : 'ghost'}
                  size="icon"
                  aria-label="Toggle Vanish Mode"
                  title={activeConversation.vanishMode?.enabled ? 'Vanish Mode Active' : 'Enable Vanish Mode'}
                  className={cn(
                    'rounded-full h-10 w-10 sm:h-11 sm:w-11 transition-colors',
                    activeConversation.vanishMode?.enabled &&
                      'bg-violet-500/20 text-violet-400 hover:bg-violet-500/30 ring-1 ring-violet-500/40'
                  )}
                  onClick={async () => {
                    if (!currentUser) return;
                    const nextEnabled = !activeConversation.vanishMode?.enabled;
                    const dur = activeConversation.vanishMode?.durationSeconds || 30;
                    const res = await clientToggleVanishMode(
                      activeConversation.id,
                      currentUser.id,
                      nextEnabled,
                      dur
                    );
                    if (res.success) {
                      showIsland({
                        title: nextEnabled ? 'Vanish Mode ON' : 'Vanish Mode OFF',
                        description: nextEnabled
                          ? `Messages disappear ${dur}s after seen`
                          : 'Standard message persistence restored',
                        type: nextEnabled ? 'info' : 'success',
                      });
                    }
                  }}
                >
                  <Flame className={cn('h-4 w-4', activeConversation.vanishMode?.enabled && 'fill-current')} />
                </Button>

                <Button
                  variant={isChatSearchOpen ? 'secondary' : 'ghost'}
                  size="icon"
                  aria-label="Search in conversation"
                  className="rounded-full h-10 w-10 sm:h-11 sm:w-11"
                  onClick={() => {
                    setIsChatSearchOpen((v) => !v);
                    setChatSearch('');
                  }}
                >
                  <Search className="h-4 w-4" />
                </Button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant={viewMode !== 'chat' ? 'secondary' : 'ghost'}
                      size="icon"
                      aria-label="Filter thread content"
                      className="rounded-full h-10 w-10 sm:h-11 sm:w-11 relative"
                    >
                      <ImageIcon className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="rounded-2xl p-1.5 w-44">
                    <DropdownMenuItem onClick={() => setViewMode('chat')} className="gap-2.5 rounded-xl h-10">
                      <MessageSquare className="h-4 w-4" /> Messages
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setViewMode('media')} className="gap-2.5 rounded-xl h-10">
                      <ImageIcon className="h-4 w-4" /> Photos &amp; Videos
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setViewMode('audio')} className="gap-2.5 rounded-xl h-10">
                      <Volume2 className="h-4 w-4" /> Audio &amp; Tracks
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setViewMode('links')} className="gap-2.5 rounded-xl h-10">
                      <LinkIcon className="h-4 w-4" /> Shared Links
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label="Chat settings" className="rounded-full h-10 w-10 sm:h-11 sm:w-11">
                      <MoreHorizontal className="h-5 w-5" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="rounded-2xl w-60 p-1.5">
                    {activeOther && (
                      <DropdownMenuItem
                        onClick={() => router.push(`/profile/${activeOther.id}`)}
                        className="gap-2.5 rounded-xl h-10 text-xs font-semibold"
                      >
                        <User className="h-4 w-4" /> View Profile
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      onClick={() => {
                        setNicknameValue(activeConversation.nicknames?.[activeOther?.id || ''] || '');
                        setNicknameDialogOpen(true);
                      }}
                      className="gap-2.5 rounded-xl h-10 text-xs font-semibold"
                    >
                      <Edit3 className="h-4 w-4" /> Edit Nickname
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => handleMute(activeConversation)}
                      className="gap-2.5 rounded-xl h-10 text-xs font-semibold"
                    >
                      {activeConversation.mutedBy?.includes(currentUser?.id || '') ? (
                        <>
                          <Volume2 className="h-4 w-4" /> Unmute Notifications
                        </>
                      ) : (
                        <>
                          <VolumeX className="h-4 w-4" /> Mute Notifications
                        </>
                      )}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={async () => {
                        if (!currentUser) return;
                        const isArch = Boolean(activeConversation.archivedBy?.includes(currentUser.id));
                        await clientToggleArchiveThread(activeConversation.id, currentUser.id, !isArch);
                        toast({ title: isArch ? 'Moved back to Chats' : 'Archived thread' });
                      }}
                      className="gap-2.5 rounded-xl h-10 text-xs font-semibold"
                    >
                      {activeConversation.archivedBy?.includes(currentUser?.id || '') ? (
                        <>
                          <ArchiveRestore className="h-4 w-4" /> Unarchive Chat
                        </>
                      ) : (
                        <>
                          <Archive className="h-4 w-4" /> Archive Chat
                        </>
                      )}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="rounded-xl px-3 py-2">
                      <div className="flex flex-col gap-2 w-full">
                        <p className="text-[11px] font-semibold text-muted-foreground">Bubble Theme</p>
                        <div className="flex flex-wrap gap-2">
                          {CHAT_THEMES.map((t) => (
                            <button
                              type="button"
                              key={t.name}
                              onClick={() => handleSetTheme(t.color)}
                              className={cn(
                                'h-6 w-6 rounded-full border border-white/25 transition-transform hover:scale-110',
                                activeConversation.themeColor === t.color && 'ring-2 ring-foreground'
                              )}
                              style={{ background: t.color }}
                              title={t.name}
                            />
                          ))}
                        </div>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="rounded-xl px-3 py-2">
                      <div className="flex flex-col gap-2 w-full">
                        <p className="text-[11px] font-semibold text-muted-foreground">Quick Reaction Button</p>
                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_REACT_EMOJIS.map((em) => (
                            <button
                              type="button"
                              key={em}
                              onClick={async () => {
                                await clientSetQuickEmoji(activeConversation.id, em);
                                toast({ title: `Quick reaction set to ${em}` });
                              }}
                              className={cn(
                                'h-7 w-7 rounded-full flex items-center justify-center text-base transition-transform hover:scale-115',
                                (activeConversation.quickEmoji || '👍') === em && 'bg-primary/20 ring-1 ring-primary'
                              )}
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => setBlockDialogOpen(true)}
                      className="gap-2.5 rounded-xl h-10 text-xs font-semibold text-amber-500 focus:text-amber-500"
                    >
                      <ShieldBan className="h-4 w-4" />
                      {currentUser?.blockedUserIds?.includes(activeOther?.id || '')
                        ? 'Unblock User'
                        : 'Block User'}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setDeleteTargetConv(activeConversation)}
                      className="gap-2.5 rounded-xl h-10 text-xs font-semibold text-destructive focus:text-destructive focus:bg-destructive/10"
                    >
                      <Trash2 className="h-4 w-4" /> Delete Chat
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </header>

            {/* Vanish Mode Live Banner */}
            {activeConversation.vanishMode?.enabled && (
              <div className="px-3 sm:px-5 py-2 border-b border-violet-500/25 bg-gradient-to-r from-violet-950/60 via-indigo-950/50 to-fuchsia-950/50 text-violet-100 flex flex-wrap items-center justify-between gap-2 text-xs z-10">
                <div className="flex items-center gap-2 min-w-0">
                  <Flame className="h-4 w-4 text-violet-300 shrink-0" />
                  <span className="font-semibold truncate">
                    Vanish Mode · Disappears {activeConversation.vanishMode.durationSeconds}s after seen
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {VANISH_DURATIONS.map((d) => (
                    <button
                      key={d.seconds}
                      type="button"
                      onClick={() =>
                        currentUser &&
                        clientToggleVanishMode(activeConversation.id, currentUser.id, true, d.seconds)
                      }
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[11px] font-semibold transition-colors',
                        activeConversation.vanishMode?.durationSeconds === d.seconds
                          ? 'bg-violet-400 text-zinc-950'
                          : 'bg-white/10 hover:bg-white/20 text-violet-100'
                      )}
                    >
                      {d.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      currentUser &&
                      clientToggleVanishMode(activeConversation.id, currentUser.id, false, 30)
                    }
                    className="ml-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/15 hover:bg-white/25"
                  >
                    Off
                  </button>
                </div>
              </div>
            )}

            {/* In-chat search bar */}
            {isChatSearchOpen && (
              <div className="px-4 py-2 border-b border-border/40 bg-muted/30 flex items-center gap-2">
                <Search className="h-4 w-4 text-muted-foreground shrink-0" />
                <Input
                  autoFocus
                  placeholder="Find messages in this thread..."
                  value={chatSearch}
                  onChange={(e) => setChatSearch(e.target.value)}
                  className="h-9 bg-background/60 border-border/40 rounded-xl text-sm"
                />
                {chatSearch && (
                  <span className="text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                    {filteredMessages.length} found
                  </span>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 rounded-full shrink-0"
                  onClick={() => {
                    setIsChatSearchOpen(false);
                    setChatSearch('');
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            )}

            {viewMode === 'chat' ? (
              <>
                {/* Message Feed */}
                <div
                  ref={scrollContainerRef}
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                    setShowScrollBottom(distFromBottom > 240);
                  }}
                  className={cn(
                    'flex-1 min-w-0 overflow-y-auto overflow-x-hidden px-3 sm:px-6 py-4 sm:py-5 transition-colors duration-300',
                    activeConversation.vanishMode?.enabled &&
                      'bg-gradient-to-b from-violet-950/20 via-background/40 to-fuchsia-950/15'
                  )}
                >
                  <div className="flex flex-col gap-1 pb-6 min-w-0 w-full">
                    {/* Pinned Messages Banner */}
                    {pinnedMessages.length > 0 && (
                      <div className="mb-4 p-3 rounded-2xl bg-primary/[0.07] border border-primary/20 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-primary flex items-center gap-1.5">
                            <Pin className="h-3.5 w-3.5" /> {pinnedMessages.length} Pinned
                          </span>
                        </div>
                        {pinnedMessages.slice(-2).map((pm) => (
                          <div
                            key={pm.id}
                            className="flex items-center justify-between gap-2 text-xs text-foreground/85 bg-background/60 px-3 py-1.5 rounded-xl"
                          >
                            <span className="truncate">{pm.content || 'Attachment'}</span>
                            <button
                              type="button"
                              onClick={() => handleTogglePinMessage(pm)}
                              className="text-muted-foreground hover:text-foreground shrink-0"
                              title="Unpin"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {isLoadingMessages ? (
                      <div className="flex justify-center py-16">
                        <Loader2 className="h-7 w-7 animate-spin text-primary" />
                      </div>
                    ) : filteredMessages.length === 0 ? (
                      <div className="text-center py-16 space-y-2 text-muted-foreground">
                        <p className="text-sm font-medium text-foreground">
                          {chatSearch ? 'No messages match your search' : `Say hello to @${activeOther?.username || 'friend'}`}
                        </p>
                        {!chatSearch && (
                          <p className="text-xs">Send a message, poll, secret reveal, or schedule one below.</p>
                        )}
                      </div>
                    ) : (
                      filteredMessages.map((msg, index) => {
                        const isMe = msg.senderId === currentUser?.id;
                        const prevMsg = filteredMessages[index - 1];
                        const nextMsg = filteredMessages[index + 1];
                        const isPrevSame = prevMsg?.senderId === msg.senderId;
                        const isNextSame = nextMsg?.senderId === msg.senderId;

                        const date = parseSafeDate(msg.timestamp);
                        const prevDate = parseSafeDate(prevMsg?.timestamp);
                        const showDateHeader =
                          index === 0 ||
                          Boolean(date && prevDate && date.getTime() - prevDate.getTime() > 30 * 60 * 1000);

                        const seenByOther =
                          Boolean(activeOther?.id && msg.readBy?.includes(activeOther.id)) ||
                          (activeConversation.lastMessage?.id === msg.id &&
                            activeConversation.lastMessage?.isRead === true);
                        const showSeenReceipt =
                          isMe &&
                          msg.id === lastOutgoingMessageId &&
                          otherUserPrefs?.privacySettings?.readReceipts !== false;

                        const myReaction = currentUser ? msg.reactions?.[currentUser.id] : undefined;
                        const reactionEntries = msg.reactions ? Object.values(msg.reactions) : [];

                        // Disappearing countdown
                        const expDate = parseSafeDate(msg.expiresAt);
                        const remainingSecs = expDate ? Math.max(0, Math.ceil((expDate.getTime() - nowTick) / 1000)) : null;

                        // Secret reveal state
                        const isTapReveal = msg.revealMode === 'tap_reveal' && !msg.isUnsent;
                        const isViewOnce = msg.revealMode === 'view_once' && !msg.isUnsent;
                        const hasRevealedTap = Boolean(
                          currentUser && (isMe || msg.revealedBy?.includes(currentUser.id))
                        );
                        const hasViewedOnce = Boolean(currentUser && msg.viewedBy?.includes(currentUser.id));
                        const peerViewedOnce = Boolean(activeOther?.id && msg.viewedBy?.includes(activeOther.id));
                        const peerRevealedTap = Boolean(activeOther?.id && msg.revealedBy?.includes(activeOther.id));

                        // Poll stats
                        const pollTotalVotes =
                          msg.type === 'poll' && msg.poll
                            ? msg.poll.options.reduce((sum, o) => sum + (o.voterIds?.length || 0), 0)
                            : 0;

                        const triggerDoubleTapHeart = () => {
                          if (msg.isUnsent) return;
                          handleReaction(msg, '❤️');
                          setHeartBurstMsgId(msg.id);
                          setTimeout(() => {
                            setHeartBurstMsgId((curr) => (curr === msg.id ? null : curr));
                          }, 700);
                        };

                        return (
                          <div key={msg.id} className={cn('flex flex-col min-w-0 w-full', !isNextSame ? 'mb-3' : 'mb-0.5')}>
                            {showDateHeader && date && (
                              <div className="self-center my-4 text-[11px] font-medium text-muted-foreground">
                                {formatPreciseTimestamp(msg.timestamp)}
                              </div>
                            )}

                            <div
                              className={cn(
                                'flex items-end gap-1.5 sm:gap-2 group max-w-[90%] sm:max-w-[74%] min-w-0',
                                isMe ? 'self-end flex-row-reverse' : 'self-start flex-row'
                              )}
                            >
                              {!isMe && (
                                <div className="w-7 shrink-0">
                                  {!isNextSame && activeOther && (
                                    <Avatar className="h-7 w-7 border border-border/50">
                                      <AvatarImage src={activeOther.avatarUrl} />
                                      <AvatarFallback className="text-[10px] font-bold">
                                        {activeOther.username.substring(0, 1).toUpperCase()}
                                      </AvatarFallback>
                                    </Avatar>
                                  )}
                                </div>
                              )}

                              <div className={cn('relative flex flex-col min-w-0 max-w-full', isMe ? 'items-end' : 'items-start')}>
                                {/* Bubble Container: Double-tap to ❤️, long-press opens action menu */}
                                <div
                                  onDoubleClick={(e) => {
                                    if ((e.target as HTMLElement).closest('button, a, audio, video')) return;
                                    triggerDoubleTapHeart();
                                  }}
                                  onPointerDown={() => {
                                    if (msg.isUnsent) return;
                                    bubblePressTimerRef.current = setTimeout(() => {
                                      setOpenMenuMsgId(msg.id);
                                    }, 480);
                                  }}
                                  onPointerUp={(e) => {
                                    if (bubblePressTimerRef.current) {
                                      clearTimeout(bubblePressTimerRef.current);
                                      bubblePressTimerRef.current = null;
                                    }
                                    if (e.pointerType === 'touch' && !(e.target as HTMLElement).closest('button, a, audio, video')) {
                                      const now = Date.now();
                                      if (
                                        lastBubbleTapRef.current &&
                                        lastBubbleTapRef.current.id === msg.id &&
                                        now - lastBubbleTapRef.current.time < 280
                                      ) {
                                        lastBubbleTapRef.current = null;
                                        triggerDoubleTapHeart();
                                      } else {
                                        lastBubbleTapRef.current = { id: msg.id, time: now };
                                      }
                                    }
                                  }}
                                  onPointerCancel={() => {
                                    if (bubblePressTimerRef.current) {
                                      clearTimeout(bubblePressTimerRef.current);
                                      bubblePressTimerRef.current = null;
                                    }
                                  }}
                                  className={cn(
                                    'px-3 sm:px-3.5 py-2 sm:py-2.5 text-sm transition-all relative select-text shadow-sm max-w-full min-w-0',
                                    isMe
                                      ? 'text-white'
                                      : 'bg-muted/80 text-foreground border border-border/30',
                                    isMe
                                      ? cn(
                                          'rounded-2xl',
                                          isPrevSame && 'rounded-tr-md',
                                          isNextSame && 'rounded-br-md'
                                        )
                                      : cn(
                                          'rounded-2xl',
                                          isPrevSame && 'rounded-tl-md',
                                          isNextSame && 'rounded-bl-md'
                                        ),
                                    msg.isDisappearing &&
                                      !msg.isUnsent &&
                                      'ring-1 ring-violet-400/50 shadow-[0_0_16px_rgba(139,92,246,0.18)]',
                                    msg.isUnsent && 'italic opacity-65 bg-muted/50 text-muted-foreground border border-border/40',
                                    (msg.type === 'image' || msg.type === 'video') &&
                                      !msg.content &&
                                      !msg.isUnsent &&
                                      !isTapReveal &&
                                      !isViewOnce &&
                                      'bg-transparent p-0 border-none shadow-none'
                                  )}
                                  style={{
                                    background:
                                      (msg.type === 'image' || msg.type === 'video') &&
                                      !msg.content &&
                                      !msg.isUnsent &&
                                      !isTapReveal &&
                                      !isViewOnce
                                        ? undefined
                                        : !isMe || msg.isUnsent
                                          ? undefined
                                          : msg.isDisappearing
                                            ? 'linear-gradient(135deg, #6d28d9 0%, #9333ea 100%)'
                                            : activeConversation.themeColor || 'hsl(var(--primary))',
                                  }}
                                >
                                  {/* Floating Double-Tap Heart Burst */}
                                  {heartBurstMsgId === msg.id && (
                                    <span
                                      aria-hidden="true"
                                      className="pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 z-30 animate-bounce"
                                    >
                                      <Heart className="h-7 w-7 text-rose-500 fill-rose-500 drop-shadow-lg" />
                                    </span>
                                  )}

                                  {msg.statusContext && !msg.isUnsent && (
                                    <div className="mb-2 p-2 rounded-xl bg-black/15 border border-white/10 text-xs space-y-1">
                                      <p className="text-[10px] uppercase tracking-wider opacity-75">
                                        Replied to story
                                      </p>
                                      {msg.statusContext.note && (
                                        <p className="italic truncate opacity-90">{msg.statusContext.note}</p>
                                      )}
                                    </div>
                                  )}

                                  {msg.replyTo && !msg.isUnsent && (
                                    <div
                                      className={cn(
                                        'p-2 px-2.5 rounded-xl text-xs mb-2 border truncate max-w-full min-w-0',
                                        isMe
                                          ? 'bg-black/20 border-white/15 text-white/90'
                                          : 'bg-background/60 border-border/40 text-muted-foreground'
                                      )}
                                    >
                                      <p className="text-[10px] font-semibold opacity-80">
                                        @{msg.replyTo.username}
                                      </p>
                                      <p className="truncate">{msg.replyTo.content}</p>
                                    </div>
                                  )}

                                  {/* Feature 4: View-Once Message Capsule */}
                                  {isViewOnce ? (
                                    isMe ? (
                                      <div className="flex items-center gap-2.5 py-0.5">
                                        <span className="h-8 w-8 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                                          {peerViewedOnce ? (
                                            <EyeOff className="h-4 w-4" />
                                          ) : (
                                            <Sparkles className="h-4 w-4" />
                                          )}
                                        </span>
                                        <div className="min-w-0">
                                          <p className="text-xs font-semibold">
                                            View Once {msg.type === 'image' ? 'Photo' : 'Secret'}
                                          </p>
                                          <p className="text-[11px] opacity-80">
                                            {peerViewedOnce ? 'Opened by recipient' : 'Delivered · Sealed'}
                                          </p>
                                        </div>
                                      </div>
                                    ) : hasViewedOnce ? (
                                      <div className="flex items-center gap-2 text-xs opacity-75 py-0.5">
                                        <EyeOff className="h-4 w-4 shrink-0" />
                                        <span className="italic font-medium">Opened · View once</span>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setViewOnceActiveMsg(msg)}
                                        className="flex items-center gap-2.5 text-left py-0.5 group/vo"
                                      >
                                        <span className="h-9 w-9 rounded-full bg-gradient-to-tr from-primary to-accent text-white flex items-center justify-center shrink-0 shadow-sm group-hover/vo:scale-105 transition-transform">
                                          <Eye className="h-4 w-4" />
                                        </span>
                                        <div>
                                          <p className="text-xs font-bold">
                                            View Once {msg.type === 'image' ? 'Photo' : 'Secret'}
                                          </p>
                                          <p className="text-[11px] opacity-75">Tap to open once</p>
                                        </div>
                                      </button>
                                    )
                                  ) : isTapReveal && !hasRevealedTap ? (
                                    /* Feature 4b: Gift-Wrapped Tap-to-Reveal Secret */
                                    <button
                                      type="button"
                                      onClick={() =>
                                        currentUser &&
                                        clientMarkMessageRevealed(
                                          activeConversation.id,
                                          msg.id,
                                          currentUser.id,
                                          'tap_reveal'
                                        )
                                      }
                                      className="flex items-center gap-2.5 py-1 text-left group/gift"
                                    >
                                      <span className="h-9 w-9 rounded-2xl bg-gradient-to-br from-amber-500 via-rose-500 to-fuchsia-600 text-white flex items-center justify-center shrink-0 shadow group-hover/gift:scale-105 transition-transform">
                                        <Gift className="h-4 w-4" />
                                      </span>
                                      <div>
                                        <p className="text-xs font-bold">Secret Message</p>
                                        <p className="text-[11px] opacity-75">Tap to unwrap</p>
                                      </div>
                                    </button>
                                  ) : (
                                    <>
                                      {/* Feature 3: Live Interactive Chat Poll */}
                                      {!msg.isUnsent && msg.type === 'poll' && msg.poll && (
                                        <div className="w-[235px] sm:w-[270px] max-w-full space-y-2.5 py-0.5">
                                          <div className="flex items-start gap-2">
                                            <BarChart3 className="h-4 w-4 shrink-0 mt-0.5 opacity-85" />
                                            <div className="min-w-0">
                                              <p className="font-bold text-sm leading-snug break-words">
                                                {msg.poll.question}
                                              </p>
                                              <p className="text-[10px] opacity-75">
                                                {msg.poll.allowMultiple ? 'Multiple choice · ' : ''}
                                                {pollTotalVotes} {pollTotalVotes === 1 ? 'vote' : 'votes'}
                                              </p>
                                            </div>
                                          </div>
                                          <div className="space-y-1.5">
                                            {msg.poll.options.map((opt) => {
                                              const votes = opt.voterIds?.length || 0;
                                              const pct =
                                                pollTotalVotes > 0
                                                  ? Math.round((votes / pollTotalVotes) * 100)
                                                  : 0;
                                              const voted = Boolean(
                                                currentUser && opt.voterIds?.includes(currentUser.id)
                                              );
                                              return (
                                                <button
                                                  key={opt.id}
                                                  type="button"
                                                  onClick={() =>
                                                    currentUser &&
                                                    clientVotePoll(
                                                      activeConversation.id,
                                                      msg.id,
                                                      opt.id,
                                                      currentUser.id
                                                    )
                                                  }
                                                  className={cn(
                                                    'relative w-full text-left rounded-xl overflow-hidden px-3 py-2 text-xs font-semibold border transition-all',
                                                    isMe
                                                      ? voted
                                                        ? 'border-white/60 bg-white/20 text-white'
                                                        : 'border-white/25 bg-black/15 text-white/95 hover:bg-black/25'
                                                      : voted
                                                        ? 'border-primary bg-primary/15 text-foreground'
                                                        : 'border-border/60 bg-background/70 text-foreground hover:bg-background'
                                                  )}
                                                >
                                                  <div
                                                    className={cn(
                                                      'absolute inset-y-0 left-0 transition-all duration-300',
                                                      isMe ? 'bg-white/20' : 'bg-primary/20'
                                                    )}
                                                    style={{ width: `${pct}%` }}
                                                  />
                                                  <div className="relative flex items-center justify-between gap-2">
                                                    <span className="flex items-center gap-1.5 min-w-0 truncate">
                                                      {voted && <Check className="h-3.5 w-3.5 shrink-0" />}
                                                      <span className="truncate">{opt.text}</span>
                                                    </span>
                                                    <span className="text-[11px] opacity-85 tabular-nums shrink-0">
                                                      {pct}%
                                                    </span>
                                                  </div>
                                                </button>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      )}

                                      {!msg.isUnsent && msg.type === 'image' && msg.mediaUrl && (
                                        <div
                                          className="relative w-44 sm:w-64 max-w-full aspect-square rounded-2xl overflow-hidden border border-white/10 cursor-pointer group/img"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setFullScreenMedia(msg.mediaUrl!);
                                          }}
                                        >
                                          <NextImage
                                            src={msg.mediaUrl}
                                            alt="Attachment"
                                            fill
                                            className="object-cover transition-transform group-hover/img:scale-105"
                                          />
                                          <div className="absolute inset-0 bg-black/20 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center">
                                            <Maximize2 className="h-6 w-6 text-white" />
                                          </div>
                                        </div>
                                      )}

                                      {!msg.isUnsent && msg.type === 'video' && msg.mediaUrl && (
                                        <video
                                          controls
                                          src={msg.mediaUrl}
                                          className="w-52 sm:w-72 max-w-full rounded-2xl border border-white/10 max-h-72 bg-black"
                                        />
                                      )}

                                      {!msg.isUnsent && msg.type === 'audio' && msg.mediaUrl && (
                                        <div className="flex items-center gap-2 py-1 w-full max-w-[240px] sm:max-w-[280px]">
                                          <div
                                            className={cn(
                                              'h-8 w-8 sm:h-9 sm:w-9 rounded-full flex items-center justify-center shrink-0',
                                              isMe ? 'bg-white/20 text-white' : 'bg-primary/15 text-primary'
                                            )}
                                          >
                                            <Volume2 className="h-4 w-4" />
                                          </div>
                                          <audio controls src={msg.mediaUrl} className="h-8 w-full min-w-0 max-w-[180px] sm:max-w-[220px]" />
                                        </div>
                                      )}

                                      {!msg.isUnsent && msg.type === 'music' && (msg.mediaUrl || msg.songMeta) && (
                                        <div className="w-[245px] sm:w-[290px] max-w-full">
                                          <SpotifyPlayer
                                            trackUrl={msg.mediaUrl}
                                            songMeta={msg.songMeta}
                                            fallbackTitle={msg.content}
                                            variant={isMe ? 'bubble-sent' : 'bubble-received'}
                                          />
                                        </div>
                                      )}

                                      {msg.isUnsent ? (
                                        <p className="text-sm italic">Message unsent</p>
                                      ) : (
                                        msg.content &&
                                        msg.type !== 'audio' &&
                                        msg.type !== 'poll' &&
                                        msg.type !== 'music' && (
                                          <p className="whitespace-pre-line break-words [overflow-wrap:anywhere] leading-relaxed">
                                            {msg.content}
                                          </p>
                                        )
                                      )}
                                    </>
                                  )}

                                  {!msg.isUnsent &&
                                    (msg.isEdited ||
                                      msg.isPinned ||
                                      msg.isDisappearing ||
                                      (isTapReveal && isMe && peerRevealedTap)) && (
                                      <div
                                        className={cn(
                                          'flex flex-wrap items-center gap-2 mt-1 text-[10px]',
                                          isMe ? 'text-white/75' : 'text-muted-foreground'
                                        )}
                                      >
                                        {msg.isEdited && <span>Edited</span>}
                                        {msg.isPinned && <Pin className="h-2.5 w-2.5" />}
                                        {msg.isDisappearing && (
                                          <span className="inline-flex items-center gap-1 tabular-nums">
                                            <Flame className="h-2.5 w-2.5" />
                                            {remainingSecs !== null
                                              ? `${remainingSecs}s`
                                              : 'Vanish'}
                                          </span>
                                        )}
                                        {isTapReveal && isMe && peerRevealedTap && (
                                          <span className="inline-flex items-center gap-0.5">
                                            <Gift className="h-2.5 w-2.5" /> Unwrapped
                                          </span>
                                        )}
                                      </div>
                                    )}

                                  {reactionEntries.length > 0 && !msg.isUnsent && (
                                    <div
                                      className={cn(
                                        'absolute -bottom-2.5 flex items-center gap-0.5 bg-background border border-border/60 rounded-full px-1.5 py-0.5 shadow-md text-xs',
                                        isMe ? 'right-1' : 'left-1'
                                      )}
                                    >
                                      {Array.from(new Set(reactionEntries)).map((emoji, idx) => (
                                        <span key={idx}>{emoji}</span>
                                      ))}
                                      {reactionEntries.length > 1 && (
                                        <span className="text-[10px] font-semibold text-muted-foreground pl-0.5">
                                          {reactionEntries.length}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {showSeenReceipt && (
                                  <div className="flex items-center gap-1 mt-1 text-[11px] text-muted-foreground">
                                    {seenByOther ? (
                                      <>
                                        <CheckCheck className="h-3.5 w-3.5 text-primary" />
                                        <span>Seen</span>
                                      </>
                                    ) : (
                                      <>
                                        <Check className="h-3.5 w-3.5" />
                                        <span>Delivered</span>
                                      </>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Quick Actions & Reactions Menu Trigger (Long-press bubble or tap icon) */}
                              <DropdownMenu
                                open={openMenuMsgId === msg.id}
                                onOpenChange={(open) => setOpenMenuMsgId(open ? msg.id : null)}
                              >
                                <DropdownMenuTrigger asChild>
                                  <button
                                    type="button"
                                    aria-label="Message actions and reactions"
                                    className="h-8 w-8 rounded-full flex items-center justify-center text-muted-foreground/60 hover:text-foreground hover:bg-muted/60 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0"
                                  >
                                    <SmilePlus className="h-4 w-4" />
                                  </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align={isMe ? 'end' : 'start'} className="rounded-2xl p-1.5 w-52">
                                  <div className="flex items-center justify-between gap-1 px-1.5 py-1.5 border-b border-border/40 mb-1">
                                    {REACTION_OPTIONS.map((opt) => (
                                      <button
                                        type="button"
                                        key={opt.type}
                                        onClick={() => {
                                          handleReaction(msg, opt.emoji);
                                          setOpenMenuMsgId(null);
                                        }}
                                        className={cn(
                                          'h-8 w-8 rounded-full flex items-center justify-center text-lg transition-transform hover:scale-125',
                                          myReaction === opt.emoji && 'bg-primary/15 ring-1 ring-primary'
                                        )}
                                      >
                                        {opt.emoji}
                                      </button>
                                    ))}
                                  </div>
                                  {!msg.isUnsent && (
                                    <>
                                      <DropdownMenuItem
                                        onClick={() => setReplyingTo(msg)}
                                        className="gap-2 rounded-xl h-9 text-xs font-medium"
                                      >
                                        <Reply className="h-3.5 w-3.5" /> Reply
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={() => handleForwardMessage(msg)}
                                        className="gap-2 rounded-xl h-9 text-xs font-medium"
                                      >
                                        <Forward className="h-3.5 w-3.5" /> Forward
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={() => handleTogglePinMessage(msg)}
                                        className="gap-2 rounded-xl h-9 text-xs font-medium"
                                      >
                                        <Pin className="h-3.5 w-3.5" /> {msg.isPinned ? 'Unpin' : 'Pin'}
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                  <DropdownMenuItem
                                    onClick={() => handleDeleteForMe(msg.id)}
                                    className="gap-2 rounded-xl h-9 text-xs font-medium"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" /> Delete for me
                                  </DropdownMenuItem>
                                  {isMe && !msg.isUnsent && (
                                    <>
                                      {msg.type === 'text' && (
                                        <DropdownMenuItem
                                          onClick={() => {
                                            setEditingMessage(msg);
                                            setNewMessageContent(msg.content);
                                          }}
                                          className="gap-2 rounded-xl h-9 text-xs font-medium"
                                        >
                                          <Edit3 className="h-3.5 w-3.5" /> Edit
                                        </DropdownMenuItem>
                                      )}
                                      <DropdownMenuItem
                                        onClick={() => handleUnsend(msg.id)}
                                        className="gap-2 rounded-xl h-9 text-xs font-medium text-destructive focus:text-destructive"
                                      >
                                        <X className="h-3.5 w-3.5" /> Unsend for everyone
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </div>
                        );
                      })
                    )}

                    {/* Animated Live Typing Bubble */}
                    {otherUserTyping && (
                      <div className="flex items-end gap-2 self-start mt-2">
                        {activeOther && (
                          <Avatar className="h-7 w-7 border border-border/50">
                            <AvatarImage src={activeOther.avatarUrl} />
                            <AvatarFallback className="text-[10px]">
                              {activeOther.username.substring(0, 1).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                        )}
                        <div className="bg-muted/80 border border-border/30 rounded-2xl rounded-bl-md px-4 py-3 flex items-center gap-1.5">
                          <span className="w-2 h-2 bg-muted-foreground/60 rounded-full animate-bounce [animation-delay:-0.3s]" />
                          <span className="w-2 h-2 bg-muted-foreground/60 rounded-full animate-bounce [animation-delay:-0.15s]" />
                          <span className="w-2 h-2 bg-muted-foreground/60 rounded-full animate-bounce" />
                        </div>
                      </div>
                    )}

                    <div ref={messagesEndRef} />
                  </div>
                </div>

                {/* Floating Scroll-to-Bottom Button */}
                {showScrollBottom && (
                  <button
                    type="button"
                    aria-label="Scroll to newest messages"
                    onClick={() => {
                      setShowScrollBottom(false);
                      scrollToBottom(true);
                    }}
                    className="absolute bottom-24 right-6 h-10 w-10 rounded-full bg-card border border-border/60 shadow-xl flex items-center justify-center text-foreground hover:bg-primary hover:text-primary-foreground transition-colors z-20"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                )}

                {/* Chat Composer / Scheduled Queue / Reveal Mode / Blocked Banner */}
                <footer className="p-2 sm:p-4 border-t border-border/40 bg-card/70 backdrop-blur-xl relative min-w-0 space-y-2">
                  {replyingTo && (
                    <div className="bg-muted/95 backdrop-blur-xl px-3.5 py-2 rounded-2xl flex items-center justify-between border border-border/40">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-primary">
                          Replying to @
                          {activeConversation.participantInfo?.[replyingTo.senderId]?.username || 'user'}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {replyingTo.content || 'Attachment'}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-full shrink-0"
                        onClick={() => setReplyingTo(null)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  )}

                  {editingMessage && (
                    <div className="bg-primary/10 backdrop-blur-xl px-3.5 py-2 rounded-2xl flex items-center justify-between border border-primary/20">
                      <p className="text-xs font-semibold text-primary">Editing message</p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-full shrink-0"
                        onClick={() => {
                          setEditingMessage(null);
                          setNewMessageContent('');
                        }}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  )}

                  {/* Active Scheduled Queue Strip */}
                  {activeScheduledMessages.length > 0 && (
                    <div className="rounded-2xl bg-muted/50 border border-border/40 px-3 py-2 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setShowScheduledQueue((v) => !v)}
                          className="flex items-center gap-2 text-xs font-semibold text-primary"
                        >
                          <CalendarClock className="h-3.5 w-3.5" />
                          <span>{activeScheduledMessages.length} Scheduled</span>
                          <ChevronDown
                            className={cn(
                              'h-3.5 w-3.5 transition-transform',
                              showScheduledQueue && 'rotate-180'
                            )}
                          />
                        </button>
                      </div>
                      {showScheduledQueue && (
                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {activeScheduledMessages.map((sched) => {
                            const due = parseSafeDate(sched.scheduledFor);
                            const secsLeft = due
                              ? Math.max(0, Math.ceil((due.getTime() - nowTick) / 1000))
                              : 0;
                            const countdownLabel =
                              secsLeft < 60
                                ? `in ${secsLeft}s`
                                : due
                                  ? format(due, 'MMM d, h:mm a')
                                  : '';
                            return (
                              <div
                                key={sched.id}
                                className="flex items-center justify-between gap-2 rounded-xl bg-background/80 px-2.5 py-1.5 text-xs border border-border/30"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-medium">
                                    {sched.content || (sched.type === 'image' ? 'Photo' : 'Media')}
                                  </p>
                                  <p className="text-[10px] text-muted-foreground flex items-center gap-1 tabular-nums">
                                    <Clock className="h-2.5 w-2.5" /> {countdownLabel}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 px-2 text-[11px] rounded-lg"
                                    onClick={() => clientDispatchScheduledMessage(activeConversation.id, sched)}
                                  >
                                    Send now
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 rounded-lg text-destructive"
                                    onClick={() => clientCancelScheduledMessage(activeConversation.id, sched.id)}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Armed Secret / View-Once Chip */}
                  {composerRevealMode !== 'none' && (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-1.5 text-xs text-amber-500">
                      <span className="flex items-center gap-1.5 font-semibold">
                        {composerRevealMode === 'view_once' ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5" /> View-Once Mode Armed
                          </>
                        ) : (
                          <>
                            <Gift className="h-3.5 w-3.5" /> Gift Tap-to-Reveal Armed
                          </>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => setComposerRevealMode('none')}
                        className="hover:opacity-75"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Expandable Messenger/Instagram Tools Row */}
                  {isComposerToolsOpen && !activeIsBlocked && (
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setIsPollDialogOpen(true);
                          setIsComposerToolsOpen(false);
                        }}
                        className="h-9 rounded-full gap-1.5 text-xs shrink-0 whitespace-nowrap"
                      >
                        <BarChart3 className="h-3.5 w-3.5 text-primary" /> Poll
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const defaultTime = new Date(Date.now() + 15 * 60 * 1000);
                          setScheduleDateTime(format(defaultTime, "yyyy-MM-dd'T'HH:mm"));
                          setIsScheduleDialogOpen(true);
                          setIsComposerToolsOpen(false);
                        }}
                        className="h-9 rounded-full gap-1.5 text-xs shrink-0 whitespace-nowrap"
                      >
                        <CalendarClock className="h-3.5 w-3.5 text-primary" /> Schedule
                      </Button>
                      <Button
                        type="button"
                        variant={composerRevealMode === 'tap_reveal' ? 'default' : 'outline'}
                        size="sm"
                        onClick={() =>
                          setComposerRevealMode((m) => (m === 'tap_reveal' ? 'none' : 'tap_reveal'))
                        }
                        className="h-9 rounded-full gap-1.5 text-xs shrink-0 whitespace-nowrap"
                      >
                        <Gift className="h-3.5 w-3.5" /> Gift Wrap
                      </Button>
                      <Button
                        type="button"
                        variant={composerRevealMode === 'view_once' ? 'default' : 'outline'}
                        size="sm"
                        onClick={() =>
                          setComposerRevealMode((m) => (m === 'view_once' ? 'none' : 'view_once'))
                        }
                        className="h-9 rounded-full gap-1.5 text-xs shrink-0 whitespace-nowrap"
                      >
                        <EyeOff className="h-3.5 w-3.5" /> View Once
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setIsMusicToolActive(true);
                          setIsComposerToolsOpen(false);
                        }}
                        className="h-9 rounded-full gap-1.5 text-xs shrink-0 whitespace-nowrap"
                      >
                        <Music className="h-3.5 w-3.5 text-primary" /> Track
                      </Button>
                    </div>
                  )}

                  {imagePreviewUrl && imageFile && (
                    <div className="p-2 rounded-2xl bg-muted/60 border border-border/40 flex items-center gap-3 w-fit max-w-full">
                      {imageFile.type.startsWith('video/') ? (
                        <video src={imagePreviewUrl} className="w-14 h-14 rounded-xl object-cover shrink-0" />
                      ) : (
                        <div className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0">
                          <NextImage src={imagePreviewUrl} alt="Preview" fill className="object-cover" />
                        </div>
                      )}
                      <div className="pr-1 min-w-0">
                        <p className="text-xs font-semibold truncate max-w-[140px]">{imageFile.name}</p>
                        <p className="text-[11px] text-muted-foreground">Ready to send</p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-full shrink-0"
                        onClick={() => setImageFile(null)}
                      >
                        <X className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  )}

                  {activeIsBlocked ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
                      <span>You cannot send messages in this thread while blocked.</span>
                      {currentUser?.blockedUserIds?.includes(activeOther?.id || '') && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="min-h-[38px] rounded-xl"
                          onClick={() => setBlockDialogOpen(true)}
                        >
                          Unblock
                        </Button>
                      )}
                    </div>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSendMessage();
                      }}
                      className="flex items-center gap-1 sm:gap-2 w-full min-w-0"
                    >
                      <div className="flex shrink-0 items-center">
                        <Button
                          type="button"
                          variant={isComposerToolsOpen ? 'secondary' : 'ghost'}
                          size="icon"
                          aria-label="More messaging tools"
                          className="h-10 w-10 sm:h-11 sm:w-11 rounded-full text-primary hover:bg-primary/10"
                          onClick={() => setIsComposerToolsOpen((v) => !v)}
                          disabled={isSendingMessage}
                        >
                          <Plus className={cn('h-4 w-4 sm:h-5 sm:w-5 transition-transform', isComposerToolsOpen && 'rotate-45')} />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Attach photo or video"
                          className="h-10 w-10 sm:h-11 sm:w-11 rounded-full text-primary hover:bg-primary/10"
                          onClick={() => mediaInputRef.current?.click()}
                          disabled={isSendingMessage}
                        >
                          <ImageIcon className="h-4 w-4 sm:h-5 sm:w-5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={isRecording ? 'Send voice note' : 'Record voice note'}
                          className={cn(
                            'h-10 w-10 sm:h-11 sm:w-11 rounded-full transition-all',
                            isRecording
                              ? 'bg-destructive/15 text-destructive'
                              : 'text-primary hover:bg-primary/10'
                          )}
                          onClick={() => (isRecording ? stopRecording(false) : startRecording())}
                          disabled={isSendingMessage}
                        >
                          {isRecording ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-4 w-4 sm:h-5 sm:w-5" />}
                        </Button>
                        <input
                          type="file"
                          ref={mediaInputRef}
                          className="hidden"
                          accept="image/*,video/*"
                          onChange={(e) => {
                            if (e.target.files?.[0]) setImageFile(e.target.files[0]);
                            e.target.value = '';
                          }}
                        />
                      </div>

                      <div className="flex-1 min-w-0 relative">
                        {isRecording ? (
                          <div className="h-10 sm:h-11 bg-destructive/10 border border-destructive/30 rounded-2xl flex items-center justify-between px-3 sm:px-4">
                            <div className="flex items-center gap-2 text-destructive">
                              <span className="w-2.5 h-2.5 bg-destructive rounded-full animate-pulse" />
                              <span className="text-xs font-mono font-bold tabular-nums">
                                {formatDuration(recordingDuration)}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => stopRecording(true)}
                              className="text-xs font-semibold text-destructive hover:underline"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <Input
                            placeholder={editingMessage ? 'Edit message...' : 'Message...'}
                            className="h-10 sm:h-11 bg-muted/40 border-border/40 rounded-2xl px-3 sm:px-4 text-sm w-full min-w-0"
                            value={newMessageContent}
                            onChange={(e) => {
                              setNewMessageContent(e.target.value);
                              emitTyping(Boolean(e.target.value.trim()));
                            }}
                          />
                        )}
                      </div>

                      {/* Send or Schedule button when typing/attaching, else Messenger Quick-React Emoji */}
                      {(newMessageContent.trim() || imageFile || editingMessage) ? (
                        <div className="flex items-center gap-1 shrink-0">
                          {!editingMessage && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label="Schedule message"
                              title="Schedule send"
                              disabled={isSendingMessage || isRecording}
                              onClick={() => {
                                const defaultTime = new Date(Date.now() + 15 * 60 * 1000);
                                setScheduleDateTime(format(defaultTime, "yyyy-MM-dd'T'HH:mm"));
                                setIsScheduleDialogOpen(true);
                              }}
                              className="h-10 w-10 rounded-full text-primary hover:bg-primary/10 shrink-0"
                            >
                              <CalendarClock className="h-4 w-4" />
                            </Button>
                          )}
                          <Button
                            type="submit"
                            aria-label="Send message"
                            disabled={isSendingMessage || isRecording}
                            className="rounded-full h-10 w-10 sm:h-11 sm:w-11 shrink-0 shadow-md"
                            style={{ backgroundColor: activeConversation.themeColor || undefined }}
                          >
                            {isSendingMessage ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Send className="h-4 w-4" />
                            )}
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Send quick reaction"
                          disabled={isSendingMessage || isRecording}
                          onClick={() =>
                            handleSendMessage(activeConversation.quickEmoji || '👍', undefined, 'text')
                          }
                          className="rounded-full h-10 w-10 sm:h-11 sm:w-11 shrink-0 text-xl hover:bg-primary/10 active:scale-90 transition-transform"
                        >
                          {activeConversation.quickEmoji || '👍'}
                        </Button>
                      )}
                    </form>
                  )}
                </footer>
              </>
            ) : (
              /* Shared Media / Audio / Links Vault */
              <ScrollArea className="flex-1 p-6">
                <div className="space-y-6 pb-16">
                  {viewMode === 'media' && (
                    <div className="space-y-4">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Shared Photos &amp; Videos ({mediaMessages.length})
                      </h4>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {mediaMessages.map((m) => (
                          <div
                            key={m.id}
                            className="relative aspect-square rounded-2xl overflow-hidden border border-border/40 bg-muted cursor-pointer group"
                            onClick={() => m.type === 'image' && setFullScreenMedia(m.mediaUrl!)}
                          >
                            {m.type === 'video' ? (
                              <video src={m.mediaUrl!} controls className="w-full h-full object-cover" />
                            ) : (
                              <NextImage
                                src={m.mediaUrl!}
                                alt="Shared media"
                                fill
                                className="object-cover group-hover:scale-105 transition-transform"
                              />
                            )}
                          </div>
                        ))}
                        {mediaMessages.length === 0 && (
                          <p className="col-span-full text-center py-12 text-sm text-muted-foreground">
                            No media shared in this conversation yet.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {viewMode === 'audio' && (
                    <div className="space-y-4">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Voice Notes &amp; Tracks
                      </h4>
                      <div className="grid gap-3">
                        {messages
                          .filter((m) => !m.isUnsent && (m.type === 'music' || m.type === 'audio'))
                          .map((m) => (
                            <div
                              key={m.id}
                              className="rounded-2xl border border-border/40 p-3 bg-muted/30"
                            >
                              {m.type === 'music' && (m.mediaUrl || m.songMeta) ? (
                                <SpotifyPlayer
                                  trackUrl={m.mediaUrl}
                                  songMeta={m.songMeta}
                                  fallbackTitle={m.content}
                                />
                              ) : (
                                <audio controls src={m.mediaUrl || ''} className="h-9 w-full" />
                              )}
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  {viewMode === 'links' && (
                    <div className="space-y-4">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Shared Links
                      </h4>
                      <div className="grid gap-2">
                        {messages
                          .filter((m) => !m.isUnsent && m.content?.includes('http'))
                          .map((m) => {
                            const url = m.content.match(/(https?:\/\/[^\s]+)/)?.[0];
                            if (!url) return null;
                            return (
                              <a
                                key={m.id}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-3.5 rounded-2xl bg-muted/30 border border-border/40 hover:bg-primary/5 flex items-center justify-between gap-3"
                              >
                                <span className="text-xs font-medium truncate text-foreground">
                                  {url}
                                </span>
                                <ChevronDown className="h-4 w-4 -rotate-90 text-muted-foreground shrink-0" />
                              </a>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>
              </ScrollArea>
            )}
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3 text-muted-foreground">
            <div className="h-16 w-16 rounded-3xl bg-primary/10 text-primary flex items-center justify-center">
              <MessageSquare className="h-8 w-8" />
            </div>
            <h2 className="text-xl font-headline font-semibold text-foreground">
              Select a conversation
            </h2>
            <p className="text-xs max-w-xs">
              Pick a thread on the left or start a new chat with a fellow reader or author.
            </p>
            <Button
              variant="outline"
              onClick={() => setIsAddMutualsDialogOpen(true)}
              className="mt-2 min-h-[44px] rounded-xl px-6"
            >
              <Plus className="h-4 w-4 mr-2" /> New Message
            </Button>
          </div>
        )}
      </main>

      {/* Status Viewer */}
      <StatusViewer
        isOpen={isStatusViewerOpen}
        onOpenChange={setIsStatusViewerOpen}
        selectedUser={selectedUserForStatus}
        userStatuses={selectedUserForStatus ? statusMap.get(selectedUserForStatus.id) || [] : []}
        onNext={() => setIsStatusViewerOpen(false)}
        onPrev={() => setIsStatusViewerOpen(false)}
      />

      {/* Full Screen Media Lightbox */}
      <Dialog open={!!fullScreenMedia} onOpenChange={(o) => !o && setFullScreenMedia(null)}>
        <DialogContent className="max-w-4xl p-0 overflow-hidden border-none bg-black/95">
          <DialogHeader className="sr-only">
            <DialogTitle>Media Preview</DialogTitle>
          </DialogHeader>
          <div className="relative w-full h-[80vh] flex items-center justify-center p-4">
            {fullScreenMedia && (
              <NextImage
                src={fullScreenMedia}
                alt="Preview"
                width={1600}
                height={1600}
                className="object-contain w-full h-full rounded-2xl"
              />
            )}
            <div className="absolute top-5 right-5 flex items-center gap-2">
              {fullScreenMedia && (
                <>
                  <Button
                    variant="secondary"
                    size="icon"
                    className="h-11 w-11 rounded-full"
                    onClick={() =>
                      handleForwardMessage({
                        id: 'media-forward',
                        content: '',
                        mediaUrl: fullScreenMedia,
                        type: 'image',
                      } as Message)
                    }
                    title="Forward"
                  >
                    <Forward className="h-5 w-5" />
                  </Button>
                  <Button
                    variant="secondary"
                    size="icon"
                    className="h-11 w-11 rounded-full"
                    onClick={() => handleSaveMedia(fullScreenMedia)}
                    title="Download"
                  >
                    <Download className="h-5 w-5" />
                  </Button>
                </>
              )}
              <Button
                variant="secondary"
                size="icon"
                className="h-11 w-11 rounded-full"
                onClick={() => setFullScreenMedia(null)}
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Nickname Dialog */}
      <Dialog open={nicknameDialogOpen} onOpenChange={setNicknameDialogOpen}>
        <DialogContent className="rounded-3xl max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-headline">Edit Nickname</DialogTitle>
            <DialogDescription>
              Set a custom display name for @{activeOther?.username || 'user'} in this chat.
            </DialogDescription>
          </DialogHeader>
          <Input
            placeholder={`@${activeOther?.username || 'nickname'}`}
            value={nicknameValue}
            onChange={(e) => setNicknameValue(e.target.value)}
            maxLength={40}
            className="h-11 rounded-xl"
          />
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setNicknameDialogOpen(false)} className="min-h-[44px] rounded-xl">
              Cancel
            </Button>
            <Button onClick={handleSaveNickname} className="min-h-[44px] rounded-xl px-6">
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Block / Unblock Confirmation */}
      <AlertDialog open={blockDialogOpen} onOpenChange={setBlockDialogOpen}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {currentUser?.blockedUserIds?.includes(activeOther?.id || '')
                ? `Unblock @${activeOther?.username}?`
                : `Block @${activeOther?.username}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {currentUser?.blockedUserIds?.includes(activeOther?.id || '')
                ? 'They will be able to send you messages again.'
                : 'Blocked users cannot message you or send you alerts.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-[44px] rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleToggleBlock} className="min-h-[44px] rounded-xl px-6">
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Thread Management Sheet (Sidebar Quick Actions) */}
      <Dialog open={!!mgmtMenuConv} onOpenChange={(o) => !o && setMgmtMenuConv(null)}>
        <DialogContent className="rounded-3xl max-w-xs p-0 overflow-hidden">
          <DialogHeader className="p-5 bg-muted/30 border-b border-border/40">
            <div className="flex justify-between items-center">
              <DialogTitle className="text-lg font-headline font-bold">Manage Thread</DialogTitle>
              <DialogClose asChild>
                <Button variant="ghost" size="icon" className="rounded-full h-9 w-9">
                  <X className="h-4 w-4" />
                </Button>
              </DialogClose>
            </div>
          </DialogHeader>
          {mgmtMenuConv && currentUser && (
            <div className="p-2 space-y-1">
              <Button
                variant="ghost"
                className="w-full justify-start rounded-2xl h-11 gap-3 text-xs font-semibold"
                onClick={async () => {
                  const pinned = Boolean(mgmtMenuConv.pinnedBy?.includes(currentUser.id));
                  await clientTogglePinThread(mgmtMenuConv.id, currentUser.id, !pinned);
                  toast({ title: pinned ? 'Thread unpinned' : 'Thread pinned to top' });
                  setMgmtMenuConv(null);
                }}
              >
                <Pin className="h-4 w-4 text-primary" />
                {mgmtMenuConv.pinnedBy?.includes(currentUser.id) ? 'Unpin Thread' : 'Pin Thread'}
              </Button>

              <Button
                variant="ghost"
                className="w-full justify-start rounded-2xl h-11 gap-3 text-xs font-semibold"
                onClick={() => {
                  handleMute(mgmtMenuConv);
                  setMgmtMenuConv(null);
                }}
              >
                {mgmtMenuConv.mutedBy?.includes(currentUser.id) ? (
                  <>
                    <Volume2 className="h-4 w-4 text-primary" /> Unmute Alerts
                  </>
                ) : (
                  <>
                    <VolumeX className="h-4 w-4 text-primary" /> Mute Alerts
                  </>
                )}
              </Button>

              <Button
                variant="ghost"
                className="w-full justify-start rounded-2xl h-11 gap-3 text-xs font-semibold"
                onClick={async () => {
                  const isArch = Boolean(mgmtMenuConv.archivedBy?.includes(currentUser.id));
                  await clientToggleArchiveThread(mgmtMenuConv.id, currentUser.id, !isArch);
                  toast({ title: isArch ? 'Restored to Chats' : 'Moved to Archived tab' });
                  setMgmtMenuConv(null);
                }}
              >
                <Archive className="h-4 w-4 text-primary" />
                {mgmtMenuConv.archivedBy?.includes(currentUser.id) ? 'Unarchive' : 'Archive Chat'}
              </Button>

              <Button
                variant="ghost"
                className="w-full justify-start rounded-2xl h-11 gap-3 text-xs font-semibold"
                onClick={async () => {
                  const isIgn = Boolean(mgmtMenuConv.ignoredBy?.includes(currentUser.id));
                  await clientToggleIgnoreThread(mgmtMenuConv.id, currentUser.id, !isIgn);
                  toast({ title: isIgn ? 'Restored to Chats' : 'Moved to Requests' });
                  setMgmtMenuConv(null);
                }}
              >
                <BellOff className="h-4 w-4 text-muted-foreground" />
                {mgmtMenuConv.ignoredBy?.includes(currentUser.id) ? 'Unignore Thread' : 'Ignore Thread'}
              </Button>

              <Button
                variant="ghost"
                className="w-full justify-start rounded-2xl h-11 gap-3 text-xs font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => {
                  setDeleteTargetConv(mgmtMenuConv);
                  setMgmtMenuConv(null);
                }}
              >
                <Trash2 className="h-4 w-4" /> Delete Chat
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Chat Confirmation */}
      <AlertDialog open={!!deleteTargetConv} onOpenChange={(o) => !o && setDeleteTargetConv(null)}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-headline text-xl text-destructive">
              Delete this conversation?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the conversation thread. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-[44px] rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="min-h-[44px] rounded-xl bg-destructive hover:bg-destructive/90 px-6"
              onClick={() => deleteTargetConv && handleDeleteThread(deleteTargetConv.id)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Forward Message Dialog */}
      <Dialog open={isForwardDialogOpen} onOpenChange={setIsForwardDialogOpen}>
        <DialogContent className="rounded-3xl p-0 overflow-hidden max-w-md">
          <DialogHeader className="p-5 bg-muted/30 border-b border-border/40">
            <DialogTitle className="text-xl font-headline font-bold">Forward Message</DialogTitle>
            <div className="mt-3 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search conversations..."
                value={forwardSearch}
                onChange={(e) => setForwardSearch(e.target.value)}
                className="pl-10 h-10 rounded-xl"
              />
            </div>
          </DialogHeader>
          <ScrollArea className="h-72 p-3">
            <div className="space-y-1">
              {filteredForwardConvs.map((conv) => {
                const other = getOtherParticipant(conv);
                return (
                  <div
                    key={conv.id}
                    className="flex items-center justify-between p-2.5 rounded-2xl hover:bg-muted/50"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar className="h-10 w-10 border">
                        <AvatarImage src={other?.avatarUrl} />
                      </Avatar>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm truncate">@{other?.username}</p>
                        <p className="text-xs text-muted-foreground truncate">{other?.displayName}</p>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      className="min-h-[40px] rounded-xl px-4"
                      disabled={isForwarding}
                      onClick={() => handlePerformForward(conv)}
                    >
                      {isForwarding ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send'}
                    </Button>
                  </div>
                );
              })}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* Music Share Dialog */}
      <Dialog open={isMusicToolActive} onOpenChange={setIsMusicToolActive}>
        <DialogContent className="rounded-3xl p-6 max-w-md">
          <DialogHeader>
            <DialogTitle className="text-2xl font-headline font-bold">Share Music</DialogTitle>
            <DialogDescription>Send a track to play inside the conversation.</DialogDescription>
          </DialogHeader>
          <SongSearch
            onSongSelect={(song) => {
              if (song) {
                handleSendMessage(
                  `${song.title} - ${song.artist}`,
                  song.previewUrl || `https://open.spotify.com/track/${song.id}`,
                  'music',
                  undefined,
                  {
                    id: song.id,
                    title: song.title,
                    artist: song.artist,
                    cover: song.cover,
                    previewUrl: song.previewUrl || null,
                  }
                );
              }
              setIsMusicToolActive(false);
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Schedule Message Dialog */}
      <Dialog open={isScheduleDialogOpen} onOpenChange={setIsScheduleDialogOpen}>
        <DialogContent className="rounded-3xl max-w-sm p-6">
          <DialogHeader>
            <DialogTitle className="font-headline flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-primary" /> Schedule Message
            </DialogTitle>
            <DialogDescription>
              Automatically delivers to @{activeOther?.username || 'recipient'} in real time at the chosen time.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-2xl bg-muted/40 border border-border/40 p-3 text-xs">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                Message Preview
              </p>
              <p className="font-medium break-words">
                {newMessageContent.trim() || (imageFile ? `Attachment: ${imageFile.name}` : 'No message drafted yet')}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-xl h-10 text-xs"
                onClick={() => handleConfirmSchedule(new Date(Date.now() + 15 * 60 * 1000))}
                disabled={isScheduling || (!newMessageContent.trim() && !imageFile)}
              >
                In 15 mins
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-xl h-10 text-xs"
                onClick={() => handleConfirmSchedule(new Date(Date.now() + 60 * 60 * 1000))}
                disabled={isScheduling || (!newMessageContent.trim() && !imageFile)}
              >
                In 1 hour
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-xl h-10 text-xs"
                onClick={() => {
                  const tonight = new Date();
                  tonight.setHours(21, 0, 0, 0);
                  if (tonight.getTime() <= Date.now()) tonight.setDate(tonight.getDate() + 1);
                  handleConfirmSchedule(tonight);
                }}
                disabled={isScheduling || (!newMessageContent.trim() && !imageFile)}
              >
                Tonight 9 PM
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-xl h-10 text-xs"
                onClick={() => {
                  const tmr = new Date();
                  tmr.setDate(tmr.getDate() + 1);
                  tmr.setHours(9, 0, 0, 0);
                  handleConfirmSchedule(tmr);
                }}
                disabled={isScheduling || (!newMessageContent.trim() && !imageFile)}
              >
                Tomorrow 9 AM
              </Button>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Custom Date &amp; Time</label>
              <Input
                type="datetime-local"
                value={scheduleDateTime}
                onChange={(e) => setScheduleDateTime(e.target.value)}
                min={format(new Date(Date.now() + 60_000), "yyyy-MM-dd'T'HH:mm")}
                className="h-11 rounded-xl"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 pt-2">
            <Button variant="ghost" onClick={() => setIsScheduleDialogOpen(false)} className="min-h-[44px] rounded-xl">
              Cancel
            </Button>
            <Button
              onClick={() => handleConfirmSchedule()}
              disabled={isScheduling || !scheduleDateTime || (!newMessageContent.trim() && !imageFile)}
              className="min-h-[44px] rounded-xl px-6"
            >
              {isScheduling ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Schedule Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Interactive Poll Creator Dialog */}
      <Dialog open={isPollDialogOpen} onOpenChange={setIsPollDialogOpen}>
        <DialogContent className="rounded-3xl max-w-sm p-6">
          <DialogHeader>
            <DialogTitle className="font-headline flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-primary" /> Create Chat Poll
            </DialogTitle>
            <DialogDescription>Ask a question and vote together in real time.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              placeholder="Ask a question..."
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              maxLength={140}
              className="h-11 rounded-xl font-medium"
            />
            <div className="space-y-2">
              {pollOptions.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Input
                    placeholder={`Option ${idx + 1}`}
                    value={opt}
                    onChange={(e) => {
                      const next = [...pollOptions];
                      next[idx] = e.target.value;
                      setPollOptions(next);
                    }}
                    maxLength={80}
                    className="h-10 rounded-xl"
                  />
                  {pollOptions.length > 2 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 rounded-full shrink-0"
                      onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
              {pollOptions.length < 4 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPollOptions((prev) => [...prev, ''])}
                  className="w-full h-9 rounded-xl text-xs"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Option
                </Button>
              )}
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={pollAllowMultiple}
                onChange={(e) => setPollAllowMultiple(e.target.checked)}
                className="rounded border-border"
              />
              Allow selecting multiple options
            </label>
          </div>
          <DialogFooter className="gap-2 pt-2">
            <Button variant="ghost" onClick={() => setIsPollDialogOpen(false)} className="min-h-[44px] rounded-xl">
              Cancel
            </Button>
            <Button onClick={handleSendPoll} disabled={isSendingPoll} className="min-h-[44px] rounded-xl px-6">
              {isSendingPoll ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Send Poll
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View-Once Secret Modal */}
      <Dialog
        open={!!viewOnceActiveMsg}
        onOpenChange={(open) => {
          if (!open && viewOnceActiveMsg && currentUser && activeConversation) {
            clientMarkMessageRevealed(
              activeConversation.id,
              viewOnceActiveMsg.id,
              currentUser.id,
              'view_once'
            );
            setViewOnceActiveMsg(null);
          }
        }}
      >
        <DialogContent className="rounded-3xl max-w-md bg-zinc-950/95 text-white border border-white/15 p-6">
          <DialogHeader>
            <DialogTitle className="font-headline flex items-center gap-2">
              <Eye className="h-5 w-5 text-primary" /> View Once Secret
            </DialogTitle>
            <DialogDescription className="text-zinc-400">
              This content vanishes as soon as you close this viewer.
            </DialogDescription>
          </DialogHeader>
          {viewOnceActiveMsg && (
            <div className="space-y-4">
              {viewOnceActiveMsg.mediaUrl && viewOnceActiveMsg.type === 'image' && (
                <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-black border border-white/10">
                  <NextImage
                    src={viewOnceActiveMsg.mediaUrl}
                    alt="View once media"
                    fill
                    className="object-contain"
                  />
                </div>
              )}
              {viewOnceActiveMsg.content && (
                <div className="p-4 rounded-2xl bg-white/5 border border-white/10 text-sm leading-relaxed whitespace-pre-line break-words">
                  {viewOnceActiveMsg.content}
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button
              onClick={() => {
                if (viewOnceActiveMsg && currentUser && activeConversation) {
                  clientMarkMessageRevealed(
                    activeConversation.id,
                    viewOnceActiveMsg.id,
                    currentUser.id,
                    'view_once'
                  );
                }
                setViewOnceActiveMsg(null);
              }}
              className="w-full min-h-[44px] rounded-xl"
            >
              Done &amp; Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Start New Conversation Modal */}
      <Dialog open={isAddMutualsDialogOpen} onOpenChange={setIsAddMutualsDialogOpen}>
        <DialogContent className="rounded-3xl p-6 max-w-md">
          <DialogHeader>
            <DialogTitle className="text-2xl font-headline font-bold">New Message</DialogTitle>
            <DialogDescription>Search a handle to start a real-time thread.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search @username..."
                value={searchUsername}
                onChange={(e) => setSearchUsername(e.target.value)}
                className="pl-10 h-11 rounded-2xl text-sm"
                autoFocus
              />
            </div>
            <ScrollArea className="h-64 border-t border-border/30 pt-3">
              {isSearchingUsers ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
              ) : searchedUsers.length > 0 ? (
                <div className="space-y-1">
                  {searchedUsers.map((u) => (
                    <button
                      type="button"
                      key={u.id}
                      onClick={() => handleStartNewConversation(u)}
                      className="w-full flex items-center gap-3 p-3 rounded-2xl hover:bg-primary/10 transition-colors text-left"
                    >
                      <Avatar className="h-10 w-10 border">
                        <AvatarImage src={u.avatarUrl} />
                        <AvatarFallback>{u.username.charAt(0).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <span className="font-semibold text-sm block truncate">@{u.username}</span>
                        <span className="text-xs text-muted-foreground truncate block">
                          {u.displayName}
                        </span>
                      </div>
                      <MessageSquare className="h-4 w-4 text-primary shrink-0" />
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-center text-xs text-muted-foreground py-10">
                  {searchUsername ? 'No matching users found.' : 'Type a username to find someone.'}
                </p>
              )}
            </ScrollArea>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
