'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { auth, db } from '@/lib/firebase';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import {
  ArrowLeft,
  BellRing,
  BookOpen,
  Crown,
  Feather,
  FileCheck2,
  LayoutGrid,
  Loader2,
  Lock,
  Radio,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import Header from '@/components/layout/Header';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';
import CreatorDirectoryPanel from '@/components/admin/CreatorDirectoryPanel';
import WriterRequestsPanel from '@/components/admin/WriterRequestsPanel';
import { StoriesModerationPanel, SystemBroadcastsPanel } from '@/components/admin/AdminOperationsPanels';
import { isAppOwner } from '@/lib/ownership';
import type { User as AppUser, WriterRequest } from '@/types';

function AdminDashboardContent() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isClient, setIsClient] = useState(false);

  const [usersSnapshot, setUsersSnapshot] = useState<AppUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [requestsSnapshot, setRequestsSnapshot] = useState<WriterRequest[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [requestsError, setRequestsError] = useState<string | null>(null);
  const [rulesNotice, setRulesNotice] = useState<string | null>(null);

  useEffect(() => {
    setIsClient(true);
  }, []);

  const isOwner = isAppOwner(user);

  useEffect(() => {
    const activeDb = db;
    if (loading) return;
    if (!isOwner || !activeDb || !auth?.currentUser) {
      setUsersLoading(false);
      setRequestsLoading(false);
      return;
    }

    setUsersLoading(true);
    setRequestsLoading(true);

    const unsubUsers = onSnapshot(
      query(collection(activeDb, 'users'), limit(200)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as AppUser));
        list.sort((a, b) => (a.username || '').localeCompare(b.username || ''));
        setUsersSnapshot(list);
        setUsersError(null);
        setUsersLoading(false);
      },
      (err) => {
        const code = err?.code || 'unknown';
        console.warn('Admin users listener error:', code, err?.message);
        setUsersError(
          code === 'permission-denied'
            ? 'Permission denied reading accounts. Make sure you are signed in with the owner UID and firestore.rules are deployed.'
            : `Unable to load accounts (${code}).`
        );
        setUsersLoading(false);
      }
    );
    const unsubReqs = onSnapshot(
      query(collection(activeDb, 'writerRequests'), limit(150)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() } as WriterRequest));
        rows.sort((a, b) => {
          const tA = a.updatedAt?.toMillis?.() || a.createdAt?.toMillis?.() || 0;
          const tB = b.updatedAt?.toMillis?.() || b.createdAt?.toMillis?.() || 0;
          return tB - tA;
        });
        setRequestsSnapshot(rows);
        setRequestsError(null);
        setRulesNotice(null);
        setRequestsLoading(false);
      },
      (err) => {
        const code = err?.code || 'unknown';
        if (code === 'permission-denied') {
          const msg =
            'Permission denied on Writer Requests. Deploy the updated firestore.rules to Firebase project (darvenom-official) and confirm you are signed in as the owner account UID.';
          setRulesNotice(msg);
          setRequestsError(msg);
        } else {
          console.warn('Admin writerRequests listener error:', code, err?.message);
          setRequestsError(`Unable to load Writer Requests (${code}).`);
        }
        setRequestsLoading(false);
      }
    );

    return () => {
      unsubUsers();
      unsubReqs();
    };
  }, [loading, isOwner, user?.id]);

  const metrics = useMemo(() => {
    const totalUsers = usersSnapshot.length;
    const writersCount = usersSnapshot.filter((u) => u.role === 'writer' || isAppOwner(u)).length;
    const pendingRequests = requestsSnapshot.filter((r) => r.status === 'pending').length;
    const readersCount = usersSnapshot.filter((u) => !isAppOwner(u) && (!u.role || u.role === 'reader')).length;
    return { totalUsers, writersCount, pendingRequests, readersCount };
  }, [usersSnapshot, requestsSnapshot]);

  const initialTab = useMemo(() => {
    const t = searchParams.get('tab');
    if (t === 'requests' || t === 'broadcasts' || t === 'stories' || t === 'directory') {
      return t;
    }
    return 'directory';
  }, [searchParams]);

  const [activeTab, setActiveTab] = useState<string>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  if (loading || !isClient) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-background">
        <Loader2 className="h-9 w-9 animate-spin text-primary" />
      </div>
    );
  }

  if (!user || !isOwner) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6 text-center space-y-5">
        <div className="p-5 rounded-2xl bg-destructive/15 text-destructive">
          <Lock className="h-10 w-10" />
        </div>
        <div className="space-y-1.5 max-w-md">
          <h1 className="text-2xl font-headline font-bold">Restricted Owner Access</h1>
          <p className="text-sm text-muted-foreground">
            This administration control room is reserved exclusively for the platform owner (@arnv).
          </p>
        </div>
        <Button onClick={() => router.push('/')} className="rounded-xl px-6 min-h-[44px]">
          Return to Platform
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full min-w-0 bg-background pb-28 animate-in fade-in duration-500">
      <Header />

      <main className="w-full min-w-0 max-w-6xl mx-auto px-3.5 sm:px-5 pt-4 sm:pt-6 space-y-4">
        {/* Compact Control Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/50 bg-card/70 backdrop-blur-md px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => router.push('/settings')}
              className="h-9 w-9 rounded-xl shrink-0"
              aria-label="Back to settings"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Crown className="h-4 w-4 text-primary shrink-0" />
                <h1 className="text-lg sm:text-xl font-headline font-bold tracking-tight truncate">
                  Owner Admin Access
                </h1>
              </div>
              <p className="text-xs text-muted-foreground truncate">
                Real-time creator governance, Writer approvals, broadcasts & moderation
              </p>
            </div>
          </div>

          {/* Compact Tool Shortcuts */}
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/admin/carousel">
              <Button variant="outline" size="sm" className="h-8 rounded-lg text-xs gap-1.5">
                <LayoutGrid className="h-3.5 w-3.5 text-primary" /> Carousel
              </Button>
            </Link>
            <Link href="/admin/notifications">
              <Button variant="outline" size="sm" className="h-8 rounded-lg text-xs gap-1.5">
                <BellRing className="h-3.5 w-3.5 text-amber-500" /> Notifications
              </Button>
            </Link>
          </div>
        </div>

        {rulesNotice && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-700 dark:text-amber-300">
            {rulesNotice}
          </div>
        )}

        {/* Compact 4-Metric Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-border/50 bg-card/65 px-3.5 py-2.5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium text-muted-foreground">Total Accounts</p>
              <p className="text-xl font-headline font-bold tabular-nums">{metrics.totalUsers}</p>
            </div>
            <Users className="h-5 w-5 text-primary/70" />
          </div>

          <div className="rounded-xl border border-border/50 bg-card/65 px-3.5 py-2.5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium text-muted-foreground">Approved Writers</p>
              <p className="text-xl font-headline font-bold tabular-nums">{metrics.writersCount}</p>
            </div>
            <Feather className="h-5 w-5 text-emerald-500/80" />
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className="rounded-xl border border-border/50 bg-card/65 hover:border-primary/40 px-3.5 py-2.5 flex items-center justify-between text-left transition-colors"
          >
            <div>
              <p className="text-[11px] font-medium text-muted-foreground">Pending Requests</p>
              <p className="text-xl font-headline font-bold tabular-nums text-amber-500">
                {metrics.pendingRequests}
              </p>
            </div>
            <FileCheck2 className="h-5 w-5 text-amber-500/80" />
          </button>

          <div className="rounded-xl border border-border/50 bg-card/65 px-3.5 py-2.5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium text-muted-foreground">Reader Accounts</p>
              <p className="text-xl font-headline font-bold tabular-nums">{metrics.readersCount}</p>
            </div>
            <BookOpen className="h-5 w-5 text-muted-foreground/70" />
          </div>
        </div>

        {/* Compact Real-Time Operations Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-3">
          <TabsList className="w-full sm:w-auto inline-flex h-auto p-1 rounded-xl bg-muted/50 border border-border/40 overflow-x-auto no-scrollbar gap-1">
            <TabsTrigger value="directory" className="rounded-lg h-8 px-3 text-xs font-semibold gap-1.5 whitespace-nowrap">
              <Users className="h-3.5 w-3.5" /> Creator Directory
            </TabsTrigger>
            <TabsTrigger value="requests" className="rounded-lg h-8 px-3 text-xs font-semibold gap-1.5 whitespace-nowrap">
              <FileCheck2 className="h-3.5 w-3.5" /> Writer Requests
              {metrics.pendingRequests > 0 && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded bg-amber-500 text-black text-[10px] font-bold tabular-nums">
                  {metrics.pendingRequests}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="broadcasts" className="rounded-lg h-8 px-3 text-xs font-semibold gap-1.5 whitespace-nowrap">
              <Radio className="h-3.5 w-3.5" /> Broadcasts
            </TabsTrigger>
            <TabsTrigger value="stories" className="rounded-lg h-8 px-3 text-xs font-semibold gap-1.5 whitespace-nowrap">
              <BookOpen className="h-3.5 w-3.5" /> Stories
            </TabsTrigger>
          </TabsList>

          <TabsContent value="directory" className="mt-0 focus-visible:outline-none">
            <CreatorDirectoryPanel
              currentAdmin={user}
              externalUsers={usersSnapshot}
              externalLoading={usersLoading}
              externalError={usersError}
            />
          </TabsContent>

          <TabsContent value="requests" className="mt-0 focus-visible:outline-none">
            <WriterRequestsPanel
              currentAdmin={user}
              externalRequests={requestsSnapshot}
              externalLoading={requestsLoading}
              externalError={requestsError}
            />
          </TabsContent>

          <TabsContent value="broadcasts" className="mt-0 focus-visible:outline-none">
            <SystemBroadcastsPanel currentAdmin={user} />
          </TabsContent>

          <TabsContent value="stories" className="mt-0 focus-visible:outline-none">
            <StoriesModerationPanel />
          </TabsContent>
        </Tabs>
      </main>

      <BottomNavigationBar />
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center items-center min-h-screen bg-background">
          <Loader2 className="h-9 w-9 animate-spin text-primary" />
        </div>
      }
    >
      <AdminDashboardContent />
    </Suspense>
  );
}
