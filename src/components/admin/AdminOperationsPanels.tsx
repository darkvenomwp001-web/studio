'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { auth, db } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import type { Broadcast, Story, User as AppUser } from '@/types';
import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  Loader2,
  Pin,
  Radio,
  Search,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

export function SystemBroadcastsPanel({ currentAdmin }: { currentAdmin: AppUser }) {
  const { loading: authLoading } = useAuth();
  const { toast } = useToast();
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<Broadcast['category']>('announcement');
  const [status, setStatus] = useState<Broadcast['status']>('live');
  const [priority, setPriority] = useState<Broadcast['priority']>('normal');
  const [isPinned, setIsPinned] = useState(false);
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    const activeDb = db;
    if (authLoading || !activeDb || !auth?.currentUser) {
      if (!authLoading) setLoading(false);
      return;
    }

    const q = query(collection(activeDb, 'broadcasts'), orderBy('timestamp', 'desc'), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setBroadcasts(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Broadcast)));
        setLoadError(null);
        setLoading(false);
      },
      (err) => {
        setLoadError(err?.code === 'permission-denied' ? 'Permission denied reading broadcasts.' : (err?.message || 'Could not load broadcasts.'));
        setLoading(false);
      }
    );
    return () => unsub();
  }, [authLoading, currentAdmin?.id]);

  const handlePublish = async (e: FormEvent) => {
    e.preventDefault();
    const activeDb = db;
    if (!activeDb || !content.trim()) return;
    setPosting(true);
    try {
      await addDoc(collection(activeDb, 'broadcasts'), {
        author: {
          id: currentAdmin.id,
          username: currentAdmin.username,
          displayName: currentAdmin.displayName || currentAdmin.username,
          avatarUrl: currentAdmin.avatarUrl || '',
        },
        content: content.trim().slice(0, 1500),
        category,
        status,
        priority,
        isPinned,
        timestamp: serverTimestamp(),
        reactionsCount: 0,
        reactionCounts: {},
        commentsCount: 0,
      });
      setContent('');
      setIsPinned(false);
      toast({ title: 'Broadcast published across platform' });
    } catch {
      toast({ title: 'Could not publish broadcast', variant: 'destructive' });
    } finally {
      setPosting(false);
    }
  };

  const handleTogglePin = async (item: Broadcast) => {
    const activeDb = db;
    if (!activeDb) return;
    try {
      await updateDoc(doc(activeDb, 'broadcasts', item.id), { isPinned: !item.isPinned });
    } catch {
      toast({ title: 'Could not update pin', variant: 'destructive' });
    }
  };

  const handleDelete = async (id: string) => {
    const activeDb = db;
    if (!activeDb) return;
    try {
      await deleteDoc(doc(activeDb, 'broadcasts', id));
      toast({ title: 'Broadcast removed' });
    } catch {
      toast({ title: 'Delete failed', variant: 'destructive' });
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12 items-start">
      <form
        onSubmit={handlePublish}
        className="lg:col-span-5 rounded-xl border border-border/50 bg-card/70 backdrop-blur-md p-4 space-y-3"
      >
        <div className="flex items-center gap-2 pb-2 border-b border-border/30">
          <Radio className="h-4 w-4 text-emerald-500" />
          <h3 className="text-sm font-headline font-bold">Publish System Broadcast</h3>
        </div>

        <div className="space-y-1">
          <Label className="text-xs font-semibold">Message</Label>
          <Textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Share release notes, maintenance alerts, or community updates..."
            rows={4}
            maxLength={1500}
            required
            className="rounded-lg text-xs resize-none"
          />
        </div>

        <div className="grid grid-cols-3 gap-2">
          <Select value={category} onValueChange={(v) => setCategory(v as Broadcast['category'])}>
            <SelectTrigger className="h-8 rounded-lg text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="announcement">Announcement</SelectItem>
              <SelectItem value="feature">Feature</SelectItem>
              <SelectItem value="bugfix">Bugfix</SelectItem>
              <SelectItem value="maintenance">Maintenance</SelectItem>
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={(v) => setStatus(v as Broadcast['status'])}>
            <SelectTrigger className="h-8 rounded-lg text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="live">Live</SelectItem>
              <SelectItem value="new">New</SelectItem>
              <SelectItem value="progress">In Progress</SelectItem>
              <SelectItem value="fixed">Fixed</SelectItem>
            </SelectContent>
          </Select>
          <Select value={priority} onValueChange={(v) => setPriority(v as Broadcast['priority'])}>
            <SelectTrigger className="h-8 rounded-lg text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="low">Low</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center justify-between text-xs pt-1">
          <label className="flex items-center gap-2 font-medium">
            <Switch checked={isPinned} onCheckedChange={setIsPinned} />
            Pin to top
          </label>
          <Button type="submit" size="sm" disabled={posting || !content.trim()} className="h-9 rounded-lg gap-1.5 text-xs">
            {posting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Broadcast
          </Button>
        </div>
      </form>

      <div className="lg:col-span-7 rounded-xl border border-border/50 bg-card/70 backdrop-blur-md divide-y divide-border/30 overflow-hidden">
        {loadError && (
          <div className="p-3 bg-destructive/10 text-destructive text-xs flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {loadError}
          </div>
        )}
        {loading ? (
          <div className="p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading broadcasts...
          </div>
        ) : broadcasts.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">No broadcasts published yet.</div>
        ) : (
          broadcasts.map((item) => (
            <div key={item.id} className="p-3 flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                  <span className="font-semibold uppercase text-primary">{item.category}</span>
                  <span>·</span>
                  <span className="uppercase text-muted-foreground">{item.status}</span>
                  {item.priority === 'high' && <span className="text-destructive font-semibold">· High</span>}
                  {item.isPinned && <span className="text-amber-500 font-semibold">· Pinned</span>}
                </div>
                <p className="text-xs text-foreground whitespace-pre-line break-words">{item.content}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => handleTogglePin(item)}
                  className={cn('h-8 w-8 rounded-lg', item.isPinned && 'text-amber-500')}
                  title={item.isPinned ? 'Unpin' : 'Pin'}
                >
                  <Pin className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => handleDelete(item.id)}
                  className="h-8 w-8 rounded-lg text-destructive hover:bg-destructive/10"
                  title="Delete broadcast"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function StoriesModerationPanel() {
  const { loading: authLoading } = useAuth();
  const { toast } = useToast();
  const [stories, setStories] = useState<Story[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    const activeDb = db;
    if (authLoading || !activeDb || !auth?.currentUser) {
      if (!authLoading) setLoading(false);
      return;
    }

    const q = query(collection(activeDb, 'stories'), orderBy('lastUpdated', 'desc'), limit(120));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setStories(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Story)));
        setLoadError(null);
        setLoading(false);
      },
      (err) => {
        setLoadError(err?.code === 'permission-denied' ? 'Permission denied reading stories.' : (err?.message || 'Could not load stories.'));
        setLoading(false);
      }
    );
    return () => unsub();
  }, [authLoading]);

  const filtered = stories.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.title?.toLowerCase().includes(q) ||
      s.author?.username?.toLowerCase().includes(q) ||
      s.genre?.toLowerCase().includes(q)
    );
  });

  const handleVisibilityChange = async (story: Story, visibility: Story['visibility']) => {
    const activeDb = db;
    if (!activeDb) return;
    try {
      await updateDoc(doc(activeDb, 'stories', story.id), { visibility });
      toast({ title: `"${story.title}" set to ${visibility}` });
    } catch {
      toast({ title: 'Visibility update failed', variant: 'destructive' });
    }
  };

  const handleDeleteStory = async (story: Story) => {
    const activeDb = db;
    if (!activeDb) return;
    try {
      await deleteDoc(doc(activeDb, 'stories', story.id));
      toast({ title: `Deleted "${story.title}"` });
    } catch {
      toast({ title: 'Delete failed', variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-border/50 bg-card/70 backdrop-blur-md p-3 flex items-center gap-2">
        <Search className="h-4 w-4 text-muted-foreground shrink-0" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter manuscripts by title, @author, or genre..."
          className="h-9 rounded-lg text-sm"
        />
      </div>

      <div className="rounded-xl border border-border/50 bg-card/65 backdrop-blur-md divide-y divide-border/30 overflow-hidden">
        {loadError && (
          <div className="p-3 bg-destructive/10 text-destructive text-xs flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {loadError}
          </div>
        )}
        {loading ? (
          <div className="p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading manuscripts...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">No manuscripts match your filter.</div>
        ) : (
          filtered.map((story) => (
            <div key={story.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <BookOpen className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span className="text-sm font-semibold truncate">{story.title || 'Untitled Manuscript'}</span>
                  {story.protectCopying && (
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      <ShieldCheck className="h-3 w-3" /> Shield
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground truncate tabular-nums">
                  @{story.author?.username || 'unknown'} · {story.genre || 'General'} · {story.chapters?.length || 0} parts ·{' '}
                  {story.views || 0} reads
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <Select
                  value={story.visibility || 'Private'}
                  onValueChange={(val) => handleVisibilityChange(story, val as Story['visibility'])}
                >
                  <SelectTrigger className="h-8 w-[100px] rounded-lg text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Public">Public</SelectItem>
                    <SelectItem value="Unlisted">Unlisted</SelectItem>
                    <SelectItem value="Private">Private</SelectItem>
                  </SelectContent>
                </Select>
                <Link href={`/stories/${story.id}`}>
                  <Button type="button" variant="outline" size="icon" className="h-8 w-8 rounded-lg" title="Open story">
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Button>
                </Link>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => handleDeleteStory(story)}
                  className="h-8 w-8 rounded-lg text-destructive hover:bg-destructive/10"
                  title="Delete manuscript"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
