'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { auth, db } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Query,
} from 'firebase/firestore';
import type { User as AppUser } from '@/types';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  CheckSquare,
  Download,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCog,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import VerifiedBadge from '@/components/icons/VerifiedBadge';
import { getAccountRoleLabel, isAppOwner } from '@/lib/ownership';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

type DirectoryFilter = 'all' | 'reader' | 'writer' | 'moderator' | 'verified' | 'banned';

interface SyncOrphanAccount {
  id: string;
  username: string;
  displayName: string;
  email?: string;
}

function sanitizeCsvCell(val: unknown): string {
  const str = String(val ?? '').replace(/"/g, '""');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe}"`;
}

function describeDirectoryError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'permission-denied') {
    return 'Permission denied. Sign in with the owner UID and ensure firestore.rules are deployed.';
  }
  return (err as { message?: string })?.message || code || 'Unexpected Firestore error.';
}

async function deleteFirestoreQueryMatches(q: Query): Promise<number> {
  if (!db) return 0;
  try {
    const snap = await getDocs(q);
    if (snap.empty) return 0;
    let deleted = 0;
    for (let i = 0; i < snap.docs.length; i += 350) {
      const batch = writeBatch(db);
      const chunk = snap.docs.slice(i, i + 350);
      for (const d of chunk) {
        batch.delete(d.ref);
        deleted++;
      }
      await batch.commit();
    }
    return deleted;
  } catch {
    return 0;
  }
}

async function purgeUserRecordEverywhere(uid: string, removeContent: boolean): Promise<void> {
  if (!db) throw new Error('Firestore unavailable');

  await deleteDoc(doc(db, 'users', uid));
  await deleteDoc(doc(db, 'writerRequests', uid)).catch(() => {});
  await deleteDoc(doc(db, 'statusUpdates', `profile_note_${uid}`)).catch(() => {});

  await deleteFirestoreQueryMatches(
    query(collection(db, 'statusUpdates'), where('authorId', '==', uid), limit(200))
  );

  if (removeContent) {
    await Promise.all([
      deleteFirestoreQueryMatches(
        query(collection(db, 'stories'), where('author.id', '==', uid), limit(200))
      ),
      deleteFirestoreQueryMatches(
        query(collection(db, 'feedPosts'), where('author.id', '==', uid), limit(300))
      ),
      deleteFirestoreQueryMatches(
        query(collection(db, 'comments'), where('user.id', '==', uid), limit(300))
      ),
      deleteFirestoreQueryMatches(
        query(collection(db, 'annotations'), where('userId', '==', uid), limit(300))
      ),
      deleteFirestoreQueryMatches(
        query(collection(db, 'notifications'), where('userId', '==', uid), limit(300))
      ),
      deleteFirestoreQueryMatches(
        query(collection(db, 'notifications'), where('actor.id', '==', uid), limit(300))
      ),
      deleteFirestoreQueryMatches(
        query(collection(db, 'announcements'), where('author.id', '==', uid), limit(150))
      ),
      deleteFirestoreQueryMatches(
        query(collection(db, 'globalChatMessages'), where('author.id', '==', uid), limit(300))
      ),
    ]);
  }
}

interface CreatorDirectoryPanelProps {
  currentAdmin: AppUser;
  externalUsers?: AppUser[];
  externalLoading?: boolean;
  externalError?: string | null;
}

export default function CreatorDirectoryPanel({
  currentAdmin,
  externalUsers,
  externalLoading,
  externalError,
}: CreatorDirectoryPanelProps) {
  const { loading: authLoading } = useAuth();
  const { toast } = useToast();
  const [internalUsers, setInternalUsers] = useState<AppUser[]>([]);
  const [internalLoading, setInternalLoading] = useState(true);
  const [internalError, setInternalError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<DirectoryFilter>('all');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const [inspectedUser, setInspectedUser] = useState<AppUser | null>(null);
  const [bioDraft, setBioDraft] = useState('');
  const [noticeDraft, setNoticeDraft] = useState('');
  const [savingInspector, setSavingInspector] = useState(false);

  // Cleanup & Auth Sync state
  const [cleanupMode, setCleanupMode] = useState(false);
  const [selectedUids, setSelectedUids] = useState<Record<string, boolean>>({});
  const [pendingDeleteTargets, setPendingDeleteTargets] = useState<AppUser[]>([]);
  const [removeUserContent, setRemoveUserContent] = useState(true);
  const [isPurging, setIsPurging] = useState(false);

  const [isSyncingAuth, setIsSyncingAuth] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [syncOrphans, setSyncOrphans] = useState<SyncOrphanAccount[] | null>(null);
  const [isPurgingOrphans, setIsPurgingOrphans] = useState(false);

  const usingExternal = externalUsers !== undefined;
  const users = usingExternal ? externalUsers : internalUsers;
  const loading = usingExternal ? Boolean(externalLoading) : internalLoading;
  const usersError = usingExternal ? externalError ?? null : internalError;

  useEffect(() => {
    if (usingExternal) return;
    const activeDb = db;
    if (authLoading || !activeDb || !auth?.currentUser) {
      if (!authLoading) setInternalLoading(false);
      return;
    }

    const q = query(collection(activeDb, 'users'), limit(200));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as AppUser));
        list.sort((a, b) => (a.username || '').localeCompare(b.username || ''));
        setInternalUsers(list);
        setInternalError(null);
        setInternalLoading(false);
      },
      (err) => {
        setInternalError(describeDirectoryError(err));
        setInternalLoading(false);
      }
    );
    return () => unsub();
  }, [authLoading, currentAdmin?.id, usingExternal]);

  const counts = useMemo(() => {
    return {
      all: users.length,
      reader: users.filter((u) => !isAppOwner(u) && (!u.role || u.role === 'reader')).length,
      writer: users.filter((u) => u.role === 'writer' || isAppOwner(u)).length,
      moderator: users.filter((u) => u.role === 'moderator').length,
      verified: users.filter((u) => Boolean(u.isVerified)).length,
      banned: users.filter((u) => Boolean(u.isBanned)).length,
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (filter === 'reader' && (isAppOwner(u) || (u.role && u.role !== 'reader'))) return false;
      if (filter === 'writer' && u.role !== 'writer' && !isAppOwner(u)) return false;
      if (filter === 'moderator' && u.role !== 'moderator') return false;
      if (filter === 'verified' && !u.isVerified) return false;
      if (filter === 'banned' && !u.isBanned) return false;

      if (!q) return true;
      return (
        u.username?.toLowerCase().includes(q) ||
        u.displayName?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
      );
    });
  }, [users, filter, searchQuery]);

  const selectableFilteredUsers = useMemo(
    () => filteredUsers.filter((u) => !isAppOwner(u)),
    [filteredUsers]
  );

  const selectedAccounts = useMemo(
    () => users.filter((u) => !isAppOwner(u) && selectedUids[u.id]),
    [users, selectedUids]
  );

  const toggleSelectUser = (uid: string) => {
    setSelectedUids((prev) => ({ ...prev, [uid]: !prev[uid] }));
  };

  const handleSelectAllFiltered = () => {
    const allSelected =
      selectableFilteredUsers.length > 0 &&
      selectableFilteredUsers.every((u) => Boolean(selectedUids[u.id]));
    if (allSelected) {
      setSelectedUids((prev) => {
        const next = { ...prev };
        selectableFilteredUsers.forEach((u) => {
          delete next[u.id];
        });
        return next;
      });
    } else {
      setSelectedUids((prev) => {
        const next = { ...prev };
        selectableFilteredUsers.forEach((u) => {
          next[u.id] = true;
        });
        return next;
      });
    }
  };

  const sendAdminNotice = async (targetUserId: string, message: string, link = `/profile/${targetUserId}`) => {
    const activeDb = db;
    const actorUid = auth?.currentUser?.uid || currentAdmin.id;
    if (!activeDb || !actorUid) return;
    await addDoc(collection(activeDb, 'notifications'), {
      userId: targetUserId,
      type: 'user_update',
      message: message.slice(0, 480),
      link,
      isRead: false,
      timestamp: serverTimestamp(),
      actor: {
        id: actorUid,
        username: currentAdmin.username,
        displayName: currentAdmin.displayName || currentAdmin.username,
        avatarUrl: currentAdmin.avatarUrl || '',
      },
    }).catch((err) => {
      console.warn('Admin notice failed (non-fatal):', err?.code || err?.message);
    });
  };

  const handleRoleChange = async (target: AppUser, nextRole: 'reader' | 'writer' | 'moderator') => {
    const activeDb = db;
    if (!activeDb || !auth?.currentUser || isAppOwner(target)) return;
    setBusyUid(target.id);
    try {
      await updateDoc(doc(activeDb, 'users', target.id), {
        role: nextRole,
        writerStatus: nextRole === 'reader' ? 'none' : 'approved',
        ...(nextRole !== 'reader' ? { writerApprovedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      });
      await sendAdminNotice(
        target.id,
        nextRole === 'reader'
          ? 'Your account role has been updated to Reader.'
          : `Your account has been upgraded to ${nextRole.toUpperCase()} status!`,
        nextRole === 'reader' ? `/profile/${target.id}` : '/write'
      );
      toast({ title: `@${target.username} is now ${nextRole}` });
    } catch (err) {
      toast({ title: 'Role update failed', description: describeDirectoryError(err), variant: 'destructive' });
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleVerify = async (target: AppUser) => {
    const activeDb = db;
    if (!activeDb || !auth?.currentUser) return;
    setBusyUid(target.id);
    const next = !target.isVerified;
    try {
      await updateDoc(doc(activeDb, 'users', target.id), {
        isVerified: next,
        updatedAt: serverTimestamp(),
      });
      if (next) {
        await sendAdminNotice(target.id, 'Your DVHIDEOUT creator profile is now verified.');
      }
      toast({ title: next ? `Verified @${target.username}` : `Unverified @${target.username}` });
    } catch (err) {
      toast({ title: 'Verification update failed', description: describeDirectoryError(err), variant: 'destructive' });
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleBan = async (target: AppUser) => {
    const activeDb = db;
    if (!activeDb || !auth?.currentUser || isAppOwner(target)) return;
    setBusyUid(target.id);
    const next = !target.isBanned;
    try {
      await updateDoc(doc(activeDb, 'users', target.id), {
        isBanned: next,
        updatedAt: serverTimestamp(),
      });
      toast({
        title: next ? `Suspended @${target.username}` : `Reinstated @${target.username}`,
        variant: next ? 'destructive' : 'default',
      });
    } catch (err) {
      toast({ title: 'Status update failed', description: describeDirectoryError(err), variant: 'destructive' });
    } finally {
      setBusyUid(null);
    }
  };

  const openInspector = (u: AppUser) => {
    setInspectedUser(u);
    setBioDraft(u.bio || '');
    setNoticeDraft('');
  };

  const handleSaveInspector = async () => {
    const activeDb = db;
    if (!activeDb || !auth?.currentUser || !inspectedUser) return;
    setSavingInspector(true);
    try {
      if (bioDraft.trim() !== (inspectedUser.bio || '').trim()) {
        await updateDoc(doc(activeDb, 'users', inspectedUser.id), {
          bio: bioDraft.trim().slice(0, 320),
          updatedAt: serverTimestamp(),
        });
      }
      if (noticeDraft.trim()) {
        await sendAdminNotice(inspectedUser.id, `Owner Notice: ${noticeDraft.trim()}`);
      }
      toast({ title: 'Creator record updated' });
      setInspectedUser(null);
    } catch (err) {
      toast({ title: 'Could not save changes', description: describeDirectoryError(err), variant: 'destructive' });
    } finally {
      setSavingInspector(false);
    }
  };

  const handleConfirmPurgeAccounts = async () => {
    if (pendingDeleteTargets.length === 0 || !auth?.currentUser) return;
    setIsPurging(true);
    let deletedCount = 0;
    try {
      for (const account of pendingDeleteTargets) {
        if (isAppOwner(account)) continue;
        await purgeUserRecordEverywhere(account.id, removeUserContent);
        deletedCount++;
      }
      setSelectedUids({});
      setPendingDeleteTargets([]);
      setCleanupMode(false);
      toast({
        title:
          deletedCount === 1
            ? 'Deleted account removed across app'
            : `Removed ${deletedCount} accounts across app`,
      });
    } catch (err) {
      toast({
        title: 'Cleanup failed',
        description: describeDirectoryError(err),
        variant: 'destructive',
      });
    } finally {
      setIsPurging(false);
    }
  };

  const handleSyncWithFirebaseAuth = async () => {
    if (!auth?.currentUser) return;
    setIsSyncingAuth(true);
    setSyncNotice(null);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/admin/sync-auth-users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Could not scan Firebase Auth accounts.');
      }

      if (!data.configured) {
        setSyncNotice(
          'Deleting a user in Firebase Authentication only removes their login—their old Firestore profile stays visible until removed here. Server auto-sync needs FIREBASE_SERVICE_ACCOUNT_KEY, or you can select and remove those deleted accounts below right now.'
        );
        setCleanupMode(true);
        return;
      }

      const orphans: SyncOrphanAccount[] = Array.isArray(data.orphans) ? data.orphans : [];
      if (orphans.length === 0) {
        toast({ title: 'Everything is in sync', description: 'No orphaned deleted accounts found.' });
      } else {
        setSyncOrphans(orphans);
      }
    } catch (err: any) {
      toast({
        title: 'Sync check failed',
        description: err?.message || 'Unable to inspect Firebase Auth users.',
        variant: 'destructive',
      });
    } finally {
      setIsSyncingAuth(false);
    }
  };

  const handlePurgeServerOrphans = async () => {
    if (!auth?.currentUser || !syncOrphans?.length) return;
    setIsPurgingOrphans(true);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/admin/sync-auth-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ removeContent: removeUserContent }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to purge orphaned accounts.');
      }
      setSyncOrphans(null);
      toast({
        title: `Removed ${data.removedUsers || 0} deleted account(s)`,
        description: 'Leftover profiles and content are now cleaned across the app.',
      });
    } catch (err: any) {
      toast({
        title: 'Could not clean up accounts',
        description: err?.message || 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsPurgingOrphans(false);
    }
  };

  const handleExportCsv = () => {
    const headers = ['UID', 'Username', 'DisplayName', 'Role', 'WriterStatus', 'Verified', 'Suspended', 'XP', 'Level', 'Followers'];
    const rows = filteredUsers.map((u) => [
      sanitizeCsvCell(u.id),
      sanitizeCsvCell(u.username),
      sanitizeCsvCell(u.displayName || u.username),
      sanitizeCsvCell(getAccountRoleLabel(u)),
      sanitizeCsvCell(u.writerStatus || 'none'),
      sanitizeCsvCell(Boolean(u.isVerified)),
      sanitizeCsvCell(Boolean(u.isBanned)),
      sanitizeCsvCell(u.xp || 0),
      sanitizeCsvCell(u.level || 1),
      sanitizeCsvCell(u.followersCount || 0),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dvhideout-directory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      {/* Compact Toolbar: Search + Cleanup / Auth Sync + Filters + Safe CSV Export */}
      <div className="rounded-xl border border-border/50 bg-card/70 backdrop-blur-md p-3 space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search @username, name, email, or UID..."
              className="pl-9 h-9 rounded-lg text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSyncingAuth}
              onClick={handleSyncWithFirebaseAuth}
              className="h-9 rounded-lg gap-1.5 text-xs font-semibold"
            >
              {isSyncingAuth ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Sync Auth
            </Button>
            <Button
              type="button"
              variant={cleanupMode ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => {
                setCleanupMode((prev) => {
                  if (prev) setSelectedUids({});
                  return !prev;
                });
              }}
              className="h-9 rounded-lg gap-1.5 text-xs font-semibold"
            >
              <CheckSquare className="h-3.5 w-3.5" />
              {cleanupMode ? 'Done Selecting' : 'Clean Up'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="h-9 rounded-lg gap-1.5 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" /> CSV ({filteredUsers.length})
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { key: 'all', label: `All (${counts.all})` },
              { key: 'reader', label: `Readers (${counts.reader})` },
              { key: 'writer', label: `Writers (${counts.writer})` },
              { key: 'moderator', label: `Mods (${counts.moderator})` },
              { key: 'verified', label: `Verified (${counts.verified})` },
              { key: 'banned', label: `Suspended (${counts.banned})` },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilter(item.key)}
              className={cn(
                'px-2.5 py-1 rounded-md text-xs font-medium border transition-colors tabular-nums',
                filter === item.key
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background/60 text-muted-foreground border-border/50 hover:text-foreground'
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {syncNotice && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{syncNotice}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss notice"
              onClick={() => setSyncNotice(null)}
              className="shrink-0 opacity-75 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {cleanupMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/50 px-3 py-2">
            <div className="flex items-center gap-2 text-xs">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleSelectAllFiltered}
                className="h-7 px-2.5 rounded-md text-xs font-medium"
              >
                {selectableFilteredUsers.length > 0 &&
                selectableFilteredUsers.every((u) => Boolean(selectedUids[u.id]))
                  ? 'Unselect All'
                  : `Select All (${selectableFilteredUsers.length})`}
              </Button>
              <span className="text-muted-foreground tabular-nums">
                {selectedAccounts.length} selected
              </span>
            </div>

            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={selectedAccounts.length === 0}
              onClick={() => {
                setRemoveUserContent(true);
                setPendingDeleteTargets(selectedAccounts);
              }}
              className="h-8 px-3 rounded-lg text-xs font-semibold gap-1.5"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove Selected ({selectedAccounts.length})
            </Button>
          </div>
        )}
      </div>

      {/* Compact Directory Rows */}
      <div className="rounded-xl border border-border/50 bg-card/65 backdrop-blur-md divide-y divide-border/30 overflow-hidden">
        {usersError && (
          <div className="p-3 bg-destructive/10 text-destructive text-xs flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{usersError}</span>
          </div>
        )}
        {loading ? (
          <div className="p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading creator directory...
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            {usersError ? 'Fix the permission or connection error above to view accounts.' : 'No accounts match this filter.'}
          </div>
        ) : (
          filteredUsers.map((account) => {
            const ownerAccount = isAppOwner(account);
            const roleLabel = getAccountRoleLabel(account);
            const isBusy = busyUid === account.id;
            const isSelected = Boolean(selectedUids[account.id]);

            return (
              <div
                key={account.id}
                className={cn(
                  'p-2.5 sm:px-3.5 sm:py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 transition-colors hover:bg-muted/30',
                  account.isBanned && 'bg-destructive/[0.04]',
                  isSelected && 'bg-destructive/[0.06]'
                )}
              >
                {/* Identity Summary */}
                <div className="flex items-center gap-2.5 min-w-0">
                  {cleanupMode && (
                    <div className="shrink-0 pl-0.5">
                      <Checkbox
                        checked={isSelected}
                        disabled={ownerAccount}
                        aria-label={`Select @${account.username}`}
                        onCheckedChange={() => toggleSelectUser(account.id)}
                      />
                    </div>
                  )}

                  <Avatar className="h-9 w-9 border border-border/40 shrink-0">
                    <AvatarImage src={account.avatarUrl} alt={account.username} />
                    <AvatarFallback className="text-xs font-bold bg-primary/10 text-primary">
                      {(account.displayName || account.username || '?').slice(0, 1).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Link
                        href={`/profile/${account.id}`}
                        className="text-sm font-semibold text-foreground hover:text-primary truncate max-w-[160px]"
                      >
                        {account.displayName || account.username}
                      </Link>
                      {account.isVerified && <VerifiedBadge className="h-3.5 w-3.5 shrink-0" />}
                      <span
                        className={cn(
                          'text-[11px] font-semibold px-1.5 py-0.5 rounded border',
                          ownerAccount
                            ? 'bg-primary/15 text-primary border-primary/30'
                            : account.role === 'moderator'
                              ? 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/25'
                              : account.role === 'writer'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                                : 'bg-muted text-muted-foreground border-border/60'
                        )}
                      >
                        {roleLabel}
                      </span>
                      {account.isBanned && (
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-destructive/15 text-destructive border border-destructive/30">
                          Suspended
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground truncate tabular-nums">
                      <span>@{account.username}</span>
                      <span>· Lv {account.level || 1} ({account.xp || 0} XP)</span>
                      <span>· {account.followersCount || 0} followers</span>
                    </div>
                  </div>
                </div>

                {/* Real-Time Creator Controls */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {!ownerAccount ? (
                    <Select
                      value={account.role === 'writer' || account.role === 'moderator' ? account.role : 'reader'}
                      onValueChange={(val) => handleRoleChange(account, val as 'reader' | 'writer' | 'moderator')}
                      disabled={isBusy}
                    >
                      <SelectTrigger className="h-8 w-[108px] rounded-lg text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="reader">Reader</SelectItem>
                        <SelectItem value="writer">Writer</SelectItem>
                        <SelectItem value="moderator">Moderator</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <span className="h-8 px-2.5 inline-flex items-center text-[11px] font-semibold text-primary border border-primary/25 rounded-lg bg-primary/5">
                      Protected Owner
                    </span>
                  )}

                  <Button
                    type="button"
                    variant={account.isVerified ? 'secondary' : 'outline'}
                    size="sm"
                    disabled={isBusy}
                    onClick={() => handleToggleVerify(account)}
                    title={account.isVerified ? 'Remove Verification' : 'Verify Creator'}
                    className="h-8 px-2.5 rounded-lg text-xs gap-1"
                  >
                    <CheckCircle2 className={cn('h-3.5 w-3.5', account.isVerified && 'text-primary')} />
                    <span className="hidden sm:inline">{account.isVerified ? 'Verified' : 'Verify'}</span>
                  </Button>

                  {!ownerAccount && (
                    <Button
                      type="button"
                      variant={account.isBanned ? 'default' : 'outline'}
                      size="sm"
                      disabled={isBusy}
                      onClick={() => handleToggleBan(account)}
                      title={account.isBanned ? 'Reinstate Account' : 'Suspend Account'}
                      className={cn(
                        'h-8 px-2.5 rounded-lg text-xs gap-1',
                        !account.isBanned && 'text-destructive hover:bg-destructive/10 hover:text-destructive'
                      )}
                    >
                      <Ban className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">{account.isBanned ? 'Reinstate' : 'Suspend'}</span>
                    </Button>
                  )}

                  {!ownerAccount && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => {
                        setRemoveUserContent(true);
                        setPendingDeleteTargets([account]);
                      }}
                      title="Remove Deleted Account Record"
                      aria-label={`Remove @${account.username}`}
                      className="h-8 px-2 rounded-lg text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => openInspector(account)}
                    title="Inspect / Send Owner Notice"
                    className="h-8 px-2 rounded-lg text-xs gap-1"
                  >
                    <UserCog className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Compact Creator Inspector Dialog */}
      <Dialog open={Boolean(inspectedUser)} onOpenChange={(open) => !open && setInspectedUser(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-headline font-bold flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Manage @{inspectedUser?.username}
            </DialogTitle>
            <DialogDescription className="text-xs">
              UID: {inspectedUser?.id} · Role: {getAccountRoleLabel(inspectedUser)}
            </DialogDescription>
          </DialogHeader>

          {inspectedUser && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2 text-center bg-muted/30 p-2.5 rounded-xl text-xs">
                <div>
                  <span className="block text-muted-foreground">Level</span>
                  <span className="font-bold tabular-nums">{inspectedUser.level || 1}</span>
                </div>
                <div>
                  <span className="block text-muted-foreground">XP</span>
                  <span className="font-bold tabular-nums">{inspectedUser.xp || 0}</span>
                </div>
                <div>
                  <span className="block text-muted-foreground">Writer State</span>
                  <span className="font-bold capitalize">{inspectedUser.writerStatus || 'none'}</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="mod-bio" className="text-xs font-semibold">
                  Bio Moderation
                </Label>
                <Textarea
                  id="mod-bio"
                  value={bioDraft}
                  onChange={(e) => setBioDraft(e.target.value)}
                  rows={2}
                  maxLength={320}
                  className="rounded-xl text-xs resize-none"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="owner-notice" className="text-xs font-semibold">
                  Send Direct Owner Notice (optional)
                </Label>
                <Input
                  id="owner-notice"
                  value={noticeDraft}
                  onChange={(e) => setNoticeDraft(e.target.value)}
                  placeholder="Write an official notification message..."
                  maxLength={360}
                  className="h-9 rounded-xl text-xs"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                {!isAppOwner(inspectedUser) ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const target = inspectedUser;
                      setInspectedUser(null);
                      setRemoveUserContent(true);
                      setPendingDeleteTargets([target]);
                    }}
                    className="h-8 px-2.5 rounded-lg text-xs text-destructive hover:bg-destructive/10 hover:text-destructive gap-1.5"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove Record
                  </Button>
                ) : (
                  <span />
                )}

                <Link
                  href={`/profile/${inspectedUser.id}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                  Open Profile <ExternalLink className="h-3 w-3" />
                </Link>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setInspectedUser(null)}>
              Close
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={savingInspector}
              onClick={handleSaveInspector}
              className="gap-1.5 rounded-lg"
            >
              {savingInspector ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Apply & Notify
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Manual / Batch Removal Dialog */}
      <Dialog
        open={pendingDeleteTargets.length > 0}
        onOpenChange={(open) => {
          if (!open && !isPurging) setPendingDeleteTargets([]);
        }}
      >
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-headline font-bold">
              {pendingDeleteTargets.length === 1
                ? `Remove @${pendingDeleteTargets[0].username}?`
                : `Remove ${pendingDeleteTargets.length} accounts?`}
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              This removes their leftover Firestore profile, notes, and writer requests so their names stop appearing across the app.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {pendingDeleteTargets.length > 1 && (
              <div className="max-h-36 overflow-y-auto rounded-xl border border-border/50 bg-muted/30 divide-y divide-border/40 text-xs">
                {pendingDeleteTargets.map((acc) => (
                  <div key={acc.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground truncate">
                      {acc.displayName || acc.username}
                    </span>
                    <span className="text-muted-foreground shrink-0">@{acc.username}</span>
                  </div>
                ))}
              </div>
            )}

            <label className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-muted/25 p-3 cursor-pointer">
              <Checkbox
                checked={removeUserContent}
                onCheckedChange={(checked) => setRemoveUserContent(Boolean(checked))}
                className="mt-0.5"
              />
              <span className="text-xs text-foreground leading-relaxed">
                Also delete their stories, feed posts, comments, highlights, and chat messages across the app
              </span>
            </label>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isPurging}
              onClick={() => setPendingDeleteTargets([])}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isPurging}
              onClick={handleConfirmPurgeAccounts}
              className="gap-1.5 rounded-lg"
            >
              {isPurging ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              {isPurging ? 'Removing...' : 'Remove Permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Firebase Auth Orphan Sync Dialog (when Admin SDK is configured) */}
      <Dialog
        open={Boolean(syncOrphans)}
        onOpenChange={(open) => {
          if (!open && !isPurgingOrphans) setSyncOrphans(null);
        }}
      >
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-headline font-bold">
              {syncOrphans?.length || 0} Deleted Auth Account{(syncOrphans?.length || 0) === 1 ? '' : 's'} Found
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              These profiles still exist in Firestore even though their login was already deleted in Firebase Authentication.
            </DialogDescription>
          </DialogHeader>

          {syncOrphans && (
            <div className="space-y-3">
              <div className="max-h-44 overflow-y-auto rounded-xl border border-border/50 bg-muted/30 divide-y divide-border/40 text-xs">
                {syncOrphans.map((acc) => (
                  <div key={acc.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground truncate">
                      {acc.displayName}
                    </span>
                    <span className="text-muted-foreground shrink-0">@{acc.username}</span>
                  </div>
                ))}
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-muted/25 p-3 cursor-pointer">
                <Checkbox
                  checked={removeUserContent}
                  onCheckedChange={(checked) => setRemoveUserContent(Boolean(checked))}
                  className="mt-0.5"
                />
                <span className="text-xs text-foreground leading-relaxed">
                  Also remove their stories, feed posts, comments, highlights, and chat messages
                </span>
              </label>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isPurgingOrphans}
              onClick={() => setSyncOrphans(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isPurgingOrphans}
              onClick={handlePurgeServerOrphans}
              className="gap-1.5 rounded-lg"
            >
              {isPurgingOrphans ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              {isPurgingOrphans ? 'Cleaning up...' : `Remove All (${syncOrphans?.length || 0})`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
