'use client';

import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useSearchParams } from 'next/navigation';
import { db } from '@/lib/firebase';
import { collection, query, orderBy, onSnapshot, limit } from 'firebase/firestore';
import type { ThreadPost } from '@/types';
import { Loader2, MessageSquare, Search, X } from 'lucide-react';
import CreatePostForm from './CreatePostForm';
import ThreadPostCard from './ThreadPostCard';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

type FeedFilter = 'all' | 'following' | 'stories' | 'pinned';

export default function ThreadsFeed() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const targetPostId = searchParams.get('postId');

  const [posts, setPosts] = useState<ThreadPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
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

  useEffect(() => {
    if (!db) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);

    const postsQuery = query(
      collection(db, 'feedPosts'),
      orderBy('timestamp', 'desc'),
      limit(120)
    );

    const unsubscribe = onSnapshot(
      postsQuery,
      (snapshot) => {
        const fetchedPosts = snapshot.docs.map(
          (docSnap) => ({ id: docSnap.id, ...docSnap.data() } as ThreadPost)
        );
        setPosts(fetchedPosts);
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

  useEffect(() => {
    if (!targetPostId || isLoading) return;
    const el = document.getElementById(`thread-post-${targetPostId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [targetPostId, isLoading]);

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
      if (post.isHidden || dismissedIds.includes(post.id)) return false;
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
