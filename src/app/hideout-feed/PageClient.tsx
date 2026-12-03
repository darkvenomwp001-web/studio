'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { 
  Sparkles, 
  Crown, 
  Radio, 
  Flame, 
  BookOpen, 
  Users, 
  ArrowLeft, 
  ShieldCheck, 
  MessageSquare, 
  Heart, 
  Send, 
  Loader2, 
  Lock,
  Zap,
  Globe
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { db } from '@/lib/firebase';
import { collection, query, orderBy, onSnapshot, addDoc, serverTimestamp } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const OWNER_HANDLES = ['arnv'];

interface HideoutFeedItem {
  id: string;
  author: { username: string; avatarUrl?: string };
  content: string;
  category: 'Alpha Release' | 'Secret Lore' | 'Executive Log';
  timestamp: any;
  likes: number;
}

export default function HideoutFeedPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  const [feedItems, setFeedItems] = useState<HideoutFeedItem[]>([]);
  const [isFeedLoading, setIsFeedLoading] = useState(true);
  const [newPostContent, setNewPostContent] = useState('');
  const [isPosting, setIsPosting] = useState(false);

  const isOwner = user && OWNER_HANDLES.includes(user.username);
  const isPremium = user && (user.role === 'writer' || user.role === 'moderator' || (user.xp || 0) > 500 || isOwner);

  useEffect(() => {
    if (!db) {
      setIsFeedLoading(false);
      return;
    }
    const q = query(collection(db, 'hideoutFeed'), orderBy('timestamp', 'desc'));
    const unsub = onSnapshot(q, (snap) => {
      const items = snap.docs.map(d => ({ id: d.id, ...d.data() } as HideoutFeedItem));
      setFeedItems(items);
      setIsFeedLoading(false);
    }, () => {
      setIsFeedLoading(false);
    });
    return () => unsub();
  }, []);

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPostContent.trim() || !user || !db) return;

    setIsPosting(true);
    try {
      await addDoc(collection(db, 'hideoutFeed'), {
        author: { username: user.username, avatarUrl: user.avatarUrl },
        content: newPostContent.trim(),
        category: 'Executive Log',
        timestamp: serverTimestamp(),
        likes: 0
      });
      setNewPostContent('');
      toast({ title: "Signal Broadcasted", description: "Your transmission is live in the Hideout Feed." });
    } catch {
      toast({ title: "Transmission Failed", variant: "destructive" });
    } finally {
      setIsPosting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  if (!user || (!isOwner && !isPremium)) {
    return (
      <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center p-6 text-center space-y-6">
        <div className="p-6 rounded-full bg-primary/20 text-primary animate-pulse border border-primary/40">
          <Crown className="h-14 w-14" />
        </div>
        <div className="space-y-2 max-w-md">
          <h1 className="text-3xl font-headline font-bold">OLED Hideout Sanctuary</h1>
          <p className="text-sm text-zinc-400">
            Access to this portal is restricted to Platform Owners and verified Premium Tier members.
          </p>
        </div>
        <Button onClick={() => router.push('/')} className="rounded-full px-8 bg-gradient-to-r from-primary to-accent text-white font-black">
          Return to Platform
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full min-w-0 overflow-x-clip bg-black text-white pb-32 animate-in fade-in duration-700 selection:bg-primary selection:text-white">
      {/* Top OLED Navigation */}
      <header className="sticky top-0 z-40 bg-black/80 backdrop-blur-2xl border-b border-white/10 px-3 sm:px-8 py-3 sm:py-4 flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 sm:gap-4 min-w-0">
          <Button variant="ghost" size="icon" onClick={() => router.push('/')} className="rounded-full shrink-0 text-zinc-400 hover:text-white hover:bg-white/10">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-8 w-8 shrink-0 rounded-full bg-gradient-to-tr from-primary to-accent flex items-center justify-center font-black text-xs text-white shadow-[0_0_15px_rgba(var(--primary),0.8)]">
              H
            </div>
            <span className="font-headline font-bold text-sm sm:text-lg tracking-tight truncate">HIDEOUT LOUNGE</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Badge className="bg-primary/20 text-primary border border-primary/30 font-black text-[10px] uppercase px-2.5 sm:px-3 py-1 rounded-full shadow-[0_0_15px_rgba(var(--primary),0.4)] whitespace-nowrap">
            {isOwner ? '👑 Owner' : '⭐ Elite'}
          </Badge>
        </div>
      </header>

      {/* Main OLED Feed Stage */}
      <main className="w-full min-w-0 max-w-3xl mx-auto px-3 sm:px-6 pt-6 sm:pt-8 space-y-6 sm:space-y-8">
        {/* Elite Banner */}
        <div className="relative rounded-3xl sm:rounded-[2.5rem] overflow-hidden p-5 sm:p-8 bg-gradient-to-br from-zinc-900 via-zinc-950 to-black border border-white/15 shadow-[0_20px_60px_rgba(0,0,0,0.8)]">
          <div className="absolute top-0 right-0 w-96 h-96 bg-primary/10 rounded-full blur-[100px] pointer-events-none" />
          <div className="relative z-10 space-y-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary tracking-wider uppercase">
              <Zap className="h-4 w-4 shrink-0" /> Real-Time Neural Sync Active
            </span>
            <h1 className="text-2xl sm:text-4xl font-headline font-bold text-white tracking-tight">
              Elite Hideout Feed
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed max-w-xl">
              Encrypted transmissions, alpha manuscript releases, and executive roundtable logs reserved for top-tier creators.
            </p>
          </div>
        </div>

        {/* Transmission Input */}
        {isOwner && (
          <form onSubmit={handleCreatePost} className="p-3.5 sm:p-5 rounded-3xl sm:rounded-[2rem] bg-zinc-900/80 border border-white/15 shadow-2xl backdrop-blur-xl space-y-3">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="h-9 w-9 shrink-0 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold text-sm">
                {(user.username || 'U').substring(0, 2).toUpperCase()}
              </div>
              <Input
                value={newPostContent}
                onChange={(e) => setNewPostContent(e.target.value)}
                placeholder="Broadcast a transmission..."
                className="flex-1 min-w-0 bg-black/50 border-white/10 text-white placeholder:text-zinc-600 rounded-xl h-11 focus-visible:ring-primary/50"
              />
              <Button type="submit" disabled={isPosting || !newPostContent.trim()} className="rounded-xl h-11 px-4 sm:px-6 shrink-0 bg-gradient-to-r from-primary to-accent font-bold shadow-lg shadow-primary/30">
                {isPosting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </Button>
            </div>
          </form>
        )}

        {/* Feed Stream */}
        <div className="space-y-4">
          {isFeedLoading ? (
            <div className="flex justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : feedItems.length === 0 ? (
            <div className="text-center py-20 rounded-[2.5rem] bg-zinc-900/40 border border-white/10">
              <Radio className="h-12 w-12 text-zinc-700 mx-auto mb-4 animate-pulse" />
              <h3 className="font-headline font-bold text-lg text-zinc-300">No active transmissions</h3>
              <p className="text-xs text-zinc-500 mt-1">Be the first elite member to broadcast a log.</p>
            </div>
          ) : (
            feedItems.map((item) => (
              <div key={item.id} className="p-6 rounded-[2rem] bg-zinc-900/70 border border-white/10 hover:border-primary/40 transition-all shadow-xl space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-gradient-to-tr from-primary to-accent p-0.5">
                      <div className="h-full w-full rounded-full bg-black flex items-center justify-center font-bold text-xs">
                        {(item.author?.username || 'U').substring(0, 2).toUpperCase()}
                      </div>
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-white">@{item.author?.username || 'creator'}</h4>
                      <p className="text-[10px] text-zinc-500">Secure Node</p>
                    </div>
                  </div>
                  <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary text-[9px] font-black uppercase">
                    {item.category || 'Executive Log'}
                  </Badge>
                </div>
                <p className="text-sm text-zinc-200 leading-relaxed pl-1">
                  {item.content}
                </p>
                <div className="pt-2 flex items-center gap-4 text-xs text-zinc-500 border-t border-white/5">
                  <button className="flex items-center gap-1.5 hover:text-primary transition-colors">
                    <Heart className="h-4 w-4" /> <span>{item.likes || 0}</span>
                  </button>
                  <button className="flex items-center gap-1.5 hover:text-primary transition-colors">
                    <MessageSquare className="h-4 w-4" /> <span>Reply</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </main>
    </div>
  );
}
