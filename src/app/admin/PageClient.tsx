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
  Sliders, 
  ImagePlus, 
  Trash2, 
  Radio, 
  CheckCircle2,
  Loader2,
  Lock,
  BellRing
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import Header from '@/components/layout/Header';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import { isAppOwner } from '@/lib/ownership';

export default function AdminDashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
  }, []);

  const isOwner = isAppOwner(user);

  if (loading || !isClient) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-background">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  if (!user || !isOwner) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 text-center space-y-6">
        <div className="p-6 rounded-full bg-destructive/15 text-destructive animate-pulse">
          <Lock className="h-14 w-14" />
        </div>
        <div className="space-y-2 max-w-md">
          <h1 className="text-3xl font-headline font-bold">Restricted Owner Access</h1>
          <p className="text-sm text-muted-foreground">
            This administration control room is reserved exclusively for the platform owner (@arnv).
          </p>
        </div>
        <Button onClick={() => router.push('/')} className="rounded-full px-8 bg-primary">
          Return to Platform
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full min-w-0 bg-background pb-32 animate-in fade-in duration-700">
      <Header />

      <main className="w-full min-w-0 max-w-6xl mx-auto px-3.5 sm:px-6 pt-6 sm:pt-8 space-y-8 sm:space-y-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => router.push('/settings')} className="gap-2 text-muted-foreground hover:text-foreground -ml-2">
            <ArrowLeft className="h-4 w-4" /> Back to Settings Hub
          </Button>
          <Badge className="bg-primary text-primary-foreground font-black text-xs uppercase px-3.5 sm:px-4 py-1.5 rounded-full shadow-lg shrink-0">
            👑 Owner Control Room
          </Badge>
        </div>

        <div className="space-y-2">
          <h1 className="text-3xl sm:text-5xl font-headline font-bold tracking-tight text-foreground">
            Owner Admin Panel
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            Centralized platform administration, homepage slide calibration, and global moderation.
          </p>
        </div>

        {/* Admin Modules Grid */}
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <Link href="/admin/carousel" className="block group">
            <Card className="rounded-[2.5rem] bg-card/70 backdrop-blur-xl border-border/40 shadow-xl group-hover:border-primary/50 group-hover:scale-[1.02] transition-all h-full">
              <CardHeader>
                <div className="p-3.5 rounded-2xl bg-primary/15 text-primary w-fit mb-2 group-hover:scale-110 transition-transform">
                  <LayoutGrid className="h-6 w-6" />
                </div>
                <CardTitle className="text-xl font-headline font-bold">Homepage Carousel</CardTitle>
                <CardDescription>Manage featured banner slides, orders, and action buttons on the home feed.</CardDescription>
              </CardHeader>
              <CardContent>
                <span className="text-xs font-semibold text-primary inline-flex items-center gap-1">
                  Open Carousel Studio &rarr;
                </span>
              </CardContent>
            </Card>
          </Link>

          <Link href="/admin/notifications" className="block group">
            <Card className="rounded-[2.5rem] bg-card/70 backdrop-blur-xl border-border/40 shadow-xl group-hover:border-primary/50 group-hover:scale-[1.02] transition-all h-full">
              <CardHeader>
                <div className="p-3.5 rounded-2xl bg-amber-500/15 text-amber-500 w-fit mb-2 group-hover:scale-110 transition-transform">
                  <BellRing className="h-6 w-6" />
                </div>
                <CardTitle className="text-xl font-headline font-bold">Notification Admin</CardTitle>
                <CardDescription>Edit automatic alert titles, message wording, and delivery toggles across the platform.</CardDescription>
              </CardHeader>
              <CardContent>
                <span className="text-xs font-semibold text-primary inline-flex items-center gap-1">
                  Open Notification Editor &rarr;
                </span>
              </CardContent>
            </Card>
          </Link>

          <Card className="rounded-[2.5rem] bg-card/70 backdrop-blur-xl border-border/40 shadow-xl opacity-80">
            <CardHeader>
              <div className="p-3.5 rounded-2xl bg-purple-500/15 text-purple-500 w-fit mb-2">
                <Users className="h-6 w-6" />
              </div>
              <CardTitle className="text-xl font-headline font-bold">Creator Directory</CardTitle>
              <CardDescription>View verified authors, manage roles, and review creator verification requests.</CardDescription>
            </CardHeader>
            <CardContent>
              <span className="text-xs font-semibold text-muted-foreground">Active Hub</span>
            </CardContent>
          </Card>

          <Card className="rounded-[2.5rem] bg-card/70 backdrop-blur-xl border-border/40 shadow-xl opacity-80">
            <CardHeader>
              <div className="p-3.5 rounded-2xl bg-emerald-500/15 text-emerald-500 w-fit mb-2">
                <Radio className="h-6 w-6" />
              </div>
              <CardTitle className="text-xl font-headline font-bold">System Broadcasts</CardTitle>
              <CardDescription>Push platform-wide announcements to all reader notifications and feeds.</CardDescription>
            </CardHeader>
            <CardContent>
              <span className="text-xs font-semibold text-muted-foreground">Active Hub</span>
            </CardContent>
          </Card>
        </div>
      </main>

      <BottomNavigationBar />
    </div>
  );
}
