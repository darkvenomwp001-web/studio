
'use server';

import { db } from '@/lib/firebase-server';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import type { NotificationType } from '@/types';
import { dispatchPushToRecipients } from '@/lib/push-server';

export async function addNotification(notificationData: Omit<NotificationType, 'id' | 'timestamp' | 'isRead'>): Promise<void> {
  const newNotifData = {
    ...notificationData,
    timestamp: serverTimestamp(),
    isRead: false,
  };
  try {
    await addDoc(collection(db, 'notifications'), newNotifData);

    const actorLabel =
      notificationData.actor?.displayName ||
      (notificationData.actor?.username ? `@${notificationData.actor.username}` : 'DVHIDEOUT');

    await dispatchPushToRecipients({
      recipientIds: [notificationData.userId],
      senderId: notificationData.actor?.id || 'system',
      allowSelf: false,
      title: actorLabel,
      body: notificationData.message || 'You have a new notification.',
      url: notificationData.link || '/notifications',
      tag: `notif-${notificationData.type || 'general'}-${Date.now()}`,
      icon: notificationData.actor?.avatarUrl,
    }).catch(() => {});
  } catch (error) {
    console.error("Error adding notification to Firestore:", error);
  }
}
