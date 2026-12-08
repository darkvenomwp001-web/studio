'use server';

import { db } from '@/lib/firebase-server';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import type { NotificationType } from '@/types';
import { dispatchPushToRecipients } from '@/lib/push-server';
import { getNotificationAdminConfig, resolveNotificationContent } from '@/lib/notification-templates';

export async function addNotification(notificationData: Omit<NotificationType, 'id' | 'timestamp' | 'isRead'>): Promise<void> {
  try {
    const actorLabel =
      notificationData.actor?.displayName ||
      (notificationData.actor?.username ? `@${notificationData.actor.username}` : 'DVHIDEOUT');

    const cfg = await getNotificationAdminConfig(false, db);
    const resolved = resolveNotificationContent(cfg, notificationData.type, {
      actorName: actorLabel,
      actorUsername: notificationData.actor?.username,
      rawMessage: notificationData.message || 'You have a new notification.',
    });

    if (!resolved.enabled) {
      return;
    }

    const newNotifData = {
      ...notificationData,
      message: resolved.message,
      timestamp: serverTimestamp(),
      isRead: false,
    };

    await addDoc(collection(db, 'notifications'), newNotifData);

    await dispatchPushToRecipients({
      recipientIds: [notificationData.userId],
      senderId: notificationData.actor?.id || 'system',
      allowSelf: false,
      title: resolved.title,
      body: resolved.message,
      url: notificationData.link || '/notifications',
      tag: `notif-${notificationData.type || 'general'}-${Date.now()}`,
      icon: notificationData.actor?.avatarUrl,
    }).catch(() => {});
  } catch (error) {
    console.error("Error adding notification to Firestore:", error);
  }
}
