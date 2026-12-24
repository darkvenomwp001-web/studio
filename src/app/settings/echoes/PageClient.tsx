'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { db } from '@/lib/firebase';
import {
  collection,
  query,
  where,
  getDocs,
  orderBy,
  limit as firestoreLimit,
} from 'firebase/firestore';
import type { Story, Chapter, Comment } from '@/types';
import { getMergedChapterVotes } from '@/lib/chapter-stats';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Eye,
  Heart,
  Loader2,
  MessageSquare,
  PenTool,
  Star,
  Trophy,
  TrendingUp,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface StoryWithStats extends Story {
  totalChapterVotes: number;
  chapterCount: number;
}

interface TopChapterInfo {
  storyId: string;
  storyTitle: string;
  chapterId: string;
  chapterTitle: string;
  votes: number;
}

interface RecentCommentInfo {
  id: string;
  storyId: string;
  storyTitle: string;
  authorName: string;
  text: string;
  createdAt: number;
}

function formatCompact(num: number): string {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return String(num);
}

export default function WriterStatsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [stories, setStories] = useState<StoryWithStats[]>([]);
  const [topChapter, setTopChapter] = useState<TopChapterInfo | null>(null);
  const [recentComments, setRecentComments] = useState<RecentCommentInfo[]>([]);
  const [fetching, setFetching] = useState(true);

  useEffect(() => {
    if (!db || !user?.id) {
      setFetching(false);
      return;
    }

    let cancelled = false;
    const loadStats = async () => {
      setFetching(true);
      try {
        const firestoreDb = db;
        if (!firestoreDb) return;

        const q = query(collection(firestoreDb, 'stories'), where('author.id', '==', user.id));
        const snap = await getDocs(q);
        if (cancelled) return;

        const baseStories = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Story));
        let bestChapter: TopChapterInfo | null = null;
        const collectedComments: RecentCommentInfo[] = [];

        const enriched = await Promise.all(
          baseStories.map(async (story) => {
            let totalChapterVotes = 0;
            let chapterCount = Array.isArray(story.chapters) ? story.chapters.length : 0;
            const liveVotesByChapter: Record<string, number> = {};

            try {
              const statsSnap = await getDocs(collection(firestoreDb, 'stories', story.id, 'chapterStats'));
              statsSnap.docs.forEach((sDoc) => {
                const v = sDoc.data().votes;
                if (typeof v === 'number' && Number.isFinite(v)) {
                  liveVotesByChapter[sDoc.id] = v;
                }
              });
            } catch {
              // ignore stats read errors
            }

            try {
              const chSnap = await getDocs(collection(firestoreDb, 'stories', story.id, 'chapters'));
              const sourceChapters: Array<{ id: string; title: string; legacyVotes: number }> =
                !chSnap.empty
                  ? chSnap.docs.map((chDoc) => {
                      const ch = chDoc.data() as Chapter;
                      const legacyVotes = Array.isArray((ch as any).voterIds)
                        ? Math.max(Number((ch as any).votes || 0), (ch as any).voterIds.length)
                        : Number((ch as any).votes || 0);
                      return {
                        id: chDoc.id,
                        title: ch.title || 'Untitled Chapter',
                        legacyVotes,
                      };
                    })
                  : (Array.isArray(story.chapters) ? story.chapters : []).map((ch) => ({
                      id: ch.id,
                      title: ch.title || 'Untitled Chapter',
                      legacyVotes: Array.isArray(ch.voterIds)
                        ? Math.max(Number(ch.votes || 0), ch.voterIds.length)
                        : Number(ch.votes || 0),
                    }));

              chapterCount = sourceChapters.length;
              const seenIds = new Set<string>();
              sourceChapters.forEach((ch) => {
                seenIds.add(ch.id);
                const chVotes = getMergedChapterVotes(ch.legacyVotes, liveVotesByChapter[ch.id] ?? 0);
                totalChapterVotes += chVotes;
                if (!bestChapter || chVotes > bestChapter.votes) {
                  bestChapter = {
                    storyId: story.id,
                    storyTitle: story.title,
                    chapterId: ch.id,
                    chapterTitle: ch.title,
                    votes: chVotes,
                  };
                }
              });

              Object.entries(liveVotesByChapter).forEach(([chId, lv]) => {
                if (!seenIds.has(chId) && lv > 0) {
                  totalChapterVotes += lv;
                }
              });
            } catch {
              // ignore chapter read errors
            }

            try {
              const cmQ = query(
                collection(firestoreDb, 'stories', story.id, 'comments'),
                orderBy('timestamp', 'desc'),
                firestoreLimit(3)
              );
              const cmSnap = await getDocs(cmQ);
              cmSnap.docs.forEach((cmDoc) => {
                const cm = cmDoc.data() as Comment & { authorName?: string; timestamp?: any; text?: string; content?: string };
                const ts =
                  cm.timestamp?.toMillis?.() ??
                  (typeof cm.timestamp === 'number' ? cm.timestamp : Date.now());
                collectedComments.push({
                  id: `${story.id}_${cmDoc.id}`,
                  storyId: story.id,
                  storyTitle: story.title,
                  authorName: cm.authorName || (cm as any).user?.displayName || 'Reader',
                  text: cm.text || cm.content || '',
                  createdAt: ts,
                });
              });
            } catch {
              // ignore comment read errors
            }

            return {
              ...story,
              totalChapterVotes,
              chapterCount,
            };
          })
        );

        if (cancelled) return;
        setStories(enriched);
        setTopChapter(bestChapter);
        setRecentComments(
          collectedComments
            .filter((c) => c.text.trim().length > 0)
            .sort((a, b) => b.createdAt - a.createdAt)
            .slice(0, 6)
        );
      } catch {
        if (!cancelled) setStories([]);
      } finally {
        if (!cancelled) setFetching(false);
      }
    };

    loadStats();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  if (loading || !user) {
    return (
      <div className="flex flex-col justify-center items-center min-h-[calc(100vh-12rem)] gap-3">
        <Loader2 className="h-9 w-9 animate-spin text-primary" />
        <p className="text-xs text-muted-foreground">Loading your writer stats...</p>
      </div>
    );
  }

  const publishedStories = stories.filter((s) => s.status !== 'Draft');
  const draftStories = stories.filter((s) => s.status === 'Draft');
  const totalReads = stories.reduce((sum, s) => sum + Number(s.views || 0), 0);
  const totalVotes = stories.reduce((sum, s) => sum + s.totalChapterVotes, 0);
  const engagementRate = totalReads > 0 ? Math.min(100, Math.round((totalVotes / totalReads) * 100)) : 0;

  const rankedStories = [...publishedStories]
    .sort((a, b) => Number(b.views || 0) - Number(a.views || 0))
    .slice(0, 5);
  const maxViews = Math.max(1, ...rankedStories.map((s) => Number(s.views || 0)));

  const milestones = [
    {
      label: 'First Published Story',
      target: 1,
      current: publishedStories.length,
      icon: BookOpen,
    },
    {
      label: '500 Total Reads',
      target: 500,
      current: totalReads,
      icon: Eye,
    },
    {
      label: '1,000 Total Reads',
      target: 1000,
      current: totalReads,
      icon: TrendingUp,
    },
    {
      label: '50 Reader Votes',
      target: 50,
      current: totalVotes,
      icon: Heart,
    },
    {
      label: '5 Published Books',
      target: 5,
      current: publishedStories.length,
      icon: Trophy,
    },
  ];

  return (
    <div className="w-full min-w-0 max-w-4xl lg:max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-28 md:pb-14 space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="ghost"
          onClick={() => router.push('/settings')}
          className="-ml-2 text-muted-foreground hover:text-foreground font-bold text-xs gap-2"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Settings
        </Button>
        <Button asChild size="sm" className="rounded-full font-bold text-xs gap-1.5">
          <Link href="/write?tab=published">
            <PenTool className="h-3.5 w-3.5" />
            Open Writer Studio
          </Link>
        </Button>
      </div>

      {/* Header */}
      <header className="rounded-3xl border border-border/60 bg-gradient-to-br from-amber-500/10 via-card to-primary/10 p-6 sm:p-8 space-y-2 shadow-sm">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-500/15 px-3 py-1.5 rounded-full">
          <BarChart3 className="h-4 w-4" />
          Writer Stats
        </div>
        <h1 className="text-2xl sm:text-4xl font-headline font-bold text-foreground">
          Your Story Performance
        </h1>
        <p className="text-sm text-muted-foreground max-w-2xl">
          Track how readers are discovering your books, celebrate milestones, and keep up with recent comments.
        </p>
      </header>

      {fetching ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : (
        <>
          {/* KPI Summary Grid */}
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            <Card className="rounded-3xl border-border/60 bg-card/85">
              <CardContent className="p-4 sm:p-5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Eye className="h-4 w-4 text-blue-500" />
                  Total Reads
                </div>
                <p className="text-2xl sm:text-3xl font-headline font-bold text-foreground">
                  {formatCompact(totalReads)}
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-border/60 bg-card/85">
              <CardContent className="p-4 sm:p-5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Heart className="h-4 w-4 text-rose-500" />
                  Total Votes
                </div>
                <p className="text-2xl sm:text-3xl font-headline font-bold text-foreground">
                  {formatCompact(totalVotes)}
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-border/60 bg-card/85">
              <CardContent className="p-4 sm:p-5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <BookOpen className="h-4 w-4 text-emerald-500" />
                  Published / Drafts
                </div>
                <p className="text-2xl sm:text-3xl font-headline font-bold text-foreground">
                  {publishedStories.length}
                  <span className="text-base text-muted-foreground font-semibold"> / {draftStories.length}</span>
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-3xl border-border/60 bg-card/85">
              <CardContent className="p-4 sm:p-5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <TrendingUp className="h-4 w-4 text-primary" />
                  Engagement
                </div>
                <p className="text-2xl sm:text-3xl font-headline font-bold text-foreground">
                  {engagementRate}%
                </p>
              </CardContent>
            </Card>
          </section>

          {/* Feature 1: Top Stories Bar Ranking */}
          <Card className="rounded-3xl border-border/60 bg-card/85">
            <CardHeader>
              <CardTitle className="font-headline text-lg flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-primary" />
                Top Stories by Reads
              </CardTitle>
              <CardDescription>Your most-read published stories at a glance.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {rankedStories.length === 0 ? (
                <div className="text-center py-8 space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Publish your first story to start tracking reads and reader growth.
                  </p>
                  <Button asChild size="sm" className="rounded-full font-bold">
                    <Link href="/write/edit-details">Start a Story</Link>
                  </Button>
                </div>
              ) : (
                rankedStories.map((story, idx) => {
                  const views = Number(story.views || 0);
                  const pct = Math.max(4, Math.round((views / maxViews) * 100));
                  return (
                    <Link
                      key={story.id}
                      href={`/stories/${story.id}`}
                      className="block group space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-black text-primary w-5 shrink-0">#{idx + 1}</span>
                          <span className="font-bold text-foreground group-hover:text-primary transition-colors truncate">
                            {story.title}
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-muted-foreground shrink-0">
                          {formatCompact(views)} reads • {formatCompact(story.totalChapterVotes)} votes
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-primary to-amber-400 transition-all duration-700"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </Link>
                  );
                })
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Feature 2: Most Voted Chapter Spotlight */}
            <Card className="rounded-3xl border-border/60 bg-card/85">
              <CardHeader>
                <CardTitle className="font-headline text-lg flex items-center gap-2">
                  <Star className="h-5 w-5 text-amber-500" />
                  Most Voted Chapter
                </CardTitle>
                <CardDescription>The chapter readers loved the most.</CardDescription>
              </CardHeader>
              <CardContent>
                {topChapter && topChapter.votes > 0 ? (
                  <Link
                    href={`/stories/${topChapter.storyId}/read/${topChapter.chapterId}`}
                    className="block p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 hover:border-amber-500/40 transition-all space-y-1.5"
                  >
                    <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 truncate">
                      {topChapter.storyTitle}
                    </p>
                    <p className="font-headline font-bold text-base text-foreground truncate">
                      {topChapter.chapterTitle}
                    </p>
                    <p className="text-xs font-bold text-muted-foreground">
                      {formatCompact(topChapter.votes)} votes received
                    </p>
                  </Link>
                ) : (
                  <p className="text-sm text-muted-foreground py-4">
                    Once readers begin voting on your chapters, your top performer will appear here.
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Feature 3: Milestones Progress Tracker */}
            <Card className="rounded-3xl border-border/60 bg-card/85">
              <CardHeader>
                <CardTitle className="font-headline text-lg flex items-center gap-2">
                  <Trophy className="h-5 w-5 text-emerald-500" />
                  Writing Milestones
                </CardTitle>
                <CardDescription>Your progress toward key creator goals.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3.5">
                {milestones.map((m) => {
                  const Icon = m.icon;
                  const pct = Math.min(100, Math.round((m.current / m.target) * 100));
                  const done = m.current >= m.target;
                  return (
                    <div key={m.label} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-2 font-semibold text-foreground">
                          {done ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                          ) : (
                            <Icon className="h-4 w-4 text-muted-foreground shrink-0" />
                          )}
                          {m.label}
                        </span>
                        <span className={cn('font-bold', done ? 'text-emerald-500' : 'text-muted-foreground')}>
                          {Math.min(m.current, m.target)}/{m.target}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all duration-500',
                            done ? 'bg-emerald-500' : 'bg-primary'
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>

          {/* Feature 4: Recent Reader Comments */}
          <Card className="rounded-3xl border-border/60 bg-card/85">
            <CardHeader>
              <CardTitle className="font-headline text-lg flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-blue-500" />
                Recent Reader Comments
              </CardTitle>
              <CardDescription>The latest feedback left across your stories.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {recentComments.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4">
                  New comments on your stories will show up here so you can reply easily.
                </p>
              ) : (
                recentComments.map((c) => (
                  <Link
                    key={c.id}
                    href={`/stories/${c.storyId}`}
                    className="block p-3.5 rounded-2xl border border-border/50 hover:bg-muted/40 transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-foreground truncate">
                        {c.authorName} <span className="font-normal text-muted-foreground">on {c.storyTitle}</span>
                      </span>
                      <span className="text-[11px] text-muted-foreground shrink-0">
                        {new Date(c.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-muted-foreground line-clamp-2">{c.text}</p>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
