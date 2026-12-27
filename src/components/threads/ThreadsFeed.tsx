'use client';

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useSearchParams } from 'next/navigation';
import { db } from '@/lib/firebase';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  orderBy,
  onSnapshot,
  limit,
  startAfter,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import type { ThreadPost } from '@/types';
import { Loader2, MessageSquare, Search, X } from 'lucide-react';
import CreatePostForm from './CreatePostForm';
import ThreadPostCard from './ThreadPostCard';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type FeedFilter = 'all' | 'following' | 'stories' | 'pinned';

const LIVE_FEED_WINDOW = 20;
const LOAD_MORE_PAGE_SIZE = 20;

export default function ThreadsFeed() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const targetPostId = searchParams.get('postId');

  const [livePosts, setLivePosts] = useState<ThreadPost[]>([]);
  const [olderPosts, setOlderPosts] = useState<ThreadPost[]>([]);
  const [targetedPost, setTargetedPost] = useState<ThreadPost | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const lastDocRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const olderCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);

  const [filter, setFilter] = useState<FeedFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const stored = localStorage.getItem('dv_dismissed_threads');
      if (stored) setDismissedIds(JSON.parse(stored));
    } catch {}
  }, []);

  // Keep a lean real-time listener only on the newest 25 posts for instant updates without heavy fan-out
  useEffect(() => {
    if (!db) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);

    const postsQuery = query(
      collection(db, 'feedPosts'),
      orderBy('timestamp', 'desc'),
      limit(LIVE_FEED_WINDOW)
    );

    const unsubscribe = onSnapshot(
      postsQuery,
      (snapshot) => {
        const fetchedPosts = snapshot.docs.map(
          (docSnap) => ({ id: docSnap.id, ...docSnap.data() } as ThreadPost)
        );
        setLivePosts(fetchedPosts);
        lastDocRef.current =
          snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;
        if (!olderCursorRef.current) {
          setHasMore(snapshot.docs.length >= LIVE_FEED_WINDOW);
        }
        setIsLoading(false);
      },
      () => {
        errorEmitter.emit(
          'permission-error',
          new FirestorePermissionError({
            path: 'feedPosts',
            operation: 'list',
          } satisfies SecurityRuleContext)
        );
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // If the user opened a direct link to an older post outside the live window, fetch it once
  useEffect(() => {
    if (!targetPostId || !db || isLoading) return;
    const existsInMemory =
      livePosts.some((p) => p.id === targetPostId) ||
      olderPosts.some((p) => p.id === targetPostId);
    if (existsInMemory) {
      setTargetedPost(null);
      return;
    }

    let cancelled = false;
    getDoc(doc(db, 'feedPosts', targetPostId))
      .then((snap) => {
        if (cancelled || !snap.exists()) return;
        setTargetedPost({ id: snap.id, ...snap.data() } as ThreadPost);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [targetPostId, isLoading, livePosts, olderPosts]);

  const posts = useMemo(() => {
    const map = new Map<string, ThreadPost>();
    for (const p of livePosts) map.set(p.id, p);
    for (const p of olderPosts) {
      if (!map.has(p.id)) map.set(p.id, p);
    }
    if (targetedPost && !map.has(targetedPost.id)) {
      map.set(targetedPost.id, targetedPost);
    }
    return Array.from(map.values());
  }, [livePosts, olderPosts, targetedPost]);

  const handleLoadMore = useCallback(async () => {
    const cursor = olderCursorRef.current || lastDocRef.current;
    if (!db || !cursor || isLoadingMore || !hasMore) return;

    setIsLoadingMore(true);
    try {
      const nextQuery = query(
        collection(db, 'feedPosts'),
        orderBy('timestamp', 'desc'),
        startAfter(cursor),
        limit(LOAD_MORE_PAGE_SIZE)
      );
      const snap = await getDocs(nextQuery);
      const nextPosts = snap.docs.map(
        (docSnap) => ({ id: docSnap.id, ...docSnap.data() } as ThreadPost)
      );
      if (nextPosts.length > 0) {
        setOlderPosts((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...nextPosts.filter((p) => !seen.has(p.id))];
        });
      }
      olderCursorRef.current =
        snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : cursor;
      setHasMore(snap.docs.length >= LOAD_MORE_PAGE_SIZE);
    } catch {
      setHasMore(false);
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, hasMore]);

  useEffect(() => {
    if (!targetPostId || isLoading) return;
    const el = document.getElementById(`thread-post-${targetPostId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [targetPostId, isLoading, targetedPost]);

  const handleDismissLocal = (postId: string) => {
    setDismissedIds((prev) => {
      const next = Array.from(new Set([...prev, postId]));
      try {
        localStorage.setItem('dv_dismissed_threads', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const visiblePosts = useMemo(() => {
    const blocked = user?.blockedUserIds || [];
    const following = user?.followingIds || [];
    const term = searchTerm.trim().toLowerCase();

    const filtered = posts.filter((post) => {
      if (
        post.isHidden ||
        post.isArchived ||
        post.isDeleted ||
        post.visibility === 'private' ||
        dismissedIds.includes(post.id)
      ) {
        return false;
      }
      if (
        post.visibility === 'moots' &&
        post.author.id !== user?.id &&
        !(following.includes(post.author.id))
      ) {
        return false;
      }
      if (blocked.includes(post.author.id)) return false;
      if (filter === 'following' && !following.includes(post.author.id) && post.author.id !== user?.id) {
        return false;
      }
      if (filter === 'stories' && !post.storyId && !post.originalPost?.storyId) {
        return false;
      }
      if (filter === 'pinned' && !post.isPinned) {
        return false;
      }
      if (term) {
        const body = `${post.content || ''} ${post.originalPost?.content || ''} ${post.author.username} ${post.storyTitle || ''} ${post.songMeta?.title || ''} ${post.songMeta?.artist || ''}`.toLowerCase();
        if (!body.includes(term)) return false;
      }
      return true;
    });

    if (filter === 'all') {
      return [...filtered].sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
    }
    return filtered;
  }, [posts, user?.blockedUserIds, user?.followingIds, user?.id, dismissedIds, filter, searchTerm]);

  const filterTabs: { id: FeedFilter; label: string }[] = [
    { id: 'all', label: 'All Threads' },
    { id: 'following', label: 'Circles' },
    { id: 'stories', label: 'With Books' },
    { id: 'pinned', label: 'Pinned' },
  ];

  return (
    <div className="w-full min-w-0 max-w-2xl lg:max-w-3xl xl:max-w-[820px] mx-auto space-y-5 pb-20 md:pb-8">
      {user && <CreatePostForm />}

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 min-w-0">
        <div className="flex w-full md:w-auto max-w-full items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none shrink-0">
          {filterTabs.map((tab) => (
            <button
              type="button"
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={cn(
                'min-h-[40px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all',
                filter === tab.id
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'bg-card/70 border border-border/40 text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative md:flex-1 md:max-w-xs lg:max-w-sm">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Filter threads by keyword, book, or @handle..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10 pr-9 h-10 rounded-2xl bg-card/60 border-border/40 text-sm"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-14">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : visiblePosts.length > 0 ? (
        <div className="space-y-5">
          {visiblePosts.map((post) => (
            <ThreadPostCard
              key={post.id}
              post={post}
              isHighlighted={targetPostId === post.id}
              onDismissLocal={handleDismissLocal}
            />
          ))}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleLoadMore}
                disabled={isLoadingMore}
                className="h-11 px-6 rounded-2xl font-semibold gap-2"
              >
                {isLoadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{isLoadingMore ? 'Loading...' : 'Load More Posts'}</span>
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-16 px-6 text-muted-foreground bg-card/40 rounded-3xl border border-dashed border-border/50 space-y-2">
          <MessageSquare className="h-10 w-10 mx-auto opacity-30" />
          <p className="text-base font-medium text-foreground">
            {filter === 'following'
              ? 'No threads from your Circles yet'
              : 'The feed is quiet'}
          </p>
          <p className="text-xs">
            Be the first to share a story update or start a discussion above.
          </p>
        </div>
      )}
    </div>
  );
}
