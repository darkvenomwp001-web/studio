'use client';

import { db } from '@/lib/firebase';
import {
  collection,
  query,
  where,
  getDocs,
  writeBatch,
  doc,
  serverTimestamp,
  limit,
} from 'firebase/firestore';
import type { UserSummary } from '@/types';
import { sendRemotePush } from '@/lib/push-client';
import { getNotificationAdminConfig, resolveNotificationContent } from '@/lib/notification-templates';

interface PublishNotificationParams {
  author: UserSummary;
  storyId: string;
  storyTitle: string;
  chapterId?: string;
  chapterTitle?: string;
  kind: 'book_published' | 'new_chapter';
}

/**
 * Broadcasts real-time Firestore notification documents to all followers
 * of an author when a book goes Public or a new chapter is published.
 */
export async function notifyFollowersOnPublish({
  author,
  storyId,
  storyTitle,
  chapterId,
  chapterTitle,
  kind,
}: PublishNotificationParams): Promise<number> {
  if (!db || !author?.id || !storyId) return 0;

  try {
    const followersQuery = query(
      collection(db, 'users'),
      where('followingIds', 'array-contains', author.id),
      limit(200)
    );
    const snapshot = await getDocs(followersQuery);
    if (snapshot.empty) return 0;

    const rawMessage =
      kind === 'book_published'
        ? `published a new book: "${storyTitle}".`
        : `published "${chapterTitle || 'a new chapter'}" in ${storyTitle}.`;

    const link = chapterId
      ? `/stories/${storyId}/read/${chapterId}`
      : `/stories/${storyId}`;

    const type = kind === 'book_published' ? 'story_update' : 'new_chapter';

    const cfg = await getNotificationAdminConfig();
    const resolved = resolveNotificationContent(cfg, type, {
      actorName: author.displayName || `@${author.username}`,
      actorUsername: author.username,
      rawMessage,
      storyTitle,
      chapterTitle,
    });
    if (!resolved.enabled) return 0;

    const actor: UserSummary = {
      id: author.id,
      username: author.username,
      displayName: author.displayName || author.username,
      avatarUrl: author.avatarUrl || '',
    };

    const recipientDocs = snapshot.docs.filter((d) => {
      if (d.id === author.id) return false;
      const blocked: string[] = d.data()?.blockedUserIds || [];
      return !blocked.includes(author.id);
    });

    if (recipientDocs.length === 0) return 0;

    const chunkSize = 400;
    for (let i = 0; i < recipientDocs.length; i += chunkSize) {
      const batch = writeBatch(db);
      const chunk = recipientDocs.slice(i, i + chunkSize);
      for (const recipient of chunk) {
        const notifRef = doc(collection(db, 'notifications'));
        batch.set(notifRef, {
          userId: recipient.id,
          actor,
          type,
          message: (resolved.message || 'New update').slice(0, 480),
          link,
          isRead: false,
          timestamp: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    await sendRemotePush({
      recipientIds: recipientDocs.map((d) => d.id),
      title: resolved.title,
      body: resolved.message,
      url: link,
      tag: `story-${storyId}-${Date.now()}`,
      icon: author.avatarUrl,
    });

    return recipientDocs.length;
  } catch (err) {
    console.warn('Follower notification dispatch failed:', err);
    return 0;
  }
}

/**
 * Extracts @username handles from text and dispatches mention notifications
 * to matched users (excluding author/sender and blocked users).
 */
export async function notifyMentionedUsers({
  text,
  actor,
  link,
  contextLabel,
  excludeUserIds = [],
}: {
  text: string;
  actor: UserSummary;
  link: string;
  contextLabel: string;
  excludeUserIds?: string[];
}): Promise<void> {
  if (!db || !text || !actor?.id) return;

  const matches = Array.from(
    new Set(
      (text.match(/@([a-zA-Z0-9_.-]{2,30})/g) || []).map((m) =>
        m.slice(1).toLowerCase()
      )
    )
  ).slice(0, 5);

  if (matches.length === 0) return;

  try {
    const usersQuery = query(
      collection(db, 'users'),
      where('username', 'in', matches),
      limit(10)
    );
    const snap = await getDocs(usersQuery);
    if (snap.empty) return;

    const cfg = await getNotificationAdminConfig();
    const resolved = resolveNotificationContent(cfg, 'mention', {
      actorName: actor.displayName || `@${actor.username}`,
      actorUsername: actor.username,
      rawMessage: `mentioned you ${contextLabel}.`,
    });
    if (!resolved.enabled) return;

    const batch = writeBatch(db);
    let count = 0;

    for (const userDoc of snap.docs) {
      if (userDoc.id === actor.id || excludeUserIds.includes(userDoc.id)) continue;
      const blocked: string[] = userDoc.data()?.blockedUserIds || [];
      if (blocked.includes(actor.id)) continue;

      const notifRef = doc(collection(db, 'notifications'));
      batch.set(notifRef, {
        userId: userDoc.id,
        actor: {
          id: actor.id,
          username: actor.username,
          displayName: actor.displayName || actor.username,
          avatarUrl: actor.avatarUrl || '',
        },
        type: 'mention',
        message: (resolved.message || 'Mentioned you').slice(0, 480),
        link,
        isRead: false,
        timestamp: serverTimestamp(),
      });
      count++;
    }

    if (count > 0) {
      await batch.commit();
      const mentionedIds = snap.docs
        .filter((d) => {
          if (d.id === actor.id || excludeUserIds.includes(d.id)) return false;
          const blocked: string[] = d.data()?.blockedUserIds || [];
          return !blocked.includes(actor.id);
        })
        .map((d) => d.id);

      if (mentionedIds.length > 0) {
        await sendRemotePush({
          recipientIds: mentionedIds,
          title: resolved.title,
          body: resolved.message,
          url: link,
          tag: `mention-${Date.now()}`,
          icon: actor.avatarUrl,
        });
      }
    }
  } catch (err) {
    console.warn('Mention notification dispatch failed:', err);
  }
}
