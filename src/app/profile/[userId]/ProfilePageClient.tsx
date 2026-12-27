'use client';

import { useEffect, useState, useRef, ChangeEvent, useCallback, useMemo, FormEvent } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { 
  MessageCircle, 
  MessageSquare,
  UserPlus, 
  UserX, 
  Settings, 
  ShieldAlert, 
  MoreHorizontal, 
  Trash2, 
  Lock, 
  BookOpen,
  PencilLine,
  PenTool,
  ImagePlus,
  X,
  Send,
  Save,
  Plus,
  ChevronRight,
  Share2,
  Repeat,
  Tag,
  Star,
  LayoutGrid,
  Edit3,
  Quote,
  Heart,
  Edit2,
  ArrowLeft,
  Radio,
  Loader2,
  ShieldCheck,
  EyeOff
} from 'lucide-react';
import NextImage from 'next/image';
import Link from 'next/link';
import type { Story, User as AppUser, Announcement, ThreadPost, UserSummary } from '@/types';
import StoryCard from '@/components/shared/StoryCard';
import BookCoverImage from '@/components/shared/BookCoverImage';
import { useHomepageDisplay } from '@/context/HomepageDisplayProvider';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { auth, db } from '@/lib/firebase';
import { uploadToCloudinary as uploadCloudinaryAsset } from '@/lib/cloudinary';
import {
  doc,
  onSnapshot,
  collection,
  query,
  where,
  orderBy,
  getDocs,
  addDoc,
  setDoc,
  serverTimestamp,
  updateDoc,
  deleteDoc,
  limit,
  Timestamp,
  arrayUnion,
  arrayRemove,
  runTransaction,
  increment
} from 'firebase/firestore';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatDistanceToNow } from 'date-fns';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogClose, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import VerifiedBadge from '@/components/icons/VerifiedBadge';
import ThreadPostComments from '@/components/threads/ThreadPostComments';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Carousel, CarouselContent, CarouselItem, CarouselPrevious, CarouselNext, type CarouselApi } from '@/components/ui/carousel';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';
import { ProfileNoteBubble } from '@/components/status/StatusFeature';
import WriterRequestSection from '@/components/profile/WriterRequestSection';
import { isAppOwner as checkAppOwner, isOwnerHandleOrId } from '@/lib/ownership';
import ProfilePhotoGallery from '@/components/profile/ProfilePhotoGallery';
import ProfileUpdatesTab from '@/components/profile/ProfileUpdatesTab';

// Modular PhotoGallery & UpdatesTab imported from @/components/profile/*

function ProfileStoryCard({ story, isPrivate = false }: { story: Pick<Story, 'id' | 'title' | 'coverImageUrl' | 'dataAiHint' | 'genre' | 'status' | 'visibility'>, isPrivate?: boolean }) {
  const { config: cfg, aspectRatioCss, shadowClass } = useHomepageDisplay();
  const editLink = `/write/edit-details?storyId=${story.id}`;
  const viewLink = `/stories/${story.id}`;

  return (
    <div className="w-full min-w-0 group">
      <Link href={isPrivate ? editLink : viewLink} passHref>
        <div
          style={{
            aspectRatio: aspectRatioCss,
            borderRadius: `${cfg.cardRadius}px`,
          }}
          className={cn(
            'relative w-full overflow-hidden transition-all bg-muted cursor-pointer mb-2',
            shadowClass,
            cfg.cardBorder && 'border border-border/40',
            isPrivate && 'opacity-85'
          )}
        >
          <BookCoverImage
            src={story.coverImageUrl}
            alt={story.title}
            showFallbackTitle
            imgClassName="group-hover:scale-[1.03]"
          />
          {isPrivate && (
            <Badge variant="outline" className="absolute top-1.5 right-1.5 z-20 text-[9px] bg-background/85 backdrop-blur-sm capitalize">
              {story.status === 'Draft' ? 'Draft' : story.visibility}
            </Badge>
          )}
        </div>
      </Link>
      <Link href={isPrivate ? editLink : viewLink} className="block">
        <div className="text-xs sm:text-sm font-semibold truncate group-hover:text-primary transition-colors">
          {story.title}
        </div>
      </Link>
      {cfg.showCardMeta && <p className="text-[10px] text-muted-foreground truncate">{story.genre}</p>}
    </div>
  );
}

function PhotoGalleryTab({ profileUser, isOwnProfile, isMoot }: { profileUser: AppUser, isOwnProfile: boolean, isMoot: boolean }) {
    return <ProfilePhotoGallery profileUser={profileUser} isOwnProfile={isOwnProfile} isMoot={isMoot} />;
}

export default function ProfilePageClient({ userId }: { userId: string }) {
  const { user: currentUser, loading: authLoading, followUser, unfollowUser, authLoading: followActionLoading, updateUserProfile } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const [profileUser, setProfileUser] = useState<AppUser | null>(null);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const [liveFollowersCount, setLiveFollowersCount] = useState<number | null>(null);
  const [liveFollowerIds, setLiveFollowerIds] = useState<string[]>([]);
  const [announcementCount, setAnnouncementCount] = useState(0);

  const [publishedWorks, setPublishedWorks] = useState<Story[]>([]);
  const [privateWorks, setPrivateWorks] = useState<Story[]>([]);
  const { config: displayConfig } = useHomepageDisplay();

  const [isEditingBio, setIsEditingBio] = useState(false);
  const [bioInput, setBioInput] = useState('');
  const [isSavingBio, setIsSavingBio] = useState(false);

  const isOwnProfile = currentUser?.id === userId;

  useEffect(() => {
    if (!userId) {
      setIsLoadingData(false);
      return;
    }

    setIsLoadingData(true);
    setProfileLoadError(null);
    const userDocRef = doc(db, 'users', userId);
    const unsubscribeUser = onSnapshot(
      userDocRef,
      (docSnap) => {
        setProfileLoadError(null);
        if (docSnap.exists()) {
          const u = { id: docSnap.id, ...docSnap.data() } as AppUser;
          setProfileUser(u);
          setBioInput(u.authorBio || '');
        } else {
          setProfileUser(null);
        }
        setIsLoadingData(false);
      },
      (err) => {
        console.warn('Could not load profile document:', err?.code || err?.message);
        setProfileLoadError(err?.code || 'unavailable');
        setIsLoadingData(false);
      }
    );

    const followersQuery = query(collection(db, 'users'), where('followingIds', 'array-contains', userId), limit(200));
    const unsubscribeFollowersCount = onSnapshot(
      followersQuery,
      (snapshot) => {
        setLiveFollowersCount(snapshot.size);
        setLiveFollowerIds(snapshot.docs.map((d) => d.id));
      },
      () => {}
    );

    const annoQuery = query(collection(db, 'announcements'), where('author.id', '==', userId), limit(50));
    const unsubAnnoCount = onSnapshot(
      annoQuery,
      (snap) => setAnnouncementCount(snap.docs.filter((d) => !d.data()?.isArchived).length),
      () => {}
    );

    return () => {
      unsubscribeUser();
      unsubscribeFollowersCount();
      unsubAnnoCount();
    };
  }, [userId, router]);

  useEffect(() => {
    if (!profileUser) return;

    const canReadPrivateStories = Boolean(
      !authLoading && isOwnProfile && auth?.currentUser && auth.currentUser.uid === profileUser.id
    );

    const storiesQuery = canReadPrivateStories
        ? query(collection(db, 'stories'), where('author.id', '==', profileUser.id), orderBy('lastUpdated', 'desc'), limit(50))
        : query(collection(db, 'stories'), where('author.id', '==', profileUser.id), where('visibility', '==', 'Public'), orderBy('lastUpdated', 'desc'), limit(50));
    
    const unsubStories = onSnapshot(
      storiesQuery,
      (snapshot) => {
        const userWrittenStories = snapshot.docs.map(storyDoc => ({ id: storyDoc.id, ...storyDoc.data() } as Story));
        setPublishedWorks(userWrittenStories.filter(s => s.status !== 'Draft' && s.visibility === 'Public'));
        if (canReadPrivateStories) {
            setPrivateWorks(userWrittenStories.filter(s => s.status === 'Draft' || s.visibility !== 'Public'));
        } else {
            setPrivateWorks([]);
        }
      },
      () => {}
    );

    return () => {
      unsubStories();
    };
  }, [profileUser?.id, isOwnProfile, authLoading]);

  const handleSaveBio = async () => {
    if (!currentUser) return;
    setIsSavingBio(true);
    try {
        await updateUserProfile({ authorBio: bioInput.trim() });
        setIsEditingBio(false);
        toast({ title: "Saved!" });
    } catch (e) {
        toast({ title: "Failed", variant: "destructive" });
    } finally {
        setIsSavingBio(false);
    }
  };

  const handleClearBio = () => {
    setBioInput('');
  };

  if (authLoading || isLoadingData) {
    return (
      <>
        <div className="flex justify-center items-center min-h-[calc(100vh-12rem)] pb-28">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
        </div>
        <BottomNavigationBar />
      </>
    );
  }

  if (profileLoadError && !profileUser) {
    return (
      <>
        <div className="text-center py-20 pb-28 px-4 max-w-md mx-auto space-y-3">
            <ShieldAlert className="mx-auto h-14 w-14 text-amber-500 mb-2" />
            <h2 className="text-xl font-headline font-bold">Could Not Load Profile</h2>
            <p className="text-sm text-muted-foreground">
              The connection to the database was blocked or timed out. Please refresh and try again.
            </p>
            <div className="flex items-center justify-center gap-3 pt-4">
              <Button onClick={() => window.location.reload()} className="rounded-full px-6">Retry</Button>
              <Button onClick={() => router.push('/')} variant="outline" className="rounded-full px-6">Go Home</Button>
            </div>
        </div>
        <BottomNavigationBar />
      </>
    );
  }

  if (!profileUser) {
    return (
      <>
        <div className="text-center py-20 pb-28">
            <ShieldAlert className="mx-auto h-16 w-16 text-destructive mb-4" />
            <h2 className="text-xl font-headline font-bold text-destructive">User Not Found</h2>
            <Button onClick={() => router.push('/')} variant="outline" className="mt-8">Go Home</Button>
        </div>
        <BottomNavigationBar />
      </>
    );
  }

  const isFollowing = currentUser?.followingIds?.includes(profileUser.id) || false;
  const isFollower = profileUser?.followingIds?.includes(currentUser?.id || '') || false;
  const isMoot = isFollowing && isFollower;

  const profileFollowingIds = profileUser.followingIds || [];
  const liveMootsCount = liveFollowerIds.filter((id) => profileFollowingIds.includes(id)).length;
  const liveCirclesCount =
    liveFollowersCount === null
      ? null
      : new Set([...liveFollowerIds, ...profileFollowingIds]).size;

  const displayName = profileUser.displayName || profileUser.username;
  const showAnnouncementsTab = isOwnProfile || announcementCount > 0;

  // Account Privacy Enforcement Node
  const canSeeFullProfile = isOwnProfile || isMoot || profileUser.profilePrivacy === 'public' || !profileUser.profilePrivacy;

  return (
    <>
    <div className="pb-28 md:pb-12 animate-in fade-in duration-500">
      <div className="relative w-full aspect-[21/9] md:aspect-[4/1] lg:max-h-[320px] bg-muted overflow-hidden">
        {profileUser.coverImageUrl ? (
            <NextImage 
                src={profileUser.coverImageUrl} 
                alt="Cover" 
                fill 
                className="object-cover" 
                priority
            />
        ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-primary/20 via-background to-accent/20" />
        )}
      </div>

      <div className="w-full min-w-0 max-w-7xl mx-auto px-3 sm:px-6 -mt-10 sm:-mt-20 md:-mt-24 relative z-20">
          <div className="flex flex-row items-end gap-3 sm:gap-6 md:gap-8 min-w-0">
              <div className="relative group flex-shrink-0 flex flex-col items-center">
                  {canSeeFullProfile && (
                    <ProfileNoteBubble profileUserId={profileUser.id} isOwnProfile={isOwnProfile} />
                  )}
                  <Avatar className="relative z-10 h-20 w-20 sm:h-36 sm:w-36 md:h-36 md:w-36 lg:h-44 lg:w-44 border-[3px] sm:border-[4px] md:border-[5px] border-background shadow-2xl">
                      <AvatarImage src={profileUser.avatarUrl} />
                      <AvatarFallback className="text-xl sm:text-3xl md:text-4xl bg-muted text-primary">{displayName.substring(0, 1).toUpperCase()}</AvatarFallback>
                  </Avatar>
              </div>
              
              <div className="flex-1 min-w-0 pb-1 sm:pb-2 relative">
                  {isOwnProfile && (
                      <div className="absolute top-0 sm:top-2 right-0 z-20">
                        <Link href="/settings">
                            <Button variant="outline" size="sm" className="rounded-full shadow-lg gap-2 border-border/60 bg-background/70 h-9 sm:h-10 px-3 sm:px-4">
                                <Settings className="h-4 w-4" />
                                <span className="hidden sm:inline">Settings</span>
                            </Button>
                        </Link>
                      </div>
                  )}
                  <div className="space-y-0.5 sm:space-y-1 mb-1 sm:mb-2 pr-11 sm:pr-0 min-w-0">
                      <h1 className="text-xl sm:text-3xl md:text-4xl lg:text-5xl font-headline font-bold flex items-center gap-1.5 sm:gap-2 tracking-tight min-w-0">
                        <span className="truncate">{displayName}</span>
                        {profileUser.isVerified && <VerifiedBadge className="h-5 w-5 md:h-6 md:w-6 shrink-0" />}
                      </h1>
                      <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                        <p className="text-muted-foreground text-xs sm:text-sm font-medium truncate">@{profileUser.username}</p>
                        {canSeeFullProfile && profileUser.writingStatus && profileUser.writingStatus !== 'none' && (
                          <span className="text-xs text-primary font-medium">
                            · {({
                              writing: '✍️ Writing',
                              break: '☕ On a Break',
                              hiatus: '🌧 On Hiatus',
                              update: '🔥 Big Update Coming',
                              burnout: '💤 Resting',
                              school: '🎓 Busy with School',
                              rewriting: '❤️ Rewriting',
                              brainstorming: '🎧 Brainstorming',
                            } as Record<string, string>)[profileUser.writingStatus] || profileUser.writingStatus}
                          </span>
                        )}
                      </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 sm:gap-6 text-xs sm:text-sm font-semibold mb-2 sm:mb-3">
                      <Link href={`/profile/${userId}/connections?tab=circles`} className="hover:text-primary transition-colors flex items-center gap-1.5">
                        <span className="font-bold tabular-nums">{liveCirclesCount ?? '...'}</span> 
                        <span className="text-muted-foreground font-medium uppercase text-[9px] sm:text-[10px] tracking-widest">Circles</span>
                      </Link>
                      <Link href={`/profile/${userId}/connections?tab=moots`} className="hover:text-primary transition-colors flex items-center gap-1.5">
                        <span className="font-bold tabular-nums">{liveFollowersCount === null ? '...' : liveMootsCount}</span>
                        <span className="text-muted-foreground font-medium uppercase text-[9px] sm:text-[10px] tracking-widest">Moots</span>
                      </Link>
                  </div>

                  {canSeeFullProfile && profileUser.bio && <p className="text-muted-foreground text-xs sm:text-sm max-w-2xl leading-relaxed line-clamp-2">{profileUser.bio}</p>}
                  
                  {!isOwnProfile && (
                    <div className="flex flex-wrap gap-2 sm:gap-3 pt-3 sm:pt-4">
                        <Button onClick={() => isFollowing ? unfollowUser(profileUser.id) : followUser(profileUser.id)} disabled={followActionLoading} variant={isFollowing ? "outline" : "default"} className="rounded-full px-4 sm:px-8 font-bold h-10 sm:h-11 text-xs sm:text-sm shadow-sm">
                            {followActionLoading ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : isFollowing ? <UserX className="mr-1.5 h-4 w-4" /> : <UserPlus className="mr-1.5 h-4 w-4" />}
                            {isFollowing ? 'In Circle' : 'Join Circle'}
                        </Button>
                        <Link href={`/notifications?tab=messages&startConversationWith=${profileUser.id}`}>
                            <Button variant="outline" className="rounded-full px-4 sm:px-8 gap-2 border-border/60 h-10 sm:h-11 text-xs sm:text-sm shadow-sm">
                                <MessageCircle className="h-4 w-4" /> Message
                            </Button>
                        </Link>
                    </div>
                  )}
              </div>
          </div>
      </div>

      <main className="w-full min-w-0 max-w-7xl mx-auto px-3 sm:px-6 mt-8 sm:mt-10 md:mt-12 space-y-8 sm:space-y-10">
        {!canSeeFullProfile ? (
            <div className="text-center py-32 bg-card/20 rounded-[3rem] border-2 border-dashed border-border/40 max-w-2xl mx-auto flex flex-col items-center animate-in zoom-in-95 duration-700">
                <div className="p-8 bg-muted/40 rounded-full mb-6">
                    {profileUser.profilePrivacy === 'locked' ? <ShieldCheck className="h-12 w-12 text-primary" /> : <Lock className="h-12 w-12 text-muted-foreground/40" />}
                </div>
                <h2 className="text-3xl font-headline font-bold text-foreground mb-2">
                    {profileUser.profilePrivacy === 'locked' ? 'Profile is Locked' : 'Private Space'}
                </h2>
                <p className="text-muted-foreground max-w-xs px-8 leading-relaxed italic font-medium">
                    Only Moots can see this creator&apos;s full creative archive. Join each other&apos;s Circles to unlock their stories.
                </p>
            </div>
        ) : (
            <Tabs defaultValue={searchParams.get('tab') === 'announcements' ? 'announcements' : searchParams.get('tab') === 'feed' ? 'feed' : 'works'} className="w-full">
              <TabsList className="bg-transparent border-b rounded-none w-full justify-start h-auto p-0 gap-6 md:gap-10 overflow-x-auto no-scrollbar">
                <TabsTrigger value="works" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary bg-transparent font-bold pb-4 px-0 transition-all text-xs md:text-sm uppercase tracking-widest">Stories</TabsTrigger>
                <TabsTrigger value="feed" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary bg-transparent font-bold pb-4 px-0 transition-all text-xs md:text-sm uppercase tracking-widest">Social</TabsTrigger>
                {showAnnouncementsTab && (
                    <TabsTrigger value="announcements" className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary bg-transparent font-bold pb-4 px-0 transition-all text-xs md:text-sm uppercase tracking-widest">Updates</TabsTrigger>
                )}
              </TabsList>
              
              <TabsContent value="works" className="mt-8 space-y-12">
                {isOwnProfile && (
                  <WriterRequestSection profileUser={profileUser} isOwnProfile={isOwnProfile} />
                )}
                {publishedWorks.length > 0 && (
                  <div>
                    {isOwnProfile ? (
                      <Link
                        href="/write?tab=published"
                        className="group inline-flex items-center gap-2 text-xl font-headline font-bold mb-5 tracking-tight hover:text-primary transition-colors"
                      >
                        <BookOpen className="h-5 w-5 text-primary" />
                        <span>Published Stories</span>
                        <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                      </Link>
                    ) : (
                      <h2 className="text-xl font-headline font-bold mb-5 flex items-center gap-2 tracking-tight">
                        <BookOpen className="h-5 w-5 text-primary" />
                        Published Stories
                      </h2>
                    )}
                    <div className="book-card-grid">
                        {publishedWorks.map(story => (
                          <StoryCard
                            key={story.id}
                            story={story}
                            fullWidth
                            displayConfig={displayConfig}
                          />
                        ))}
                    </div>
                  </div>
                )}
                
                {isOwnProfile && privateWorks.length > 0 && (
                  <div>
                    <Link
                      href="/write?tab=drafts"
                      className="group inline-flex items-center gap-2 text-xl font-headline font-bold mb-5 tracking-tight hover:text-primary transition-colors"
                    >
                      <Lock className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
                      <span>Private Drafts</span>
                      <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                    </Link>
                    <div className="book-card-grid">
                        {privateWorks.map(story => ( <ProfileStoryCard key={story.id} story={story} isPrivate /> ))}
                    </div>
                  </div>
                )}

                {publishedWorks.length === 0 && !isOwnProfile && (
                     <div className="text-center py-32 text-muted-foreground border-2 border-dashed rounded-[3rem] border-border/40 max-w-2xl mx-auto">
                        <BookOpen className="h-12 w-12 mx-auto mb-4 opacity-20" />
                        <h3 className="text-lg font-bold text-foreground">No stories found</h3>
                        <p className="text-sm">This author hasn't posted any stories yet.</p>
                    </div>
                )}
              </TabsContent>

              <TabsContent value="feed" className="mt-8">
                 <Tabs defaultValue="about" className="w-full min-w-0">
                    <div className="flex justify-center mb-6 sm:mb-8">
                        <TabsList className="bg-muted/50 p-1 rounded-full border border-border/40 shadow-sm backdrop-blur-md max-w-full overflow-x-auto scrollbar-none">
                            <TabsTrigger value="about" className="rounded-full font-bold gap-1.5 sm:gap-2 px-4 sm:px-6 text-xs sm:text-sm whitespace-nowrap data-[state=active]:bg-background data-[state=active]:shadow-md">
                                <PenTool className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> About the Author
                            </TabsTrigger>
                            <TabsTrigger value="archive" className="rounded-full font-bold gap-1.5 sm:gap-2 px-4 sm:px-6 text-xs sm:text-sm whitespace-nowrap data-[state=active]:bg-background data-[state=active]:shadow-md">
                                <LayoutGrid className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> Photos
                            </TabsTrigger>
                        </TabsList>
                    </div>

                    <TabsContent value="about" className="space-y-8 sm:space-y-10 animate-in fade-in duration-500">
                        <Card className="rounded-3xl sm:rounded-[2.5rem] border-none bg-card/40 backdrop-blur-xl shadow-2xl overflow-hidden min-h-[320px] sm:min-h-[400px]">
                            <CardHeader className="p-5 sm:p-8 border-b border-border/10 flex flex-row items-center justify-between">
                                <div>
                                    <CardTitle className="text-xl sm:text-2xl font-headline font-bold text-foreground">About Me</CardTitle>
                                </div>
                                {isOwnProfile && (
                                    <div className="flex gap-2">
                                        {!isEditingBio ? (
                                            <Button variant="ghost" size="icon" className="rounded-full hover:bg-primary/5" onClick={() => setIsEditingBio(true)}>
                                                <Edit2 className="h-5 w-5 text-primary" />
                                            </Button>
                                        ) : (
                                            <div className="flex gap-1">
                                                <Button variant="ghost" size="icon" className="rounded-full text-destructive hover:bg-destructive/5" onClick={handleClearBio}>
                                                    <Trash2 className="h-5 w-5" />
                                                </Button>
                                                <Button variant="ghost" size="icon" className="rounded-full" onClick={() => { setIsEditingBio(false); setBioInput(profileUser.authorBio || ''); }}>
                                                    <X className="h-5 w-5" />
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </CardHeader>
                            <CardContent className="p-5 sm:p-8 space-y-6 sm:space-y-8">
                                {isEditingBio ? (
                                    <div className="space-y-6">
                                        <Textarea 
                                            value={bioInput}
                                            onChange={e => setBioInput(e.target.value)}
                                            placeholder="Tell your story here..."
                                            className="min-h-[300px] text-lg leading-relaxed bg-muted/20 border-none shadow-inner rounded-3xl p-8 focus-visible:ring-primary/20"
                                            disabled={isSavingBio}
                                        />
                                        <Button 
                                            className="w-full h-12 rounded-full font-bold uppercase text-xs tracking-widest bg-primary hover:bg-primary/90 shadow-xl shadow-primary/20" 
                                            onClick={handleSaveBio} 
                                            disabled={isSavingBio || bioInput === (profileUser.authorBio || '')}
                                        >
                                            {isSavingBio ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
                                            Save Info
                                        </Button>
                                    </div>
                                ) : (
                                    <div className="prose dark:prose-invert max-w-none">
                                        <p className="text-lg md:text-xl leading-relaxed text-foreground/80 whitespace-pre-line italic font-medium">
                                            {profileUser.authorBio ? (
                                                <>
                                                    <Quote className="h-6 w-6 text-primary/20 -scale-x-100 inline mr-2 mb-1" />
                                                    {profileUser.authorBio}
                                                </>
                                            ) : "No information shared yet."}
                                        </p>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </TabsContent>

                    <TabsContent value="archive" className="animate-in fade-in duration-500">
                        <PhotoGalleryTab profileUser={profileUser} isOwnProfile={isOwnProfile} isMoot={isMoot} />
                    </TabsContent>
                 </Tabs>
              </TabsContent>

              {showAnnouncementsTab && (
                <TabsContent value="announcements" className="mt-8">
                    <ProfileUpdatesTab profileUser={profileUser} isOwnProfile={isOwnProfile} authorStories={publishedWorks} />
                </TabsContent>
              )}
            </Tabs>
        )}
      </main>
    </div>
    <BottomNavigationBar />
    </>
  );
}
