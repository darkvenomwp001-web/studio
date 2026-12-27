'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { auth, db } from '@/lib/firebase';
import {
  collection,
  query,
  where,
  limit,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
} from 'firebase/firestore';
import {
  Loader2,
  ArrowLeft,
  Archive,
  Grid,
  List,
  MoreHorizontal,
  RotateCcw,
  Trash2,
  Book,
  MessageCircle,
  Image as ImageIcon,
  Globe,
  Lock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { formatDistanceToNow } from 'date-fns';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import BookCoverImage from '@/components/shared/BookCoverImage';
import { optimizeCloudinaryUrl } from '@/lib/cloudinary';
import { getPhotoFilterClass } from '@/components/profile/ProfilePhotoGallery';
import type { ThreadPost, Announcement } from '@/types';

type ViewMode = 'grid' | 'list';
type VisualFilter = 'all' | 'archived' | 'deleted' | 'private';

export default function ArchivesPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const { config: cfg, aspectRatioCss, shadowClass } = useHomepageDisplay();
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [visualFilter, setVisualFilter] = useState<VisualFilter>('all');
  const [isLoading, setIsLoading] = useState(true);

  const [userFeedPosts, setUserFeedPosts] = useState<ThreadPost[]>([]);
  const [archivedUpdates, setArchivedUpdates] = useState<Announcement[]>([]);
  const [privateStories, setPrivateStories] = useState<any[]>([]);

  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState<{
    collectionName: 'feedPosts' | 'announcements' | 'stories';
    id: string;
    label: string;
  } | null>(null);
  const [isDeletingPermanent, setIsDeletingPermanent] = useState(false);

  const userId = user?.id;

  useEffect(() => {
    if (!userId || !db || !auth?.currentUser) return;
    setIsLoading(true);

    // Fetch all user feedPosts (client-filtered cleanly to avoid extra composite index requirements)
    const postsQuery = query(
      collection(db, 'feedPosts'),
      where('author.id', '==', userId),
      limit(150)
    );
    const unsubPosts = onSnapshot(
      postsQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as ThreadPost))
          .sort((a, b) => (b.timestamp?.toMillis?.() || 0) - (a.timestamp?.toMillis?.() || 0));
        setUserFeedPosts(list);
      },
      () => {}
    );

    // Fetch archived author updates
    const updatesQuery = query(
      collection(db, 'announcements'),
      where('author.id', '==', userId),
      limit(100)
    );
    const unsubUpdates = onSnapshot(
      updatesQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Announcement))
          .filter((a) => a.isArchived === true)
          .sort((a, b) => (b.timestamp?.toMillis?.() || 0) - (a.timestamp?.toMillis?.() || 0));
        setArchivedUpdates(list);
      },
      () => {}
    );

    // Fetch private manuscripts/drafts
    const storiesQuery = query(
      collection(db, 'stories'),
      where('author.id', '==', userId),
      where('visibility', '!=', 'Public'),
      limit(100)
    );
    const unsubStories = onSnapshot(
      storiesQuery,
      (snap) => {
        setPrivateStories(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setIsLoading(false);
      },
      () => {
        setIsLoading(false);
      }
    );

    return () => {
      unsubPosts();
      unsubUpdates();
      unsubStories();
    };
  }, [userId]);

  // Signals: archived/hidden text threads + archived profile updates
  const archivedSignals = useMemo(() => {
    return userFeedPosts.filter(
      (p) =>
        p.type !== 'identity_visual' &&
        p.type !== 'studio_journal' &&
        (p.isHidden || p.isArchived || p.isDeleted)
    );
  }, [userFeedPosts]);

  // Visuals: archived, soft-deleted, or private photos from Profile -> Social -> Photos
  const vaultVisuals = useMemo(() => {
    const visuals = userFeedPosts.filter(
      (p) =>
        (p.type === 'identity_visual' || p.type === 'studio_journal') &&
        (p.isArchived || p.isDeleted || p.isHidden || p.visibility === 'private')
    );

    return visuals.filter((p) => {
      if (visualFilter === 'archived') return Boolean(p.isArchived || (p.isHidden && !p.isDeleted));
      if (visualFilter === 'deleted') return Boolean(p.isDeleted);
      if (visualFilter === 'private') return p.visibility === 'private' && !p.isArchived && !p.isDeleted;
      return true;
    });
  }, [userFeedPosts, visualFilter]);

  const handleRestoreItem = async (
    collectionName: 'feedPosts' | 'announcements' | 'stories',
    id: string,
    makePublic = false
  ) => {
    if (!db) return;
    const ref = doc(db, collectionName, id);
    let updateData: Record<string, any> = {};

    if (collectionName === 'feedPosts') {
      updateData = {
        isHidden: false,
        isArchived: false,
        isDeleted: false,
        ...(makePublic ? { visibility: 'public' } : {}),
      };
    } else if (collectionName === 'announcements') {
      updateData = { isArchived: false };
    } else {
      updateData = { isArchived: false, visibility: 'Public' };
    }

    try {
      await updateDoc(ref, updateData);
      toast({
        title: makePublic ? 'Restored & Set Public' : 'Restored',
        description:
          collectionName === 'feedPosts'
            ? 'Back on your profile.'
            : collectionName === 'announcements'
              ? 'Update restored to your Profile Updates tab.'
              : 'Story visibility updated to Public.',
      });
    } catch {
      toast({ title: 'Failed to restore', variant: 'destructive' });
    }
  };

  const handlePermanentDelete = async () => {
    if (!db || !confirmPermanentDelete) return;
    setIsDeletingPermanent(true);
    try {
      await deleteDoc(doc(db, confirmPermanentDelete.collectionName, confirmPermanentDelete.id));
      toast({ title: 'Deleted permanently' });
      setConfirmPermanentDelete(null);
    } catch {
      toast({ title: 'Failed to delete', variant: 'destructive' });
    } finally {
      setIsDeletingPermanent(false);
    }
  };

  if (loading || !user || isLoading) {
    return (
      <div className="flex flex-col justify-center items-center h-screen gap-4">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          Loading Archived Stories...
        </p>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-4xl lg:max-w-5xl mx-auto space-y-6 sm:space-y-8 py-6 sm:py-10 px-3.5 sm:px-6 pb-28 md:pb-14 animate-in fade-in duration-500">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full bg-muted/50 h-11 w-11 shrink-0"
            onClick={() => router.back()}
            aria-label="Go back"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-headline font-bold truncate tracking-tight">
              Archived Stories &amp; Vault
            </h1>
            <p className="text-xs text-muted-foreground">
              Restore archived updates, stories, private &amp; deleted photos, or erase them forever
            </p>
          </div>
        </div>
        <div className="flex items-center bg-muted/40 p-1 rounded-full border border-border/40 shrink-0">
          <Button
            variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
            size="icon"
            className="rounded-full h-9 w-9"
            onClick={() => setViewMode('grid')}
            aria-label="Grid view"
          >
            <Grid className="h-4 w-4" />
          </Button>
          <Button
            variant={viewMode === 'list' ? 'secondary' : 'ghost'}
            size="icon"
            className="rounded-full h-9 w-9"
            onClick={() => setViewMode('list')}
            aria-label="List view"
          >
            <List className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <Tabs defaultValue="visuals" className="w-full">
        <div className="flex justify-center mb-6 sm:mb-8">
          <TabsList className="bg-muted/50 p-1 rounded-full border border-border/40 h-11 w-full max-w-md">
            <TabsTrigger
              value="visuals"
              className="rounded-full font-semibold flex-1 gap-1.5 text-xs sm:text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm"
            >
              <ImageIcon className="h-4 w-4 shrink-0" />
              <span>Photos ({vaultVisuals.length})</span>
            </TabsTrigger>
            <TabsTrigger
              value="manuscripts"
              className="rounded-full font-semibold flex-1 gap-1.5 text-xs sm:text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm"
            >
              <Book className="h-4 w-4 shrink-0" />
              <span>Stories ({privateStories.length})</span>
            </TabsTrigger>
            <TabsTrigger
              value="signals"
              className="rounded-full font-semibold flex-1 gap-1.5 text-xs sm:text-sm data-[state=active]:bg-background data-[state=active]:shadow-sm"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>Updates ({archivedSignals.length + archivedUpdates.length})</span>
            </TabsTrigger>
          </TabsList>
        </div>

        {/* PHOTOS TAB: Archived, Soft-Deleted & Private Photos */}
        <TabsContent value="visuals" className="space-y-5 animate-in fade-in duration-300">
          <div className="flex items-center justify-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'all', label: 'All Vault Photos' },
                { id: 'archived', label: 'Archived' },
                { id: 'deleted', label: 'Recently Deleted' },
                { id: 'private', label: 'Private' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setVisualFilter(f.id)}
                className={cn(
                  'min-h-[38px] px-3.5 rounded-full text-xs font-semibold transition-colors',
                  visualFilter === f.id
                    ? 'bg-foreground text-background'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground'
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          {vaultVisuals.length > 0 ? (
            <div
              className={cn(
                viewMode === 'grid'
                  ? 'grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4'
                  : 'space-y-3 max-w-2xl mx-auto'
              )}
            >
              {vaultVisuals.map((post) => {
                const thumbUrl = post.images?.[0]?.url || post.imageUrl;
                const statusLabel = post.isDeleted
                  ? 'Deleted'
                  : post.isArchived || post.isHidden
                    ? 'Archived'
                    : 'Private';
                const statusTone = post.isDeleted
                  ? 'text-destructive'
                  : post.isArchived || post.isHidden
                    ? 'text-primary'
                    : 'text-amber-500';
                const timestampText = post.timestamp?.toDate
                  ? formatDistanceToNow(post.timestamp.toDate(), { addSuffix: true })
                  : '';

                return (
                  <Card
                    key={post.id}
                    className="rounded-2xl border border-border/50 overflow-hidden bg-card/60"
                  >
                    {viewMode === 'grid' ? (
                      <>
                        <div className="relative aspect-square w-full bg-zinc-950 overflow-hidden flex items-center justify-center">
                          {thumbUrl ? (
                            <img
                              src={optimizeCloudinaryUrl(thumbUrl, { width: 640, quality: 'auto:good' }) || thumbUrl}
                              alt={post.content || 'Vault photo'}
                              className={cn(
                                'w-full h-full object-cover block',
                                getPhotoFilterClass(post.photoFilter)
                              )}
                            />
                          ) : (
                            <p className="p-4 text-xs text-zinc-300 line-clamp-4 text-center">
                              {post.content}
                            </p>
                          )}
                          <div className="absolute top-2 right-2 z-20">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-9 w-9 rounded-full bg-black/60 text-white hover:bg-black/80"
                                  aria-label="Vault photo actions"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="rounded-xl w-48">
                                <DropdownMenuItem
                                  onClick={() => handleRestoreItem('feedPosts', post.id, false)}
                                  className="gap-2"
                                >
                                  <RotateCcw className="h-4 w-4" /> Restore to Profile
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleRestoreItem('feedPosts', post.id, true)}
                                  className="gap-2"
                                >
                                  <Globe className="h-4 w-4" /> Restore &amp; Make Public
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() =>
                                    setConfirmPermanentDelete({
                                      collectionName: 'feedPosts',
                                      id: post.id,
                                      label: 'photo',
                                    })
                                  }
                                  className="text-destructive gap-2 focus:text-destructive focus:bg-destructive/10"
                                >
                                  <Trash2 className="h-4 w-4" /> Delete Forever
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </div>
                        <CardContent className="p-3 space-y-1">
                          <div className="flex items-center gap-1.5 text-xs">
                            <span className={cn('font-semibold', statusTone)}>{statusLabel}</span>
                            {timestampText && (
                              <>
                                <span className="text-muted-foreground/50">·</span>
                                <span className="text-muted-foreground truncate">{timestampText}</span>
                              </>
                            )}
                          </div>
                          {post.content && (
                            <p className="text-xs text-foreground/85 line-clamp-1">{post.content}</p>
                          )}
                        </CardContent>
                      </>
                    ) : (
                      <CardContent className="p-3.5 flex items-center gap-3.5">
                        <div className="h-16 w-16 rounded-xl bg-zinc-950 overflow-hidden shrink-0 flex items-center justify-center">
                          {thumbUrl ? (
                            <img
                              src={optimizeCloudinaryUrl(thumbUrl, { width: 240, quality: 'auto:good' }) || thumbUrl}
                              alt=""
                              className={cn(
                                'w-full h-full object-contain',
                                getPhotoFilterClass(post.photoFilter)
                              )}
                            />
                          ) : (
                            <ImageIcon className="h-5 w-5 text-zinc-500" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 text-xs">
                            <span className={cn('font-semibold', statusTone)}>{statusLabel}</span>
                            {timestampText && (
                              <>
                                <span className="text-muted-foreground/50">·</span>
                                <span className="text-muted-foreground">{timestampText}</span>
                              </>
                            )}
                          </div>
                          <p className="text-sm font-medium truncate mt-0.5">
                            {post.content || 'Untitled Photo'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleRestoreItem('feedPosts', post.id, false)}
                            className="rounded-full h-9 text-xs gap-1.5"
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Restore
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() =>
                              setConfirmPermanentDelete({
                                collectionName: 'feedPosts',
                                id: post.id,
                                label: 'photo',
                              })
                            }
                            className="h-9 w-9 rounded-full text-destructive hover:bg-destructive/10"
                            aria-label="Delete permanently"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </CardContent>
                    )}
                  </Card>
                );
              })}
            </div>
          ) : (
            <EmptyArchive message="Archived, deleted, and private photos from your profile gallery appear here." />
          )}
        </TabsContent>

        {/* STORIES TAB: Private & Archived Stories */}
        <TabsContent value="manuscripts" className="space-y-4 animate-in fade-in duration-300">
          {privateStories.length > 0 ? (
            <div
              className={cn(
                viewMode === 'grid'
                  ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4'
                  : 'space-y-3 max-w-2xl mx-auto'
              )}
            >
              {privateStories.map((story) => (
                <Card
                  key={story.id}
                  style={{ borderRadius: `${cfg.cardRadius}px` }}
                  className={cn(
                    'overflow-hidden bg-card/60 group',
                    shadowClass,
                    cfg.cardBorder ? 'border border-border/40' : 'border-0'
                  )}
                >
                  <div
                    style={{ aspectRatio: aspectRatioCss }}
                    className="relative w-full bg-muted overflow-hidden"
                  >
                    <BookCoverImage
                      src={story.coverImageUrl}
                      alt={story.title || 'Story'}
                      showFallbackTitle
                      imgClassName="opacity-85"
                    />
                    <div className="absolute top-2 right-2 z-20">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 rounded-full text-white bg-black/55 backdrop-blur-md hover:bg-black/75"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="rounded-xl">
                          <DropdownMenuItem
                            onClick={() => router.push(`/write/edit-details?storyId=${story.id}`)}
                            className="gap-2"
                          >
                            <Book className="h-4 w-4" /> Edit Details
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleRestoreItem('stories', story.id)}
                            className="gap-2"
                          >
                            <Globe className="h-4 w-4" /> Make Public
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                  <div className="p-2.5 space-y-0.5">
                    <h4 className="text-foreground font-bold text-xs sm:text-sm truncate">
                      {story.title}
                    </h4>
                    <p className="text-muted-foreground text-xs flex items-center gap-1">
                      <Lock className="h-3 w-3" /> {story.visibility}
                    </p>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <EmptyArchive message="Your private and unlisted stories stay safe here." />
          )}
        </TabsContent>

        {/* UPDATES & SIGNALS TAB: Archived Announcements & Hidden Threads */}
        <TabsContent value="signals" className="space-y-4 animate-in fade-in duration-300">
          {archivedSignals.length + archivedUpdates.length > 0 ? (
            <div
              className={cn(
                viewMode === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4' : 'space-y-3 max-w-2xl mx-auto'
              )}
            >
              {archivedUpdates.map((upd) => (
                <Card key={`upd_${upd.id}`} className="rounded-2xl border-border/50 bg-card/60">
                  <CardContent className="p-4 flex flex-col justify-between gap-3">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-semibold text-primary">Archived Update</span>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="rounded-xl">
                          <DropdownMenuItem
                            onClick={() => handleRestoreItem('announcements', upd.id)}
                            className="gap-2"
                          >
                            <RotateCcw className="h-4 w-4" /> Restore to Updates
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() =>
                              setConfirmPermanentDelete({
                                collectionName: 'announcements',
                                id: upd.id,
                                label: 'update',
                              })
                            }
                            className="text-destructive gap-2"
                          >
                            <Trash2 className="h-4 w-4" /> Delete Forever
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    <p className="text-sm text-foreground/90 line-clamp-3">{upd.content}</p>
                    <p className="text-xs text-muted-foreground">
                      {upd.timestamp?.toDate
                        ? formatDistanceToNow(upd.timestamp.toDate(), { addSuffix: true })
                        : ''}
                    </p>
                  </CardContent>
                </Card>
              ))}

              {archivedSignals.map((post) => (
                <Card key={`sig_${post.id}`} className="rounded-2xl border-border/50 bg-card/60">
                  <CardContent className="p-4 flex flex-col justify-between gap-3">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-semibold text-muted-foreground">Hidden Post</span>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="rounded-xl">
                          <DropdownMenuItem
                            onClick={() => handleRestoreItem('feedPosts', post.id)}
                            className="gap-2"
                          >
                            <RotateCcw className="h-4 w-4" /> Restore
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() =>
                              setConfirmPermanentDelete({
                                collectionName: 'feedPosts',
                                id: post.id,
                                label: 'post',
                              })
                            }
                            className="text-destructive gap-2"
                          >
                            <Trash2 className="h-4 w-4" /> Delete Forever
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    <p className="text-sm text-foreground/90 line-clamp-3">{post.content}</p>
                    <p className="text-xs text-muted-foreground">
                      {post.timestamp?.toDate
                        ? formatDistanceToNow(post.timestamp.toDate(), { addSuffix: true })
                        : ''}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <EmptyArchive message="Archived profile updates and hidden threads will appear here." />
          )}
        </TabsContent>
      </Tabs>

      <AlertDialog
        open={!!confirmPermanentDelete}
        onOpenChange={(open) => {
          if (!open) setConfirmPermanentDelete(null);
        }}
      >
        <AlertDialogContent className="rounded-3xl p-6">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-headline font-bold">
              Delete {confirmPermanentDelete?.label} forever?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This action is permanent and cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full" disabled={isDeletingPermanent}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handlePermanentDelete}
              className="bg-destructive hover:bg-destructive/90 rounded-full px-6"
              disabled={isDeletingPermanent}
            >
              {isDeletingPermanent ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              ) : (
                <Trash2 className="h-4 w-4 mr-1" />
              )}
              Delete Forever
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function EmptyArchive({ message }: { message?: string }) {
  return (
    <div className="text-center py-24 bg-muted/10 rounded-3xl border border-dashed border-border/50 max-w-2xl mx-auto flex flex-col items-center gap-4 px-6">
      <Archive className="h-12 w-12 text-muted-foreground/30 mx-auto" />
      <div className="space-y-1.5">
        <h3 className="text-lg font-headline font-bold text-foreground">Archive is Empty</h3>
        <p className="text-sm text-muted-foreground">
          {message || 'Your retracted nodes and hidden signals stay safe in this vault.'}
        </p>
      </div>
    </div>
  );
}
