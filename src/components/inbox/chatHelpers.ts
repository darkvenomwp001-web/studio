'use client';

import { db } from '@/lib/firebase';
import {
  doc,
  collection,
  addDoc,
  deleteDoc,
  updateDoc,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
  getDoc,
  deleteField,
  runTransaction,
  Timestamp,
} from 'firebase/firestore';
import { format, isThisWeek, isToday, isYesterday } from 'date-fns';
import type { Conversation, Message, ScheduledMessage, SongMeta, User } from '@/types';

export const CHAT_THEMES = [
  { name: 'Electric Blue', color: 'hsl(var(--primary))' },
  { name: 'Crimson Rose', color: '#e11d48' },
  { name: 'Emerald', color: '#059669' },
  { name: 'Indigo Pulse', color: '#4f46e5' },
  { name: 'Amber Gold', color: '#d97706' },
  { name: 'Violet Noir', color: '#7c3aed' },
];

export const REACTION_OPTIONS = [
  { emoji: '❤️', type: 'love' },
  { emoji: '👍', type: 'like' },
  { emoji: '😂', type: 'haha' },
  { emoji: '😮', type: 'wow' },
  { emoji: '😢', type: 'sad' },
  { emoji: '😡', type: 'angry' },
];

export const QUICK_REACT_EMOJIS = ['👍', '❤️', '🔥', '😂', '😮', '✨', '💯'];

export const VANISH_DURATIONS = [
  { label: '10s', seconds: 10 },
  { label: '30s', seconds: 30 },
  { label: '5m', seconds: 300 },
];

export const parseSafeDate = (timestamp: any): Date | null => {
  if (!timestamp) return null;
  if (timestamp instanceof Date) return timestamp;
  if (typeof timestamp.toDate === 'function') return timestamp.toDate();
  if (timestamp.seconds !== undefined) return new Date(timestamp.seconds * 1000);
  const date = new Date(timestamp);
  return isNaN(date.getTime()) ? null : date;
};

export const formatPreciseTimestamp = (timestamp: any): string => {
  const date = parseSafeDate(timestamp);
  if (!date) return '';
  if (isToday(date)) return format(date, 'h:mm a');
  if (isYesterday(date)) return 'Yesterday ' + format(date, 'h:mm a');
  if (isThisWeek(date)) return format(date, 'EEEE h:mm a');
  return format(date, 'MMM d, yyyy · h:mm a');
};

export const formatDuration = (seconds: number): string => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

export function canMessageTargetUser(
  currentUser: User,
  targetUser: Partial<User>
): { allowed: boolean; reason?: string } {
  if (!currentUser || !targetUser?.id) {
    return { allowed: false, reason: 'User unavailable.' };
  }
  if (currentUser.id === targetUser.id) {
    return { allowed: false, reason: 'You cannot message yourself.' };
  }
  if (currentUser.blockedUserIds?.includes(targetUser.id)) {
    return { allowed: false, reason: 'Unblock this user first to send messages.' };
  }
  if (targetUser.blockedUserIds?.includes(currentUser.id)) {
    return { allowed: false, reason: 'This user is not accepting messages from you.' };
  }
  const pref = targetUser.messagingPreference || 'everyone';
  if (pref === 'none') {
    return { allowed: false, reason: `@${targetUser.username || 'User'} has disabled direct messages.` };
  }
  if (pref === 'following' && !targetUser.followingIds?.includes(currentUser.id)) {
    return {
      allowed: false,
      reason: `@${targetUser.username || 'User'} only accepts messages from people they follow.`,
    };
  }
  return { allowed: true };
}

// Authenticated client-side Firestore mutations (ensures request.auth.uid is verified by Security Rules)

export async function clientToggleArchiveThread(threadId: string, userId: string, archive: boolean) {
  if (!db || !threadId || !userId) return { success: false, error: 'Missing credentials' };
  try {
    await updateDoc(doc(db, 'conversations', threadId), {
      archivedBy: archive ? arrayUnion(userId) : arrayRemove(userId),
    });
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Archive update failed' };
  }
}

export async function clientToggleIgnoreThread(threadId: string, userId: string, ignore: boolean) {
  if (!db || !threadId || !userId) return { success: false, error: 'Missing credentials' };
  try {
    await updateDoc(doc(db, 'conversations', threadId), {
      ignoredBy: ignore ? arrayUnion(userId) : arrayRemove(userId),
    });
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Ignore update failed' };
  }
}

export async function clientTogglePinThread(threadId: string, userId: string, pin: boolean) {
  if (!db || !threadId || !userId) return { success: false, error: 'Missing credentials' };
  try {
    await updateDoc(doc(db, 'conversations', threadId), {
      pinnedBy: pin ? arrayUnion(userId) : arrayRemove(userId),
    });
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Pin update failed' };
  }
}

export async function clientToggleMuteThread(threadId: string, userId: string, mute: boolean) {
  if (!db || !threadId || !userId) return { success: false, error: 'Missing credentials' };
  try {
    await updateDoc(doc(db, 'conversations', threadId), {
      mutedBy: mute ? arrayUnion(userId) : arrayRemove(userId),
    });
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Mute update failed' };
  }
}

export async function clientSetThreadNickname(threadId: string, targetUserId: string, nickname: string) {
  if (!db || !threadId || !targetUserId) return { success: false, error: 'Invalid thread' };
  try {
    const trimmed = nickname.trim().slice(0, 40);
    await updateDoc(doc(db, 'conversations', threadId), {
      [`nicknames.${targetUserId}`]: trimmed ? trimmed : deleteField(),
    });
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Nickname update failed' };
  }
}

export async function clientDeleteMessageForMe(threadId: string, messageId: string, userId: string) {
  if (!db || !threadId || !messageId || !userId) return { success: false, error: 'Invalid request' };
  try {
    await updateDoc(doc(db, 'conversations', threadId, 'messages', messageId), {
      deletedFor: arrayUnion(userId),
    });
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Could not remove message' };
  }
}

export async function clientUnsendMessage(
  conversation: Conversation,
  messageId: string,
  userId: string
) {
  if (!db || !conversation?.id || !messageId || !userId) {
    return { success: false, error: 'Invalid request' };
  }
  try {
    const msgRef = doc(db, 'conversations', conversation.id, 'messages', messageId);
    const snap = await getDoc(msgRef);
    if (!snap.exists()) return { success: false, error: 'Message not found' };
    if (snap.data().senderId !== userId) return { success: false, error: 'Unauthorized' };

    await updateDoc(msgRef, {
      content: 'Message unsent',
      type: 'text',
      mediaUrl: null,
      isUnsent: true,
    });

    if (conversation.lastMessage?.id === messageId) {
      await updateDoc(doc(db, 'conversations', conversation.id), {
        'lastMessage.content': 'Message unsent',
      });
    }
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Could not unsend message' };
  }
}

export async function clientEditMessage(
  conversation: Conversation,
  messageId: string,
  userId: string,
  newContent: string
) {
  const trimmed = newContent.trim();
  if (!db || !conversation?.id || !messageId || !userId || !trimmed) {
    return { success: false, error: 'Message cannot be empty' };
  }
  try {
    const msgRef = doc(db, 'conversations', conversation.id, 'messages', messageId);
    const snap = await getDoc(msgRef);
    if (!snap.exists()) return { success: false, error: 'Message not found' };
    if (snap.data().senderId !== userId) return { success: false, error: 'Unauthorized' };

    await updateDoc(msgRef, {
      content: trimmed.slice(0, 4000),
      isEdited: true,
      updatedAt: serverTimestamp(),
    });

    if (conversation.lastMessage?.id === messageId) {
      await updateDoc(doc(db, 'conversations', conversation.id), {
        'lastMessage.content': trimmed.slice(0, 4000),
      });
    }
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Could not edit message' };
  }
}

export async function clientToggleMessageReaction(
  threadId: string,
  message: Message,
  userId: string,
  emoji: string
) {
  if (!db || !threadId || !message?.id || !userId) return;
  const msgRef = doc(db, 'conversations', threadId, 'messages', message.id);
  const existing = message.reactions?.[userId];
  await updateDoc(msgRef, {
    [`reactions.${userId}`]: existing === emoji ? deleteField() : emoji,
  });
}

// 1. Scheduled Messages
export async function clientScheduleMessage(
  threadId: string,
  payload: {
    senderId: string;
    content: string;
    type: Message['type'];
    mediaUrl?: string | null;
    songMeta?: SongMeta | null;
    scheduledFor: Date;
    replyTo?: Message['replyTo'];
    revealMode?: Message['revealMode'];
  }
) {
  if (!db || !threadId || !payload.senderId) {
    return { success: false, error: 'Missing required fields' };
  }
  try {
    const colRef = collection(db, 'conversations', threadId, 'scheduledMessages');
    const docRef = await addDoc(colRef, {
      conversationId: threadId,
      senderId: payload.senderId,
      content: payload.content.trim(),
      type: payload.type || 'text',
      mediaUrl: payload.mediaUrl || null,
      songMeta: payload.songMeta || null,
      scheduledFor: Timestamp.fromDate(payload.scheduledFor),
      createdAt: serverTimestamp(),
      status: 'pending',
      replyTo: payload.replyTo || null,
      revealMode: payload.revealMode || 'none',
    });
    return { success: true, id: docRef.id };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to schedule message' };
  }
}

export async function clientCancelScheduledMessage(threadId: string, scheduledId: string) {
  if (!db || !threadId || !scheduledId) return { success: false, error: 'Invalid request' };
  try {
    await deleteDoc(doc(db, 'conversations', threadId, 'scheduledMessages', scheduledId));
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Failed to cancel scheduled message' };
  }
}

export async function clientDispatchScheduledMessage(
  threadId: string,
  scheduled: ScheduledMessage
): Promise<{ success: boolean; dispatched?: boolean; error?: string }> {
  if (!db || !threadId || !scheduled?.id) {
    return { success: false, error: 'Invalid scheduled item' };
  }
  const firestore = db;
  try {
    const convRef = doc(firestore, 'conversations', threadId);
    const schedRef = doc(firestore, 'conversations', threadId, 'scheduledMessages', scheduled.id);
    const newMsgRef = doc(collection(convRef, 'messages'));

    const dispatched = await runTransaction(firestore, async (tx) => {
      const schedSnap = await tx.get(schedRef);
      if (!schedSnap.exists() || schedSnap.data()?.status !== 'pending') {
        return false;
      }

      const data = schedSnap.data();
      const summaryContent =
        data.revealMode === 'view_once'
          ? 'Sent a view-once secret'
          : data.revealMode === 'tap_reveal'
            ? 'Sent a secret message'
            : data.type === 'music' && data.songMeta?.title
              ? `🎵 ${data.songMeta.title} · ${data.songMeta.artist || 'Music'}`
              : data.content ||
                (data.type === 'audio'
                  ? 'Sent a voice note'
                  : data.type === 'video'
                    ? 'Sent a video'
                    : data.type === 'music'
                      ? 'Shared a track'
                      : 'Sent a photo');

      tx.delete(schedRef);
      tx.set(newMsgRef, {
        senderId: data.senderId,
        content: data.content || '',
        timestamp: serverTimestamp(),
        type: data.type || 'text',
        mediaUrl: data.mediaUrl || null,
        songMeta: data.songMeta || null,
        replyTo: data.replyTo || null,
        revealMode: data.revealMode || 'none',
        revealedBy: [],
        viewedBy: [],
        reactions: {},
        readBy: [data.senderId],
        deletedFor: [],
        isPinned: false,
      });

      tx.update(convRef, {
        lastMessage: {
          id: newMsgRef.id,
          content: String(summaryContent).slice(0, 140),
          senderId: data.senderId,
          timestamp: serverTimestamp(),
          isRead: false,
        },
        updatedAt: serverTimestamp(),
      });

      return true;
    });

    return { success: true, dispatched };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Dispatch failed' };
  }
}

// 2. Vanish Mode
export async function clientToggleVanishMode(
  threadId: string,
  userId: string,
  enabled: boolean,
  durationSeconds = 30
) {
  if (!db || !threadId || !userId) return { success: false, error: 'Invalid thread' };
  try {
    await updateDoc(doc(db, 'conversations', threadId), {
      vanishMode: {
        enabled,
        durationSeconds,
        toggledBy: userId,
        toggledAt: serverTimestamp(),
      },
    });
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Could not update vanish mode' };
  }
}

export async function clientStampDisappearingExpiry(
  threadId: string,
  messageId: string,
  durationSeconds: number
) {
  if (!db || !threadId || !messageId) return;
  try {
    const expiresAt = Timestamp.fromMillis(Date.now() + Math.max(5, durationSeconds) * 1000);
    await updateDoc(doc(db, 'conversations', threadId, 'messages', messageId), {
      expiresAt,
    });
  } catch {
    // Non-fatal if another participant stamped concurrently
  }
}

export async function clientDeleteExpiredDisappearingMessage(threadId: string, messageId: string) {
  if (!db || !threadId || !messageId) return;
  try {
    await deleteDoc(doc(db, 'conversations', threadId, 'messages', messageId));
  } catch {
    // Ignore if already removed by peer
  }
}

// 3. Interactive Polls
export async function clientVotePoll(
  threadId: string,
  messageId: string,
  optionId: string,
  userId: string
) {
  if (!db || !threadId || !messageId || !optionId || !userId) {
    return { success: false, error: 'Invalid vote' };
  }
  const firestore = db;
  try {
    const msgRef = doc(firestore, 'conversations', threadId, 'messages', messageId);
    await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(msgRef);
      if (!snap.exists()) return;
      const poll = snap.data()?.poll;
      if (!poll || !Array.isArray(poll.options)) return;

      const allowMultiple = Boolean(poll.allowMultiple);
      const updatedOptions = poll.options.map((opt: any) => {
        const voters: string[] = Array.isArray(opt.voterIds) ? opt.voterIds : [];
        const hasVoted = voters.includes(userId);
        if (opt.id === optionId) {
          return {
            ...opt,
            voterIds: hasVoted ? voters.filter((id) => id !== userId) : [...voters, userId],
          };
        }
        return {
          ...opt,
          voterIds: allowMultiple ? voters : voters.filter((id) => id !== userId),
        };
      });

      tx.update(msgRef, {
        poll: {
          ...poll,
          options: updatedOptions,
        },
      });
    });
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Vote failed' };
  }
}

// 4. Secret Tap-to-Reveal / View-Once
export async function clientMarkMessageRevealed(
  threadId: string,
  messageId: string,
  userId: string,
  mode: 'tap_reveal' | 'view_once'
) {
  if (!db || !threadId || !messageId || !userId) return { success: false };
  try {
    const msgRef = doc(db, 'conversations', threadId, 'messages', messageId);
    if (mode === 'view_once') {
      await updateDoc(msgRef, {
        revealedBy: arrayUnion(userId),
        viewedBy: arrayUnion(userId),
      });
    } else {
      await updateDoc(msgRef, {
        revealedBy: arrayUnion(userId),
      });
    }
    return { success: true };
  } catch {
    return { success: false };
  }
}

// 5. Customizable Quick Reaction Emoji
export async function clientSetQuickEmoji(threadId: string, emoji: string) {
  if (!db || !threadId || !emoji) return { success: false };
  try {
    await updateDoc(doc(db, 'conversations', threadId), {
      quickEmoji: emoji,
    });
    return { success: true };
  } catch {
    return { success: false };
  }
}
