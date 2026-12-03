'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { 
  ShieldCheck, 
  Sparkles, 
  Crown, 
  LayoutGrid, 
  Flame, 
  BookOpen, 
  Users, 
  Settings, 
  ArrowLeft, 
  Lock, 
  Radio, 
  MessageSquare,
  ShieldAlert,
  Loader2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import Header from '@/components/layout/Header';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';
import { Badge } from '@/components/ui/badge';

const OWNER_HANDLES = ['arnv'];

export default function HideoutLoungePage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  const isOwner = user && OWNER_HANDLES.includes(user.username);
  const isPremium = user && (user.role === 'writer' || user.role === 'moderator' || (user.xp || 0) > 500 || isOwner);

  if (loading || !isClient) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-background">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  if (!user || (!isOwner && !isPremium)) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 text-center space-y-6">
        <div className="p-6 rounded-full bg-primary/15 text-primary animate-pulse">
          <Crown className="h-14 w-14" />
        </div>
        <div className="space-y-2 max-w-md">
          <h1 className="text-3xl font-headline font-bold">Exclusive Hideout Lounge</h1>
          <p className="text-sm text-muted-foreground">
            This private sanctuary is reserved exclusively for verified Premium Tier members and the platform owner.
          </p>
        </div>
        <div className="flex gap-4">
          <Button onClick={() => router.push('/')} variant="outline" className="rounded-full px-6">
            Return Home
          </Button>
          <Button onClick={() => router.push('/settings')} className="rounded-full px-6 bg-primary">
            Manage Account
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full min-w-0 bg-background pb-32 animate-in fade-in duration-700">
      <Header />

      <main className="w-full min-w-0 max-w-6xl mx-auto px-3.5 sm:px-6 pt-6 sm:pt-8 space-y-8 sm:space-y-10">
        {/* Elite Lounge Hero */}
        <div className="relative rounded-3xl sm:rounded-[2.5rem] overflow-hidden p-5 sm:p-12 bg-gradient-to-br from-primary/25 via-accent/15 to-background border border-primary/20 shadow-2xl">
          <div className="static sm:absolute sm:top-6 sm:right-6 mb-4 sm:mb-0 w-fit flex items-center gap-2">
            <Badge className="bg-primary text-primary-foreground font-black text-xs uppercase px-4 py-1.5 rounded-full shadow-lg">
              {isOwner ? '👑 Platform Owner' : '⭐ Elite Tier'}
            </Badge>
          </div>
          <div className="max-w-xl space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-background/80 backdrop-blur-md text-xs font-bold text-primary">
              <Sparkles className="h-3.5 w-3.5" /> Private VIP Sanctuary
            </div>
            <h1 className="text-3xl sm:text-5xl font-headline font-bold tracking-tight text-foreground">
              The Hideout Lounge
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
              Welcome to the inner circle. Access high-priority broadcasts, direct creator masterclasses, and executive coordination tools.
            </p>
            {isOwner && (
              <div className="pt-2">
                <Button 
                  onClick={() => router.push('/admin')} 
                  className="rounded-full px-8 h-12 bg-foreground text-background font-bold shadow-xl hover:bg-foreground/90 transition-all"
                >
                  <ShieldCheck className="mr-2 h-5 w-5 text-primary" /> Open Owner Admin Panel
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Elite Grid */}
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <Card className="rounded-[2rem] bg-card/60 backdrop-blur-xl border-border/40 shadow-xl hover:border-primary/40 transition-all">
            <CardHeader>
              <div className="p-3 rounded-2xl bg-blue-500/10 text-blue-500 w-fit mb-2">
                <Radio className="h-6 w-6" />
              </div>
              <CardTitle className="text-xl font-headline font-bold">Executive Broadcasts</CardTitle>
              <CardDescription>Direct announcements and secret drops from the core team.</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">
                No active signals right now. Next broadcast scheduled for midnight archive sync.
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-[2rem] bg-card/60 backdrop-blur-xl border-border/40 shadow-xl hover:border-primary/40 transition-all">
            <CardHeader>
              <div className="p-3 rounded-2xl bg-purple-500/10 text-purple-500 w-fit mb-2">
                <MessageSquare className="h-6 w-6" />
              </div>
              <CardTitle className="text-xl font-headline font-bold">VIP Roundtables</CardTitle>
              <CardDescription>Private peer discussions for top creators and verified authors.</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">
                Join live chats with fellow bestselling novelists and platform contributors.
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-[2rem] bg-card/60 backdrop-blur-xl border-border/40 shadow-xl hover:border-primary/40 transition-all">
            <CardHeader>
              <div className="p-3 rounded-2xl bg-emerald-500/10 text-emerald-500 w-fit mb-2">
                <Flame className="h-6 w-6" />
              </div>
              <CardTitle className="text-xl font-headline font-bold">Early Manuscript Beta</CardTitle>
              <CardDescription>Read unreleased chapters and test upcoming feature releases.</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">
                Participate in closed feedback loops before features roll out to the public.
              </p>
            </CardContent>
          </Card>
        </div>
      </main>

      <BottomNavigationBar />
    </div>
  );
}
