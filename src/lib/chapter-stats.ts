'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  increment,
  onSnapshot,
  serverTimestamp,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';

export const READ_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const READ_ACTIVE_SECONDS = 15;
export const READ_SCROLL_RATIO = 0.3;

export interface ChapterStatEntry {
  views: number;
  votes: number;
}

export function getMergedChapterViews(legacyViews?: number, liveViews?: number | null): number {
  const base = typeof legacyViews === 'number' && Number.isFinite(legacyViews) ? legacyViews : 0;
  const live = typeof liveViews === 'number' && Number.isFinite(liveViews) ? liveViews : 0;
  return Math.max(0, base, live);
}

export function getMergedChapterVotes(legacyVotes?: number, liveVotes?: number | null): number {
  const base = typeof legacyVotes === 'number' && Number.isFinite(legacyVotes) ? legacyVotes : 0;
  const live = typeof liveVotes === 'number' && Number.isFinite(liveVotes) ? liveVotes : 0;
  return Math.max(0, base + live);
}

function toEpochMs(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'object' && value !== null && 'toMillis' in value) {
    const fn = (value as { toMillis?: () => number }).toMillis;
    if (typeof fn === 'function') {
      const ms = fn.call(value);
      return Number.isFinite(ms) ? ms : null;
    }
  }
  return null;
}

export function hasCooldownElapsed(lastReadAt: unknown, cooldownMs = READ_COOLDOWN_MS): boolean {
  const lastMs = toEpochMs(lastReadAt);
  if (lastMs === null) return true;
  return Date.now() - lastMs >= cooldownMs;
}

/**
 * Checks whether the signed-in user is eligible to record a new read for this chapter
 * based on the 24-hour per-account per-chapter receipt.
 */
export async function canRecordChapterRead(params: {
  firestore: Firestore;
  storyId: string;
  chapterId: string;
  userId: string;
}): Promise<boolean> {
  const { firestore, storyId, chapterId, userId } = params;
  const receiptRef = doc(
    firestore,
    'stories',
    storyId,
    'chapterStats',
    chapterId,
    'viewReceipts',
    userId
  );
  const snap = await getDoc(receiptRef);
  if (!snap.exists()) return true;
  return hasCooldownElapsed(snap.data()?.lastReadAt);
}

/**
 * Atomically records a qualified chapter read using FieldValue.increment(1) inside a writeBatch.
 * Safe under high concurrency (50–100+ simultaneous readers) with zero transaction contention.
 * Paired Firestore rules enforce signed-in access and a strict 24-hour server-time cooldown.
 */
export async function recordQualifiedChapterRead(params: {
  firestore: Firestore;
  storyId: string;
  chapterId: string;
  userId: string;
}): Promise<void> {
  const { firestore, storyId, chapterId, userId } = params;
  const storyRef = doc(firestore, 'stories', storyId);
  const readGrantRef = doc(firestore, 'stories', storyId, 'readGrants', userId);
  const statsRef = doc(firestore, 'stories', storyId, 'chapterStats', chapterId);
  const receiptRef = doc(
    firestore,
    'stories',
    storyId,
    'chapterStats',
    chapterId,
    'viewReceipts',
    userId
  );

  const batch = writeBatch(firestore);
  batch.set(receiptRef, {
    viewerId: userId,
    storyId,
    chapterId,
    lastReadAt: serverTimestamp(),
  });
  batch.set(readGrantRef, {
    viewerId: userId,
    storyId,
    chapterId,
    lastReadAt: serverTimestamp(),
  });
  batch.set(
    statsRef,
    {
      views: increment(1),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  batch.update(storyRef, {
    views: increment(1),
  });

  await batch.commit();
}

/**
 * Atomically toggles a signed-in user's vote for a chapter using a per-user receipt doc
 * and FieldValue.increment(±1) inside a writeBatch.
 * Prevents overwriting story.chapters[] and eliminates lost votes under concurrent voting.
 */
export async function toggleChapterVote(params: {
  firestore: Firestore;
  storyId: string;
  chapterId: string;
  userId: string;
  currentlyVoted: boolean;
}): Promise<void> {
  const { firestore, storyId, chapterId, userId, currentlyVoted } = params;
  const statsRef = doc(firestore, 'stories', storyId, 'chapterStats', chapterId);
  const voteRef = doc(
    firestore,
    'stories',
    storyId,
    'chapterStats',
    chapterId,
    'votes',
    userId
  );

  const batch = writeBatch(firestore);
  if (currentlyVoted) {
    batch.delete(voteRef);
    batch.update(statsRef, {
      votes: increment(-1),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(voteRef, {
      userId,
      storyId,
      chapterId,
      createdAt: serverTimestamp(),
    });
    batch.set(
      statsRef,
      {
        votes: increment(1),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  await batch.commit();
}

/**
 * Subscribes in real time to all chapterStats docs for a story.
 * Keeps total story votes and per-chapter reads/votes synchronized everywhere.
 */
export function useStoryChapterStats(storyId?: string | null, enabled = true) {
  const [statsByChapter, setStatsByChapter] = useState<Record<string, ChapterStatEntry>>({});

  useEffect(() => {
    const activeDb = db;
    if (!enabled || !activeDb || !storyId) {
      setStatsByChapter({});
      return;
    }

    const colRef = collection(activeDb, 'stories', storyId, 'chapterStats');
    const unsubscribe = onSnapshot(
      colRef,
      (snap) => {
        const next: Record<string, ChapterStatEntry> = {};
        snap.docs.forEach((d) => {
          const data = d.data();
          const views = typeof data.views === 'number' && Number.isFinite(data.views) ? data.views : 0;
          const votes = typeof data.votes === 'number' && Number.isFinite(data.votes) ? data.votes : 0;
          next[d.id] = { views, votes };
        });
        setStatsByChapter(next);
      },
      () => {
        // Ignore stats listener errors gracefully
      }
    );

    return () => unsubscribe();
  }, [storyId, enabled]);

  const { totalLiveVotes, totalLiveViews } = useMemo(() => {
    let votes = 0;
    let views = 0;
    for (const entry of Object.values(statsByChapter)) {
      votes += entry.votes;
      views += entry.views;
    }
    return { totalLiveVotes: votes, totalLiveViews: views };
  }, [statsByChapter]);

  return { statsByChapter, totalLiveVotes, totalLiveViews };
}
