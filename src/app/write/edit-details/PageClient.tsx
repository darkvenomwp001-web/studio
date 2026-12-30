'use client';

import { useState, useEffect, Suspense, useCallback, useRef, ChangeEvent } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import NextImage from 'next/image';
import BookCoverImage from '@/components/shared/BookCoverImage';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { 
  Loader2, 
  Trash2, 
  ArrowLeft,
  CheckCircle,
  UploadCloud,
  Lock,
  Globe,
  Plus,
  BookOpen,
  Edit,
  Eye,
  Settings,
  X,
  Sparkles,
  ChevronRight,
  ShieldCheck,
  UserPlus,
  AlertCircle,
  GripVertical,
  Star,
  MessageSquare,
  Calendar,
  EllipsisVertical,
  Timer,
  Users,
  AtSign,
  TriangleAlert,
  Save,
  BookMarked,
  ShieldAlert,
  Highlighter,
  HeartHandshake,
  Check,
  ExternalLink
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { db } from '@/lib/firebase'; 
import { doc, setDoc, updateDoc, deleteDoc, onSnapshot, collection, query, where, limit, getDocs, serverTimestamp, arrayUnion, arrayRemove, Timestamp } from 'firebase/firestore';
import type { Story, UserSummary, Chapter, User as AppUser, ChapterSupportRequest } from '@/types';
import { canWriteStories, getAccountRoleLabel } from '@/lib/ownership';
import {
  fetchStoryChapterSupportRequests,
  hasConfiguredAuthorSupport,
  reviewChapterSupportRequest,
  sanitizeSupportUrl,
} from '@/lib/author-support';
import { getMergedChapterViews, getMergedChapterVotes, type ChapterStatEntry } from '@/lib/chapter-stats';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, CardFooter } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Badge } from '@/components/ui/badge';
import { cn, formatCompactNumber } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger, DialogClose, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { 
    DropdownMenu, 
    DropdownMenuContent, 
    DropdownMenuItem, 
    DropdownMenuTrigger 
} from '@/components/ui/dropdown-menu';
import { formatDate } from '@/lib/placeholder-data';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import StoryCompendium from '@/components/writing/StoryCompendium';
import BookSeriesManager from '@/components/writing/BookSeriesManager';

const GENRES = [
    'Fantasy', 'Romance', 'Mystery', 'Thriller', 'Horror', 'Sci-Fi', 
    'Adventure', 'Historical', 'Poetry', 'Non-Fiction', 'Fanfiction', 'Action'
];

const LANGUAGES = ['English', 'Filipino', 'Spanish', 'French', 'German', 'Japanese'];

function formatNumericDate(val: any): string | null {
  if (!val) return null;
  let date: Date | null = null;
  if (val instanceof Timestamp) {
    date = val.toDate();
  } else if (typeof val?.toDate === 'function') {
    date = val.toDate();
  } else if (typeof val?.seconds === 'number') {
    date = new Date(val.seconds * 1000);
  } else if (val instanceof Date) {
    date = val;
  } else if (typeof val === 'string' || typeof val === 'number') {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date || Number.isNaN(date.getTime())) return null;
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const yyyy = String(date.getFullYear());
  return `${mm}/${dd}/${yyyy}`;
}

function ChapterSchedulingDialog({ storyId, chapter, onUpdate }: { storyId: string, chapter: Chapter, onUpdate: (updates: Partial<Chapter>) => void }) {
    const [date, setDate] = useState('');
    const [time, setTime] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const { toast } = useToast();

    useEffect(() => {
        if (chapter.scheduledAt) {
            const d = chapter.scheduledAt instanceof Timestamp ? chapter.scheduledAt.toDate() : new Date(chapter.scheduledAt);
            setDate(d.toISOString().split('T')[0]);
            setTime(d.toTimeString().split(' ')[0].substring(0, 5));
        }
    }, [chapter]);

    const handleSave = async () => {
        if (!date || !time) return;
        setIsSaving(true);
        const scheduledDate = new Date(`${date}T${time}:00`);
        
        onUpdate({ 
            scheduledAt: Timestamp.fromDate(scheduledDate),
            status: 'Draft' 
        });
        toast({ title: "Release Scheduled!" });
        setIsSaving(false);
    };

    const handleClear = () => {
        onUpdate({ scheduledAt: null });
        toast({ title: "Schedule Cleared" });
    };

    return (
        <DialogContent className="rounded-3xl">
            <DialogHeader>
                <DialogTitle className="font-headline text-2xl flex items-center gap-2">
                    <Calendar className="h-6 w-6 text-primary" />
                    Schedule Release
                </DialogTitle>
                <DialogDescription>Select the date and time this part will go live.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-6 py-4">
                <div className="space-y-2">
                    <Label htmlFor="date">Date</Label>
                    <Input id="date" type="date" value={date} onChange={e => setDate(e.target.value)} className="rounded-xl bg-muted/30 border-none" />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="time">Time (24h)</Label>
                    <Input id="time" type="time" value={time} onChange={e => setTime(e.target.value)} className="rounded-xl bg-muted/30 border-none" />
                </div>
                {chapter.scheduledAt && (
                    <div className="p-4 bg-primary/5 border border-primary/20 rounded-2xl flex items-center gap-3">
                        <Timer className="h-4 w-4 text-primary" />
                        <span className="text-xs font-bold uppercase tracking-widest text-primary">Live: {formatDate(chapter.scheduledAt)}</span>
                    </div>
                )}
            </div>
            <DialogFooter className="flex-row gap-2 justify-end">
                {chapter.scheduledAt && <Button variant="ghost" className="rounded-full" onClick={handleClear}>Clear Schedule</Button>}
                <DialogClose asChild>
                    <Button onClick={handleSave} disabled={isSaving || !date || !time} className="rounded-full px-8">Save Schedule</Button>
                </DialogClose>
            </DialogFooter>
        </DialogContent>
    );
}

function ChapterAccessDialog({
    storyId,
    storyTitle,
    chapter,
    requests,
    onReviewRequest,
    hasAuthorSupportSetup,
    onUpdate,
}: {
    storyId: string;
    storyTitle: string;
    chapter: Chapter;
    requests: ChapterSupportRequest[];
    onReviewRequest: (request: ChapterSupportRequest, decision: 'approved' | 'declined') => Promise<void>;
    hasAuthorSupportSetup: boolean;
    onUpdate: (updates: Partial<Chapter>) => void;
}) {
    const [inviteUsername, setInviteUsername] = useState('');
    const [isSearching, setIsSearching] = useState(false);
    const [suggestedAmount, setSuggestedAmount] = useState(chapter.supportSuggestedAmount || '');
    const [perksNote, setPerksNote] = useState(chapter.supportPerksNote || '');
    const [reviewingId, setReviewingId] = useState<string | null>(null);
    const { toast } = useToast();

    useEffect(() => {
        setSuggestedAmount(chapter.supportSuggestedAmount || '');
        setPerksNote(chapter.supportPerksNote || '');
    }, [chapter.id, chapter.supportSuggestedAmount, chapter.supportPerksNote]);

    const handleInviteUser = async () => {
        if (!inviteUsername.trim()) return;
        setIsSearching(true);
        try {
            const q = query(collection(db, 'users'), where('username', '==', inviteUsername.trim().toLowerCase()), limit(1));
            const snap = await getDocs(q);
            if (!snap.empty) {
                const targetId = snap.docs[0].id;
                const currentIds = Array.isArray(chapter.invitedUserIds) ? chapter.invitedUserIds : [];
                if (currentIds.includes(targetId)) {
                    toast({ title: "Already invited" });
                } else {
                    onUpdate({ invitedUserIds: [...currentIds, targetId] });
                    setInviteUsername('');
                    toast({ title: "User Invited!" });
                }
            } else {
                toast({ title: "User not found", variant: "destructive" });
            }
        } finally {
            setIsSearching(false);
        }
    };

    const chapterRequests = requests.filter((r) => r.chapterId === chapter.id);

    return (
        <DialogContent className="rounded-3xl max-w-lg max-h-[88vh] overflow-y-auto">
            <DialogHeader>
                <DialogTitle className="font-headline text-2xl flex items-center gap-2">
                    <Lock className="h-6 w-6 text-yellow-500" />
                    Special Access
                </DialogTitle>
                <DialogDescription>
                    Lock this chapter for invited readers or let supporters request unlock after sending an in-kind contribution.
                </DialogDescription>
            </DialogHeader>
            <div className="space-y-5 py-3">
                <div className="flex items-center justify-between gap-4 p-4 bg-muted/25 rounded-2xl border border-border/50">
                    <div className="space-y-0.5 min-w-0">
                        <Label className="text-sm font-bold block">Exclusive Special Chapter</Label>
                        <p className="text-xs text-muted-foreground">Only readable by you and invited or approved supporters</p>
                    </div>
                    <Switch 
                        checked={chapter.accessType === 'exclusive'} 
                        onCheckedChange={(c) => onUpdate({ accessType: c ? 'exclusive' : 'public' })} 
                    />
                </div>

                {chapter.accessType === 'exclusive' && (
                    <div className="space-y-5 animate-in fade-in slide-in-from-top-2 duration-300">
                        {/* In-Kind Support Unlock Configuration */}
                        <div className="p-4 rounded-2xl border border-primary/25 bg-primary/5 space-y-4">
                            <div className="flex items-center justify-between gap-4">
                                <div className="space-y-0.5 min-w-0">
                                    <Label className="text-sm font-bold flex items-center gap-1.5">
                                        <HeartHandshake className="h-4 w-4 text-primary shrink-0" />
                                        Accept In-Kind Support to Unlock
                                    </Label>
                                    <p className="text-xs text-muted-foreground">
                                        Readers can donate via your GCash, Maya, Bank, or external site and submit verification for access.
                                    </p>
                                </div>
                                <Switch
                                    checked={Boolean(chapter.supportUnlockEnabled)}
                                    onCheckedChange={(c) => onUpdate({ supportUnlockEnabled: c })}
                                />
                            </div>

                            {!hasAuthorSupportSetup && (
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs">
                                    <span className="text-amber-700 dark:text-amber-300 font-medium">
                                        Link your GCash, Maya, Bank, or external donation page first so readers know where to send support.
                                    </span>
                                    <Link
                                        href="/settings/profile#support-donations"
                                        className="font-bold text-primary hover:underline whitespace-nowrap shrink-0"
                                    >
                                        Set Up Now →
                                    </Link>
                                </div>
                            )}

                            {chapter.supportUnlockEnabled && (
                                <div className="space-y-3 pt-1">
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-semibold text-muted-foreground">
                                            Suggested In-Kind Contribution (optional)
                                        </Label>
                                        <Input
                                            value={suggestedAmount}
                                            onChange={(e) => setSuggestedAmount(e.target.value)}
                                            onBlur={() => onUpdate({ supportSuggestedAmount: suggestedAmount.trim() })}
                                            placeholder="e.g. ₱50 or any voluntary amount"
                                            className="h-10 rounded-xl bg-background border-border/60 text-sm"
                                            maxLength={60}
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-xs font-semibold text-muted-foreground">
                                            Perks / Compensation Note (optional)
                                        </Label>
                                        <Input
                                            value={perksNote}
                                            onChange={(e) => setPerksNote(e.target.value)}
                                            onBlur={() => onUpdate({ supportPerksNote: perksNote.trim() })}
                                            placeholder="e.g. Special epilogue chapter & bonus scene access"
                                            className="h-10 rounded-xl bg-background border-border/60 text-sm"
                                            maxLength={140}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Reader Unlock Requests for This Chapter */}
                        {chapterRequests.length > 0 && (
                            <div className="space-y-2">
                                <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                    Reader Support Requests ({chapterRequests.length})
                                </Label>
                                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                                    {chapterRequests.map((req) => {
                                        const safeReceipt = sanitizeSupportUrl(req.receiptImageUrl);
                                        return (
                                            <div key={req.id} className="p-3 rounded-xl border border-border/70 bg-background space-y-2">
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-bold text-foreground truncate">
                                                            @{req.reader.username} • {req.channelLabel}
                                                        </p>
                                                        <p className="text-[11px] text-muted-foreground tabular-nums">
                                                            {req.amountText || 'In-kind gift'} • Ref: {req.referenceCode}
                                                        </p>
                                                    </div>
                                                    <span className={cn(
                                                        "text-[10px] font-bold uppercase px-2 py-0.5 rounded-full shrink-0",
                                                        req.status === 'approved'
                                                            ? "bg-emerald-500/15 text-emerald-600"
                                                            : req.status === 'declined'
                                                                ? "bg-destructive/15 text-destructive"
                                                                : "bg-amber-500/15 text-amber-600"
                                                    )}>
                                                        {req.status}
                                                    </span>
                                                </div>
                                                {req.note && (
                                                    <p className="text-xs text-muted-foreground italic">“{req.note}”</p>
                                                )}
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    {safeReceipt ? (
                                                        <a
                                                            href={safeReceipt}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                                                        >
                                                            View Receipt <ExternalLink className="h-3 w-3" />
                                                        </a>
                                                    ) : <span />}
                                                    {req.status === 'pending' && (
                                                        <div className="flex items-center gap-1.5">
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                disabled={reviewingId === req.id}
                                                                onClick={async () => {
                                                                    setReviewingId(req.id);
                                                                    try {
                                                                        await onReviewRequest(req, 'declined');
                                                                    } finally {
                                                                        setReviewingId(null);
                                                                    }
                                                                }}
                                                                className="h-8 rounded-lg px-2.5 text-xs"
                                                            >
                                                                Decline
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                disabled={reviewingId === req.id}
                                                                onClick={async () => {
                                                                    setReviewingId(req.id);
                                                                    try {
                                                                        await onReviewRequest(req, 'approved');
                                                                    } finally {
                                                                        setReviewingId(null);
                                                                    }
                                                                }}
                                                                className="h-8 rounded-lg px-3 text-xs font-semibold gap-1"
                                                            >
                                                                {reviewingId === req.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                                                                Approve &amp; Unlock
                                                            </Button>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        <div className="space-y-2">
                            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground ml-1">Invite Reader Manually</Label>
                            <div className="flex gap-2">
                                <div className="relative flex-1">
                                    <AtSign className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                                    <Input 
                                        placeholder="Handle..." 
                                        value={inviteUsername} 
                                        onChange={e => setInviteUsername(e.target.value)} 
                                        className="pl-9 bg-muted/30 border-none rounded-xl h-11"
                                    />
                                </div>
                                <Button onClick={handleInviteUser} disabled={isSearching || !inviteUsername.trim()} className="rounded-xl px-5 min-h-[44px]">
                                    {isSearching ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Invite'}
                                </Button>
                            </div>
                        </div>

                        <div className="space-y-2">
                             <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground ml-1">
                                 Unlocked Readers ({chapter.invitedUserIds?.length || 0})
                             </Label>
                             <ScrollArea className="h-28 border rounded-2xl p-2 bg-muted/10">
                                {chapter.invitedUserIds && chapter.invitedUserIds.length > 0 ? (
                                    <div className="space-y-1">
                                        {chapter.invitedUserIds.map(uid => (
                                            <div key={uid} className="flex items-center justify-between p-2 bg-background rounded-lg shadow-sm">
                                                <span className="text-xs font-bold font-mono">#{uid.substring(0,8)}</span>
                                                <Button 
                                                    variant="ghost" 
                                                    size="icon" 
                                                    className="h-7 w-7 text-destructive"
                                                    onClick={() => onUpdate({ invitedUserIds: (chapter.invitedUserIds || []).filter((id) => id !== uid) })}
                                                >
                                                    <X className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="text-xs text-center text-muted-foreground py-8 italic">No invited readers yet.</p>
                                )}
                             </ScrollArea>
                        </div>
                    </div>
                )}
            </div>
            <DialogFooter>
                <DialogClose asChild>
                    <Button
                        variant="outline"
                        className="rounded-full px-8 min-h-[44px]"
                        onClick={() => {
                            if (
                                suggestedAmount.trim() !== (chapter.supportSuggestedAmount || '') ||
                                perksNote.trim() !== (chapter.supportPerksNote || '')
                            ) {
                                onUpdate({
                                    supportSuggestedAmount: suggestedAmount.trim(),
                                    supportPerksNote: perksNote.trim(),
                                });
                            }
                        }}
                    >
                        Done
                    </Button>
                </DialogClose>
            </DialogFooter>
        </DialogContent>
    );
}

function StoryDetailsInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, addNotification, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const queryStoryId = searchParams.get('storyId');
  const queryTabParam = searchParams.get('tab');
  const initialTab =
    queryTabParam === 'chapters' || queryTabParam === 'advanced' || queryTabParam === 'team'
      ? queryTabParam
      : 'canvas';
  const [activeTab, setActiveTab] = useState<'canvas' | 'chapters' | 'advanced' | 'team'>(initialTab);
  const [supportRequests, setSupportRequests] = useState<ChapterSupportRequest[]>([]);
  const [reviewingRequestId, setReviewingRequestId] = useState<string | null>(null);

  const [story, setStory] = useState<Story | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'Saved' | 'Saving...' | 'No Changes'>('No Changes');
  
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [genre, setGenre] = useState('');
  const [language, setLanguage] = useState('');
  const [isMature, setIsMature] = useState(false);
  const [visibility, setVisibility] = useState<'Public' | 'Private' | 'Unlisted'>('Private');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [seriesName, setSeriesName] = useState('');
  const [seriesOrder, setSeriesOrder] = useState('');
  const [seriesLabel, setSeriesLabel] = useState('');
  const [authorStoriesList, setAuthorStoriesList] = useState<Story[]>([]);
  const [disclaimer, setDisclaimer] = useState('');
  const [protectCopying, setProtectCopying] = useState(false);
  const [allowComments, setAllowComments] = useState(true);
  const [allowHighlights, setAllowHighlights] = useState(true);
  const [copyrightType, setCopyrightType] = useState<'all-rights-reserved' | 'creative-commons' | 'public-archive'>('all-rights-reserved');
  const [spotlightScope, setSpotlightScope] = useState<'all' | string>('all');
  const spotlightScopeRef = useRef<'all' | string>('all');
  useEffect(() => {
    spotlightScopeRef.current = spotlightScope;
  }, [spotlightScope]);
  const [spotlightEnabled, setSpotlightEnabled] = useState(false);
  const [spotlightTitle, setSpotlightTitle] = useState('Thanks for reading!');
  const [spotlightMessage, setSpotlightMessage] = useState('');
  const [spotlightPrompt, setSpotlightPrompt] = useState('');
  const [spotlightCta, setSpotlightCta] = useState<'comment' | 'vote' | 'follow' | 'none'>('comment');
  const [spotlightDirty, setSpotlightDirty] = useState(false);
  const spotlightDirtyRef = useRef(false);
  useEffect(() => {
    spotlightDirtyRef.current = spotlightDirty;
  }, [spotlightDirty]);
  
  const [collaboratorUsername, setCollaboratorUsername] = useState('');
  const [isProcessingCollaboration, setIsProcessingCollaboration] = useState(false);

  const [liveChapterStats, setLiveChapterStats] = useState<Record<string, ChapterStatEntry>>({});
  const [orderedChapters, setOrderedChapters] = useState<Chapter[]>([]);
  const [draggingChapterId, setDraggingChapterId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const orderedChaptersRef = useRef<Chapter[]>([]);
  const chapterRowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClickRef = useRef(false);
  const pendingHoldRef = useRef<{ chapterId: string; pointerId: number; startX: number; startY: number } | null>(null);
  const dragStateRef = useRef<{
    chapterId: string | null;
    pointerId: number | null;
    anchorY: number;
    movedOrder: boolean;
  }>({
    chapterId: null,
    pointerId: null,
    anchorY: 0,
    movedOrder: false,
  });

  const focusedFieldRef = useRef<string | null>(null);
  const [disclaimerDirty, setDisclaimerDirty] = useState(false);
  const disclaimerDirtyRef = useRef(false);
  useEffect(() => {
    disclaimerDirtyRef.current = disclaimerDirty;
  }, [disclaimerDirty]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const userRef = useRef(user);
  userRef.current = user;
  const userId = user?.id;
  const userCanWrite = Boolean(user && canWriteStories(user));

  useEffect(() => {
    if (authLoading) return;
    const activeUser = userRef.current;
    if (!userId || !activeUser || !userCanWrite) {
      setIsLoading(false);
      return;
    }
    if (!queryStoryId && activeUser) {
      setIsLoading(true);
      const newStoryId = doc(collection(db, 'stories')).id;
      const newStoryData: Story = {
        id: newStoryId,
        title: 'Untitled Manuscript',
        author: { id: activeUser.id, username: activeUser.username, displayName: activeUser.displayName || activeUser.username, avatarUrl: activeUser.avatarUrl },
        genre: 'Fantasy',
        summary: '',
        tags: [],
        chapters: [],
        status: 'Draft',
        lastUpdated: serverTimestamp(),
        coverImageUrl: '',
        language: 'English',
        isMature: false,
        visibility: 'Private',
        collaborators: [],
        collaboratorIds: [],
        views: 0,
      };
      const storyRef = doc(db, 'stories', newStoryId);
      setDoc(storyRef, newStoryData)
        .then(() => {
          router.replace(`/write/edit-details?storyId=${newStoryId}`, { scroll: false });
        })
        .catch(() => {
          router.push('/write');
          setIsLoading(false);
        });
      return;
    }

    if (queryStoryId) {
      const activeDb = db;
      if (!activeDb) {
        setIsLoading(false);
        return;
      }
      const unsubscribe = onSnapshot(doc(activeDb, 'stories', queryStoryId), (docSnap) => {
        if (docSnap.exists()) {
          const data = { id: docSnap.id, ...docSnap.data() } as Story;
          setStory(data);
          if (focusedFieldRef.current !== 'title') setTitle(data.title || '');
          if (focusedFieldRef.current !== 'summary') setSummary(data.summary || '');
          if (focusedFieldRef.current !== 'seriesName') setSeriesName(data.seriesName || '');
          if (focusedFieldRef.current !== 'seriesOrder') {
            setSeriesOrder(typeof data.seriesOrder === 'number' && data.seriesOrder > 0 ? String(data.seriesOrder) : '');
          }
          if (focusedFieldRef.current !== 'seriesLabel') setSeriesLabel(data.seriesLabel || '');
          setGenre(data.genre || 'Fantasy');
          setLanguage(data.language || 'English');
          setIsMature(data.isMature || false);
          setVisibility(data.visibility || 'Private');
          setTags(data.tags || []);
          if (focusedFieldRef.current !== 'disclaimer' && !disclaimerDirtyRef.current) {
            setDisclaimer(data.disclaimer || '');
          }
          setProtectCopying(Boolean(data.protectCopying));
          setAllowComments(data.allowComments !== false);
          setAllowHighlights(data.allowHighlights !== false);
          setCopyrightType(data.copyrightType || 'all-rights-reserved');
          if (!spotlightDirtyRef.current && focusedFieldRef.current !== 'spotlight') {
            const activeScope = spotlightScopeRef.current;
            const cfg = activeScope === 'all' ? data.authorSpotlight : data.chapterSpotlights?.[activeScope];
            setSpotlightEnabled(
              activeScope === 'all'
                ? Boolean(cfg?.enabled && cfg?.applyToAll !== false)
                : Boolean(cfg?.enabled)
            );
            setSpotlightTitle(cfg?.title || 'Thanks for reading!');
            setSpotlightMessage(cfg?.message || '');
            setSpotlightPrompt(cfg?.prompt || '');
            setSpotlightCta(cfg?.ctaType || 'comment');
          }
        }
        setIsLoading(false);
      }, () => {
        setIsLoading(false);
      });

      const unsubscribeStats = onSnapshot(
        collection(activeDb, 'stories', queryStoryId, 'chapterStats'),
        (snap) => {
          const next: Record<string, ChapterStatEntry> = {};
          snap.docs.forEach((d) => {
            const data = d.data();
            next[d.id] = {
              views: typeof data.views === 'number' && Number.isFinite(data.views) ? data.views : 0,
              votes: typeof data.votes === 'number' && Number.isFinite(data.votes) ? data.votes : 0,
            };
          });
          setLiveChapterStats(next);
        },
        () => {
          // Ignore stats listener errors gracefully
        }
      );

      return () => {
        unsubscribe();
        unsubscribeStats();
      };
    }

  }, [queryStoryId, userId, userCanWrite, authLoading, router]);

  useEffect(() => {
    if (!story?.id || !story?.author?.id || !db) return;
    let active = true;
    fetchStoryChapterSupportRequests(db, story.id, story.author.id)
      .then((list) => {
        if (active) setSupportRequests(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [story?.id, story?.author?.id]);

  const handleReviewSupportRequest = useCallback(
    async (req: ChapterSupportRequest, decision: 'approved' | 'declined') => {
      if (!user || !db) return;
      setReviewingRequestId(req.id);
      try {
        await reviewChapterSupportRequest({
          db,
          request: req,
          decision,
          authorSummary: {
            id: user.id,
            username: user.username,
            displayName: user.displayName || user.username,
            avatarUrl: user.avatarUrl,
          },
          addNotification,
        });
        setSupportRequests((prev) =>
          prev.map((item) => (item.id === req.id ? { ...item, status: decision } : item))
        );
        toast({
          title: decision === 'approved' ? 'Special access granted!' : 'Request declined',
          description:
            decision === 'approved'
              ? `@${req.reader.username} can now read "${req.chapterTitle}".`
              : `Updated request from @${req.reader.username}.`,
        });
      } catch {
        toast({
          title: 'Could not update request',
          description: 'Please check your connection and try again.',
          variant: 'destructive',
        });
      } finally {
        setReviewingRequestId(null);
      }
    },
    [user, addNotification, toast]
  );

  useEffect(() => {
    if (!userId || !userCanWrite || !db) return;
    let active = true;
    getDocs(query(collection(db, 'stories'), where('author.id', '==', userId)))
      .then((snap) => {
        if (!active) return;
        const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Story));
        setAuthorStoriesList(docs);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId, userCanWrite, story?.seriesName, story?.seriesOrder, story?.seriesLabel]);

  const handleUpdateField = useCallback(async (fieldName: string, value: any) => {
    const activeDb = db;
    if (!story || !activeDb) return;
    setSaveStatus('Saving...');
    
    const storyRef = doc(activeDb, 'stories', story.id);
    updateDoc(storyRef, {
        [fieldName]: value,
        lastUpdated: serverTimestamp()
    }).then(() => {
        setSaveStatus('Saved');
        if (fieldName === 'disclaimer') setDisclaimerDirty(false);
        if (fieldName === 'authorSpotlight' || fieldName.startsWith('chapterSpotlights.')) {
          setSpotlightDirty(false);
        }
    }).catch(() => {
        setSaveStatus('No Changes');
        toast({ title: "Update Failed", description: "Could not save your changes.", variant: "destructive" });
    });
  }, [story, toast]);

  const handleSelectSpotlightScope = useCallback((nextScope: string) => {
    setSpotlightScope(nextScope);
    spotlightScopeRef.current = nextScope;
    setSpotlightDirty(false);
    const cfg = nextScope === 'all' ? story?.authorSpotlight : story?.chapterSpotlights?.[nextScope];
    setSpotlightEnabled(
      nextScope === 'all'
        ? Boolean(cfg?.enabled && cfg?.applyToAll !== false)
        : Boolean(cfg?.enabled)
    );
    setSpotlightTitle(cfg?.title || 'Thanks for reading!');
    setSpotlightMessage(cfg?.message || '');
    setSpotlightPrompt(cfg?.prompt || '');
    setSpotlightCta(cfg?.ctaType || 'comment');
  }, [story]);

  const saveAuthorSpotlight = useCallback((overrides?: Partial<{
    enabled: boolean;
    title: string;
    message: string;
    prompt: string;
    ctaType: 'comment' | 'vote' | 'follow' | 'none';
  }>) => {
    const scope = spotlightScopeRef.current;
    const isEnabled = overrides?.enabled ?? spotlightEnabled;
    const payload = {
      enabled: isEnabled,
      ...(scope === 'all' ? { applyToAll: isEnabled } : {}),
      title: (overrides?.title ?? spotlightTitle).trim() || 'Thanks for reading!',
      message: (overrides?.message ?? spotlightMessage).trim(),
      prompt: (overrides?.prompt ?? spotlightPrompt).trim(),
      ctaType: overrides?.ctaType ?? spotlightCta,
    };
    if (scope === 'all') {
      handleUpdateField('authorSpotlight', payload);
    } else {
      handleUpdateField(`chapterSpotlights.${scope}`, payload);
    }
  }, [spotlightEnabled, spotlightTitle, spotlightMessage, spotlightPrompt, spotlightCta, handleUpdateField]);

  const handleUpdateChapter = async (chapterId: string, updates: Partial<Chapter>) => {
      if (!story) return;
      const updatedChapters = story.chapters.map(ch => {
          if (ch.id === chapterId) return { ...ch, ...updates };
          return ch;
      });
      handleUpdateField('chapters', updatedChapters);
  };

  useEffect(() => {
    if (!story?.chapters || dragStateRef.current.chapterId) return;
    const sorted = [...story.chapters].sort((a, b) => a.order - b.order);
    setOrderedChapters(sorted);
    orderedChaptersRef.current = sorted;
  }, [story?.chapters]);

  const cancelPendingHold = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    pendingHoldRef.current = null;
  }, []);

  useEffect(() => {
    const handleWindowPointerMove = (e: PointerEvent) => {
      const pending = pendingHoldRef.current;
      if (pending && pending.pointerId === e.pointerId) {
        const dist = Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY);
        if (dist > 8) {
          cancelPendingHold();
        }
        return;
      }

      const active = dragStateRef.current;
      if (!active.chapterId || (active.pointerId !== null && e.pointerId !== active.pointerId)) return;

      const currentDy = e.clientY - active.anchorY;
      setDragOffsetY(currentDy);

      const list = orderedChaptersRef.current;
      const currentIndex = list.findIndex((c) => c.id === active.chapterId);
      if (currentIndex === -1) return;

      const draggedEl = chapterRowRefs.current[active.chapterId];
      if (!draggedEl) return;
      const draggedRect = draggedEl.getBoundingClientRect();
      const draggedCenterY = draggedRect.top + draggedRect.height / 2;

      if (currentIndex > 0) {
        const prevChapter = list[currentIndex - 1];
        const prevEl = chapterRowRefs.current[prevChapter.id];
        if (prevEl) {
          const prevRect = prevEl.getBoundingClientRect();
          const prevCenterY = prevRect.top + prevRect.height / 2;
          if (draggedCenterY < prevCenterY) {
            const step = Math.max(1, draggedEl.offsetTop - prevEl.offsetTop);
            const nextList = [...list];
            [nextList[currentIndex], nextList[currentIndex - 1]] = [nextList[currentIndex - 1], nextList[currentIndex]];
            orderedChaptersRef.current = nextList;
            setOrderedChapters(nextList);
            active.anchorY -= step;
            active.movedOrder = true;
            setDragOffsetY(e.clientY - active.anchorY);
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate(8);
            }
            return;
          }
        }
      }

      if (currentIndex < list.length - 1) {
        const nextChapter = list[currentIndex + 1];
        const nextEl = chapterRowRefs.current[nextChapter.id];
        if (nextEl) {
          const nextRect = nextEl.getBoundingClientRect();
          const nextCenterY = nextRect.top + nextRect.height / 2;
          if (draggedCenterY > nextCenterY) {
            const step = Math.max(1, nextEl.offsetTop - draggedEl.offsetTop);
            const nextList = [...list];
            [nextList[currentIndex], nextList[currentIndex + 1]] = [nextList[currentIndex + 1], nextList[currentIndex]];
            orderedChaptersRef.current = nextList;
            setOrderedChapters(nextList);
            active.anchorY += step;
            active.movedOrder = true;
            setDragOffsetY(e.clientY - active.anchorY);
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              navigator.vibrate(8);
            }
          }
        }
      }
    };

    const handleWindowPointerEnd = () => {
      cancelPendingHold();
      const active = dragStateRef.current;
      if (!active.chapterId) return;

      const didReorder = active.movedOrder;
      dragStateRef.current = { chapterId: null, pointerId: null, anchorY: 0, movedOrder: false };
      setDraggingChapterId(null);
      setDragOffsetY(0);
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 180);

      if (didReorder) {
        const reordered = orderedChaptersRef.current.map((ch, i) => ({ ...ch, order: i + 1 }));
        orderedChaptersRef.current = reordered;
        setOrderedChapters(reordered);
        handleUpdateField('chapters', reordered);
      }
    };

    const handleWindowTouchMove = (e: TouchEvent) => {
      if (dragStateRef.current.chapterId) {
        e.preventDefault();
      }
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', handleWindowPointerEnd);
    window.addEventListener('pointercancel', handleWindowPointerEnd);
    window.addEventListener('touchmove', handleWindowTouchMove, { passive: false });

    return () => {
      cancelPendingHold();
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerEnd);
      window.removeEventListener('pointercancel', handleWindowPointerEnd);
      window.removeEventListener('touchmove', handleWindowTouchMove);
    };
  }, [cancelPendingHold, handleUpdateField]);

  const handleChapterPointerDown = (e: React.PointerEvent<HTMLDivElement>, chapterId: string) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, [role="menuitem"], [data-no-drag="true"]')) return;

    cancelPendingHold();
    const { clientX, clientY, pointerId } = e;
    pendingHoldRef.current = { chapterId, pointerId, startX: clientX, startY: clientY };

    holdTimerRef.current = setTimeout(() => {
      pendingHoldRef.current = null;
      holdTimerRef.current = null;
      suppressClickRef.current = true;
      dragStateRef.current = {
        chapterId,
        pointerId,
        anchorY: clientY,
        movedOrder: false,
      };
      setDraggingChapterId(chapterId);
      setDragOffsetY(0);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(14);
      }
    }, 260);
  };

  const handleCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.[0] || !story) return;
    const file = e.target.files[0];

    setIsUploading(true);
    try {
        const secureUrl = await uploadToCloudinary(file, 'image');
        await handleUpdateField('coverImageUrl', secureUrl);
        toast({ title: "Cover Updated!" });
    } catch {
        toast({ title: "Upload Failed", variant: "destructive" });
    } finally {
        setIsUploading(false);
    }
  };

  const handleAddTag = () => {
    const trimmedTag = tagInput.trim().toLowerCase();
    if (trimmedTag && !tags.includes(trimmedTag) && tags.length < 10) {
        const newTags = [...tags, trimmedTag];
        setTags(newTags);
        handleUpdateField('tags', newTags);
        setTagInput('');
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const newTags = tags.filter(t => t !== tagToRemove);
    setTags(newTags);
    handleUpdateField('tags', newTags);
  };

  const handleAddChapter = async () => {
      if (!story) return;
      
      const newChapterId = `chapter-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const newChapter: Chapter = {
        id: newChapterId,
        title: 'Untitled Part',
        content: '<p>Start writing your story here...</p>',
        order: story.chapters.length + 1,
        status: 'Draft',
        accessType: 'public',
        wordCount: 0,
        votes: 0,
        voterIds: [],
        tags: [],
        views: 0,
        commentsCount: 0
      };

      const storyRef = doc(db, 'stories', story.id);
      
      try {
        await updateDoc(storyRef, {
            chapters: arrayUnion(newChapter),
            lastUpdated: serverTimestamp()
        });
        router.push(`/write/edit?storyId=${story.id}&chapterId=${newChapterId}`);
      } catch (error) {
        toast({ title: "Error creating part", variant: "destructive" });
      }
  };

  const handleDeleteChapter = async (chapterId: string) => {
      if (!story) return;
      const updatedChapters = story.chapters.filter(ch => ch.id !== chapterId);
      await updateDoc(doc(db, 'stories', story.id), { chapters: updatedChapters, lastUpdated: serverTimestamp() });
      toast({ title: "Part deleted" });
  };

  const handleDeleteStory = async () => {
      if (!story) return;
      await deleteDoc(doc(db, 'stories', story.id));
      toast({ title: "Manuscript Erased" });
      router.push('/write');
  };

  const handleAddCollaborator = async () => {
      if (!story || !collaboratorUsername.trim()) return;
      setIsProcessingCollaboration(true);
      const q = query(collection(db, 'users'), where('username', '==', collaboratorUsername.trim().toLowerCase()), limit(1));
      const snap = await getDocs(q);
      if (!snap.empty) {
          const collabUser = snap.docs[0].data() as AppUser;
          const collabSummary: UserSummary = { id: collabUser.id, username: collabUser.username, avatarUrl: collabUser.avatarUrl, displayName: collabUser.displayName };
          
          if (story.collaboratorIds?.includes(collabUser.id)) {
              toast({ title: "User already a teammate" });
          } else {
              await updateDoc(doc(db, 'stories', story.id), {
                  collaborators: arrayUnion(collabSummary),
                  collaboratorIds: arrayUnion(collabUser.id)
              });
              setCollaboratorUsername('');
              toast({ title: "Teammate added!" });
          }
      } else {
          toast({ title: "User not found", variant: "destructive" });
      }
      setIsProcessingCollaboration(false);
  };

  if (isLoading || authLoading) {
    return (
      <div className="flex justify-center items-center min-h-[calc(100vh-12rem)]">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  if (!user || !canWriteStories(user)) {
    return (
      <div className="max-w-lg mx-auto py-20 px-4 text-center space-y-6">
        <div className="bg-primary/10 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto text-primary">
          <Lock className="h-8 w-8" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold text-primary">Account Tier: {getAccountRoleLabel(user)}</p>
          <h1 className="text-2xl font-headline font-bold text-foreground">Writer Access Required</h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {user
              ? 'Reader accounts cannot create or edit manuscripts until approved as a Writer by the platform owner.'
              : 'Please sign in with an approved Writer account to manage story manuscripts.'}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          {user ? (
            <Link href={`/profile/${user.id}?tab=works`}>
              <Button className="min-h-[44px] rounded-xl px-6 font-semibold">Apply for Writer Access</Button>
            </Link>
          ) : (
            <Link href="/auth/signin">
              <Button className="min-h-[44px] rounded-xl px-6 font-semibold">Sign In</Button>
            </Link>
          )}
          <Link href="/">
            <Button variant="outline" className="min-h-[44px] rounded-xl px-6 font-semibold">Return Home</Button>
          </Link>
        </div>
      </div>
    );
  }

  if (!story) {
    return (
      <div className="flex justify-center items-center min-h-[calc(100vh-12rem)]">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  const isOwner = user?.id === story.author?.id;

  return (
    <div className="w-full min-w-0 max-w-5xl xl:max-w-6xl mx-auto p-3.5 sm:p-4 lg:px-8 space-y-8 sm:space-y-10 pb-28 md:pb-14">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="space-y-1 min-w-0">
              <Button variant="ghost" size="sm" onClick={() => router.push('/')} className="mb-2 -ml-2 text-muted-foreground hover:text-foreground">
                  <ArrowLeft className="mr-2 h-4 w-4" /> Back to Home
              </Button>
              <h1 className="text-2xl sm:text-3xl md:text-5xl font-headline font-bold break-words">{title || 'Untitled Manuscript'}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest px-3.5 py-2 rounded-full border border-border bg-card text-foreground shadow-sm">
                  <Eye className="h-3 w-3 text-primary" />
                  <span>{formatCompactNumber(story.views || 0)} Reads</span>
              </div>
              <div className={cn(
                  "flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest px-4 py-2 rounded-full border shadow-sm",
                  saveStatus === 'Saved' ? 'bg-green-500/10 text-green-600 border-green-500/20' : 'bg-yellow-500/10 text-yellow-600 border-yellow-500/20'
              )}>
                  {saveStatus === 'Saving...' ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle className="h-3 w-3" />}
                  {saveStatus}
              </div>
          </div>
      </header>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)} className="w-full min-w-0">
          <TabsList className="inline-flex flex-nowrap items-center justify-between sm:justify-start w-full sm:w-fit max-w-full gap-0.5 sm:gap-1.5 h-auto p-1 sm:p-1.5 mb-8 rounded-full bg-white/55 dark:bg-white/[0.06] backdrop-blur-xl backdrop-saturate-150 border border-white/60 dark:border-white/[0.14] shadow-[0_8px_28px_-6px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-[0_10px_30px_-6px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.12)]">
              <TabsTrigger
                value="canvas"
                className="group flex-1 sm:flex-initial shrink-0 inline-flex items-center justify-center gap-1 sm:gap-2 h-9 sm:h-10 px-1.5 sm:px-4 md:px-5 rounded-full text-[11px] sm:text-sm font-semibold tracking-tight sm:tracking-normal whitespace-nowrap text-foreground/70 hover:text-foreground hover:bg-white/40 dark:hover:bg-white/[0.08] border border-transparent transition-all duration-200 data-[state=active]:bg-white/90 dark:data-[state=active]:bg-white/[0.16] data-[state=active]:text-foreground data-[state=active]:border-white/80 dark:data-[state=active]:border-white/25 data-[state=active]:backdrop-blur-md data-[state=active]:shadow-[0_4px_14px_-2px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.95)] dark:data-[state=active]:shadow-[0_4px_16px_-2px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.22)]"
              >
                <BookOpen className="h-3 w-3 sm:h-4 sm:w-4 shrink-0 text-foreground/60 group-data-[state=active]:text-primary transition-colors" />
                <span>Manuscript</span>
              </TabsTrigger>
              <TabsTrigger
                value="chapters"
                className="group flex-1 sm:flex-initial shrink-0 inline-flex items-center justify-center gap-1 sm:gap-2 h-9 sm:h-10 px-1.5 sm:px-4 md:px-5 rounded-full text-[11px] sm:text-sm font-semibold tracking-tight sm:tracking-normal whitespace-nowrap text-foreground/70 hover:text-foreground hover:bg-white/40 dark:hover:bg-white/[0.08] border border-transparent transition-all duration-200 data-[state=active]:bg-white/90 dark:data-[state=active]:bg-white/[0.16] data-[state=active]:text-foreground data-[state=active]:border-white/80 dark:data-[state=active]:border-white/25 data-[state=active]:backdrop-blur-md data-[state=active]:shadow-[0_4px_14px_-2px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.95)] dark:data-[state=active]:shadow-[0_4px_16px_-2px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.22)]"
              >
                <BookMarked className="h-3 w-3 sm:h-4 sm:w-4 shrink-0 text-foreground/60 group-data-[state=active]:text-primary transition-colors" />
                <span>Parts</span>
                <span className="inline-flex items-center justify-center min-w-[16px] sm:min-w-[20px] h-4 sm:h-5 px-1 sm:px-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.1] border border-black/[0.05] dark:border-white/[0.1] text-[10px] sm:text-[11px] font-bold text-foreground/70 group-data-[state=active]:bg-primary/15 group-data-[state=active]:border-primary/25 group-data-[state=active]:text-primary tabular-nums transition-colors">
                  {story.chapters?.length || 0}
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="advanced"
                className="group flex-1 sm:flex-initial shrink-0 inline-flex items-center justify-center gap-1 sm:gap-2 h-9 sm:h-10 px-1.5 sm:px-4 md:px-5 rounded-full text-[11px] sm:text-sm font-semibold tracking-tight sm:tracking-normal whitespace-nowrap text-foreground/70 hover:text-foreground hover:bg-white/40 dark:hover:bg-white/[0.08] border border-transparent transition-all duration-200 data-[state=active]:bg-white/90 dark:data-[state=active]:bg-white/[0.16] data-[state=active]:text-foreground data-[state=active]:border-white/80 dark:data-[state=active]:border-white/25 data-[state=active]:backdrop-blur-md data-[state=active]:shadow-[0_4px_14px_-2px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.95)] dark:data-[state=active]:shadow-[0_4px_16px_-2px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.22)]"
              >
                <Settings className="h-3 w-3 sm:h-4 sm:w-4 shrink-0 text-foreground/60 group-data-[state=active]:text-primary transition-colors" />
                <span>Settings</span>
              </TabsTrigger>
              <TabsTrigger
                value="team"
                className="group flex-1 sm:flex-initial shrink-0 inline-flex items-center justify-center gap-1 sm:gap-2 h-9 sm:h-10 px-1.5 sm:px-4 md:px-5 rounded-full text-[11px] sm:text-sm font-semibold tracking-tight sm:tracking-normal whitespace-nowrap text-foreground/70 hover:text-foreground hover:bg-white/40 dark:hover:bg-white/[0.08] border border-transparent transition-all duration-200 data-[state=active]:bg-white/90 dark:data-[state=active]:bg-white/[0.16] data-[state=active]:text-foreground data-[state=active]:border-white/80 dark:data-[state=active]:border-white/25 data-[state=active]:backdrop-blur-md data-[state=active]:shadow-[0_4px_14px_-2px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.95)] dark:data-[state=active]:shadow-[0_4px_16px_-2px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.22)]"
              >
                <Users className="h-3 w-3 sm:h-4 sm:w-4 shrink-0 text-foreground/60 group-data-[state=active]:text-primary transition-colors" />
                <span>Team</span>
                <span className="inline-flex items-center justify-center min-w-[16px] sm:min-w-[20px] h-4 sm:h-5 px-1 sm:px-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.1] border border-black/[0.05] dark:border-white/[0.1] text-[10px] sm:text-[11px] font-bold text-foreground/70 group-data-[state=active]:bg-primary/15 group-data-[state=active]:border-primary/25 group-data-[state=active]:text-primary tabular-nums transition-colors">
                  {(story.collaboratorIds?.length || 0) + 1}
                </span>
              </TabsTrigger>
          </TabsList>

          <TabsContent value="canvas" className="animate-in fade-in slide-in-from-bottom-2 duration-500">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
                  <div className="lg:col-span-4 space-y-6">
                      <Card className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
                          <CardHeader className="pb-3 border-b border-border/50 bg-muted/20">
                              <CardTitle className="text-sm font-headline font-bold uppercase tracking-wider text-muted-foreground">Cover Art</CardTitle>
                          </CardHeader>
                          <CardContent className="p-5 space-y-4">
                              <div
                                className="relative aspect-[2/3] max-w-[240px] mx-auto rounded-2xl overflow-hidden border-2 border-dashed border-border/70 group cursor-pointer bg-muted/30 hover:bg-muted/50 hover:border-primary/40 transition-all shadow-inner"
                                onClick={() => fileInputRef.current?.click()}
                              >
                                  {story.coverImageUrl ? (
                                      <>
                                        <BookCoverImage
                                          src={story.coverImageUrl}
                                          alt={story.title || 'Cover'}
                                          priority
                                          imgClassName="group-hover:scale-[1.03]"
                                        />
                                        <div className="absolute inset-0 z-20 bg-black/45 flex flex-col items-center justify-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <UploadCloud className="text-white h-8 w-8" />
                                            <span className="text-[11px] font-semibold text-white">Replace Cover</span>
                                        </div>
                                      </>
                                  ) : (
                                      <div className="flex flex-col items-center justify-center h-full gap-2.5 p-6 text-center">
                                          <div className="h-12 w-12 rounded-2xl bg-background/80 border border-border/60 flex items-center justify-center shadow-sm">
                                              <UploadCloud className="h-6 w-6 text-muted-foreground" />
                                          </div>
                                          <div>
                                              <p className="text-xs font-semibold text-foreground">Upload Cover</p>
                                              <p className="text-[11px] text-muted-foreground mt-0.5">2:3 portrait recommended</p>
                                          </div>
                                      </div>
                                  )}
                                  {isUploading && (
                                      <div className="absolute inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-10">
                                          <Loader2 className="h-8 w-8 animate-spin text-primary" />
                                      </div>
                                  )}
                              </div>
                              <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleCoverUpload} />
                              <Button variant="outline" size="sm" className="w-full rounded-xl h-10 font-semibold" onClick={() => fileInputRef.current?.click()} disabled={isUploading}>
                                  <UploadCloud className="h-4 w-4 mr-2" />
                                  {story.coverImageUrl ? 'Change Cover' : 'Choose Image'}
                              </Button>
                          </CardContent>
                      </Card>

                      <div className="w-full">
                          <StoryCompendium
                            storyId={story.id}
                            initialNotes={story.notes}
                            compendium={story.compendium}
                          />
                      </div>
                  </div>

                  <Card className="lg:col-span-8 rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
                      <CardHeader className="pb-4 border-b border-border/50 bg-muted/20">
                          <CardTitle className="font-headline text-xl">Story Details</CardTitle>
                          <CardDescription>Title, genre, synopsis, and discovery tags for your manuscript.</CardDescription>
                      </CardHeader>
                      <CardContent className="p-5 sm:p-7 space-y-6">
                          <div className="space-y-2">
                              <Label htmlFor="storyTitle" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Story Title</Label>
                              <Input
                                id="storyTitle"
                                value={title}
                                onFocus={() => { focusedFieldRef.current = 'title'; }}
                                onChange={e => setTitle(e.target.value)}
                                onBlur={() => {
                                  focusedFieldRef.current = null;
                                  handleUpdateField('title', title.trim() || 'Untitled Manuscript');
                                }}
                                placeholder="Enter your story title..."
                                className="h-12 text-lg sm:text-xl font-headline font-bold rounded-xl bg-muted/30 border border-border/70 focus-visible:ring-primary/30"
                              />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div className="space-y-2">
                                  <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Category</Label>
                                  <Select value={genre} onValueChange={(v) => { setGenre(v); handleUpdateField('genre', v); }}>
                                      <SelectTrigger className="h-11 rounded-xl bg-muted/30 border border-border/70">
                                          <SelectValue placeholder="Select category..." />
                                      </SelectTrigger>
                                      <SelectContent>
                                          {GENRES.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}
                                      </SelectContent>
                                  </Select>
                              </div>
                              <div className="space-y-2">
                                  <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Language</Label>
                                  <Select value={language} onValueChange={(v) => { setLanguage(v); handleUpdateField('language', v); }}>
                                      <SelectTrigger className="h-11 rounded-xl bg-muted/30 border border-border/70">
                                          <SelectValue placeholder="Language..." />
                                      </SelectTrigger>
                                      <SelectContent>
                                          {LANGUAGES.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}
                                      </SelectContent>
                                  </Select>
                              </div>
                          </div>

                          <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                  <Label htmlFor="summary" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Summary</Label>
                                  <span className="text-[11px] text-muted-foreground tabular-nums">{summary.trim() ? `${summary.trim().split(/\s+/).length} words` : 'Optional'}</span>
                              </div>
                              <Textarea
                                id="summary"
                                value={summary}
                                onFocus={() => { focusedFieldRef.current = 'summary'; }}
                                onChange={e => setSummary(e.target.value)}
                                onBlur={() => {
                                  focusedFieldRef.current = null;
                                  handleUpdateField('summary', summary);
                                }}
                                placeholder="Write a compelling synopsis that draws readers into your world..."
                                rows={7}
                                className="rounded-xl bg-muted/30 border border-border/70 resize-y text-sm sm:text-base p-4 leading-relaxed focus-visible:ring-primary/30"
                              />
                          </div>

                          <BookSeriesManager
                            story={story}
                            author={
                              user
                                ? {
                                    id: user.id,
                                    username: user.username,
                                    displayName: user.displayName || user.username,
                                    avatarUrl: user.avatarUrl,
                                  }
                                : story.author
                            }
                            authorStoriesList={authorStoriesList}
                            seriesName={seriesName}
                            seriesOrder={seriesOrder}
                            seriesLabel={seriesLabel}
                            onSeriesNameChange={setSeriesName}
                            onSeriesOrderChange={setSeriesOrder}
                            onSeriesLabelChange={setSeriesLabel}
                            onFieldFocus={(field) => {
                              focusedFieldRef.current = field;
                            }}
                            onUpdateField={handleUpdateField}
                            onStoriesMutated={setAuthorStoriesList}
                          />

                          <div className="space-y-3 pt-2 border-t border-border/50">
                              <div className="flex justify-between items-center">
                                  <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Thematic Tags ({tags.length}/10)</Label>
                                  {tags.length >= 10 && <span className="text-[10px] text-amber-600 font-bold uppercase">Limit Reached</span>}
                              </div>
                              {tags.length > 0 && (
                                  <div className="flex flex-wrap gap-2">
                                      {tags.map(tag => (
                                          <Badge key={tag} variant="secondary" className="bg-primary/10 text-primary border border-primary/20 gap-1.5 rounded-full px-3 py-1 font-semibold text-xs">
                                              #{tag}
                                              <button
                                                type="button"
                                                onClick={() => handleRemoveTag(tag)}
                                                className="hover:text-destructive transition-colors"
                                                aria-label={`Remove tag ${tag}`}
                                              >
                                                  <X className="h-3.5 w-3.5" />
                                              </button>
                                          </Badge>
                                      ))}
                                  </div>
                              )}
                              <div className="flex gap-2">
                                  <Input
                                    placeholder="Add thematic tags (e.g., slow-burn, mystery)..."
                                    value={tagInput}
                                    onChange={e => setTagInput(e.target.value)}
                                    onKeyDown={e => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleAddTag();
                                      }
                                    }}
                                    className="h-11 rounded-xl bg-muted/30 border border-border/70 text-sm"
                                    disabled={tags.length >= 10}
                                  />
                                  <Button type="button" variant="secondary" onClick={handleAddTag} disabled={!tagInput.trim() || tags.length >= 10} className="rounded-xl h-11 px-5 font-semibold">Add</Button>
                              </div>
                          </div>
                      </CardContent>
                  </Card>
              </div>
          </TabsContent>

          <TabsContent value="chapters" className="animate-in fade-in slide-in-from-bottom-2 duration-500 space-y-6">
              {supportRequests.some((r) => r.status === 'pending') && (
                <Card className="rounded-3xl border border-primary/35 bg-primary/5 shadow-sm overflow-hidden">
                  <CardHeader className="p-4 sm:p-5 border-b border-primary/15 bg-primary/10">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="font-headline text-base sm:text-lg flex items-center gap-2">
                        <HeartHandshake className="h-5 w-5 text-primary" />
                        Pending Special Access Support Requests ({supportRequests.filter((r) => r.status === 'pending').length})
                      </CardTitle>
                      <Link href="/settings/profile#support-donations" className="text-xs font-semibold text-primary hover:underline">
                        Manage Wallet / QR Links
                      </Link>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 sm:p-5 space-y-3">
                    {supportRequests
                      .filter((r) => r.status === 'pending')
                      .map((req) => {
                        const safeReceipt = sanitizeSupportUrl(req.receiptImageUrl);
                        return (
                          <div
                            key={req.id}
                            className="p-3.5 rounded-2xl bg-card border border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="space-y-1 min-w-0">
                              <p className="text-sm font-bold text-foreground truncate">
                                @{req.reader.username} • Part {req.chapterOrder}: {req.chapterTitle}
                              </p>
                              <p className="text-xs text-muted-foreground tabular-nums">
                                {req.channelLabel} • {req.amountText || 'In-kind gift'} • Ref: <span className="font-semibold text-foreground">{req.referenceCode}</span>
                              </p>
                              {req.note && <p className="text-xs text-muted-foreground italic">“{req.note}”</p>}
                              {safeReceipt && (
                                <a
                                  href={safeReceipt}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                                >
                                  View Receipt <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={reviewingRequestId === req.id}
                                onClick={() => handleReviewSupportRequest(req, 'declined')}
                                className="min-h-[40px] rounded-xl px-3.5 text-xs font-semibold"
                              >
                                Decline
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                disabled={reviewingRequestId === req.id}
                                onClick={() => handleReviewSupportRequest(req, 'approved')}
                                className="min-h-[40px] rounded-xl px-4 text-xs font-semibold gap-1.5"
                              >
                                {reviewingRequestId === req.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                                Approve &amp; Unlock
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                  </CardContent>
                </Card>
              )}

              <Card className="rounded-3xl border border-border/70 shadow-sm overflow-hidden bg-card">
                  <CardHeader className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-border/60 bg-muted/25 p-5 sm:p-6 gap-4">
                      <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                              <CardTitle className="font-headline text-xl">Parts &amp; Chapters</CardTitle>
                              <Badge variant="outline" className="rounded-full text-[11px] font-semibold">
                                  {story.chapters.filter(c => c.status === 'Published').length} Published
                              </Badge>
                              <Badge variant="outline" className="rounded-full text-[11px] font-semibold text-muted-foreground">
                                  {story.chapters.filter(c => c.status !== 'Published').length} Drafts
                              </Badge>
                          </div>
                          <CardDescription>
                              {story.chapters.length} {story.chapters.length === 1 ? 'part' : 'parts'} total • Tap and hold any part to lift and drag to reorder
                          </CardDescription>
                      </div>
                      <Button onClick={handleAddChapter} className="rounded-full shadow-md shadow-primary/15 gap-2 w-full sm:w-auto px-6 h-10 font-semibold">
                          <Plus className="h-4 w-4" />
                          New Part
                      </Button>
                  </CardHeader>
                  <CardContent className="p-0">
                      {orderedChapters.length > 0 ? (
                        <div className="divide-y divide-border/50 relative">
                            {orderedChapters.map((ch, index) => {
                                const isDragging = draggingChapterId === ch.id;
                                const publishedDate = ch.status === 'Published'
                                  ? formatNumericDate(ch.publishedAt || (ch as any).createdAt || story.lastUpdated)
                                  : null;

                                return (
                                <div
                                    key={ch.id}
                                    ref={(el) => {
                                      chapterRowRefs.current[ch.id] = el;
                                    }}
                                    onPointerDown={(e) => handleChapterPointerDown(e, ch.id)}
                                    onContextMenu={(e) => {
                                      if (draggingChapterId || holdTimerRef.current) e.preventDefault();
                                    }}
                                    style={isDragging ? { transform: `translate3d(0, ${dragOffsetY}px, 0) scale(1.02)` } : undefined}
                                    className={cn(
                                        "p-4 sm:px-6 sm:py-4 flex items-center justify-between gap-3 select-none touch-pan-y cursor-grab",
                                        isDragging
                                            ? "relative z-30 rounded-2xl bg-card/95 backdrop-blur-md shadow-[0_20px_44px_-8px_rgba(15,23,42,0.28)] dark:shadow-[0_22px_48px_-8px_rgba(0,0,0,0.75)] ring-2 ring-primary/50 border border-primary/40 cursor-grabbing touch-none transition-shadow duration-150"
                                            : "hover:bg-muted/30 transition-[background-color,transform] duration-150 group"
                                    )}
                                >
                                    <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                                        <div className="flex items-center gap-2 shrink-0">
                                            <GripVertical className={cn(
                                                "h-4 w-4 transition-colors",
                                                isDragging ? "text-primary" : "text-muted-foreground/50 group-hover:text-muted-foreground"
                                            )} />
                                            <div className={cn(
                                                "h-10 w-10 rounded-2xl border flex items-center justify-center text-sm font-bold transition-colors shrink-0 tabular-nums",
                                                isDragging
                                                    ? "bg-primary text-primary-foreground border-primary"
                                                    : "bg-muted/70 border-border/60 text-foreground/80 group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary"
                                            )}>
                                                {index + 1}
                                            </div>
                                        </div>

                                        <div className="min-w-0 flex-1 space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Link
                                                  href={`/write/edit?storyId=${story.id}&chapterId=${ch.id}`}
                                                  draggable={false}
                                                  onClick={(e) => {
                                                    if (suppressClickRef.current) e.preventDefault();
                                                  }}
                                                  className="font-semibold text-sm sm:text-base text-foreground hover:text-primary transition-colors truncate"
                                                >
                                                    {ch.title || 'Untitled Part'}
                                                </Link>
                                                <span className={cn(
                                                    "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border",
                                                    ch.status === 'Published'
                                                      ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                                                      : "bg-amber-500/10 text-amber-600 border-amber-500/20"
                                                )}>
                                                    {ch.status}
                                                </span>
                                                {ch.accessType === 'exclusive' && (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-yellow-500/10 text-yellow-600 border border-yellow-500/20">
                                                        <Lock className="h-2.5 w-2.5" /> Exclusive
                                                    </span>
                                                )}
                                                {ch.scheduledAt && (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary border border-primary/20">
                                                        <Timer className="h-2.5 w-2.5" /> {formatDate(ch.scheduledAt)}
                                                    </span>
                                                )}
                                            </div>

                                            {ch.status === 'Published' && (
                                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground pt-0.5">
                                                    <span className="inline-flex items-center gap-1 tabular-nums"><Eye className="h-3.5 w-3.5 text-primary/70" /> {formatCompactNumber(getMergedChapterViews(ch.views, liveChapterStats[ch.id]?.views))} reads</span>
                                                    <span className="inline-flex items-center gap-1 tabular-nums"><Star className="h-3.5 w-3.5 text-amber-500/80" /> {formatCompactNumber(getMergedChapterVotes(ch.votes, liveChapterStats[ch.id]?.votes))}</span>
                                                    <span className="inline-flex items-center gap-1 tabular-nums"><MessageSquare className="h-3.5 w-3.5" /> {formatCompactNumber(ch.commentsCount || 0)}</span>
                                                </div>
                                            )}

                                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                                <span className="tabular-nums font-medium">{(ch.wordCount || 0).toLocaleString()} words</span>
                                                {publishedDate && (
                                                    <span className="inline-flex items-center gap-1 tabular-nums">
                                                        <Calendar className="h-3 w-3 text-muted-foreground/70" />
                                                        <span>{publishedDate}</span>
                                                    </span>
                                                )}
                                                {ch.accessType === 'exclusive' && (
                                                    <span className="inline-flex items-center gap-1 text-yellow-600"><Users className="h-3.5 w-3.5" /> {ch.invitedUserIds?.length || 0} invited</span>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1 shrink-0" data-no-drag="true">
                                        <Link href={`/write/edit?storyId=${story.id}&chapterId=${ch.id}`} passHref draggable={false}>
                                            <Button variant="outline" size="sm" className="h-8 rounded-full px-3 gap-1.5 text-xs font-semibold border-border/70 hover:border-primary/40 hover:text-primary">
                                                <Edit className="h-3.5 w-3.5" />
                                                <span className="hidden sm:inline">Edit</span>
                                            </Button>
                                        </Link>

                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full hover:bg-muted" aria-label="Part options">
                                                    <EllipsisVertical className="h-4 w-4" />
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end" className="w-48 rounded-2xl">
                                                <Dialog>
                                                    <DialogTrigger asChild>
                                                        <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="gap-2">
                                                            <Calendar className="h-4 w-4" /> Schedule Release
                                                        </DropdownMenuItem>
                                                    </DialogTrigger>
                                                    <ChapterSchedulingDialog storyId={story.id} chapter={ch} onUpdate={(u) => handleUpdateChapter(ch.id, u)} />
                                                </Dialog>

                                                <Dialog>
                                                    <DialogTrigger asChild>
                                                        <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="gap-2">
                                                            <Lock className="h-4 w-4" /> Special Access
                                                        </DropdownMenuItem>
                                                    </DialogTrigger>
                                                    <ChapterAccessDialog
                                                        storyId={story.id}
                                                        storyTitle={story.title}
                                                        chapter={ch}
                                                        requests={supportRequests}
                                                        onReviewRequest={handleReviewSupportRequest}
                                                        hasAuthorSupportSetup={hasConfiguredAuthorSupport(user.supportSettings)}
                                                        onUpdate={(u) => handleUpdateChapter(ch.id, u)}
                                                    />
                                                </Dialog>

                                                <AlertDialog>
                                                    <AlertDialogTrigger asChild>
                                                        <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="text-destructive focus:bg-destructive/10 focus:text-destructive gap-2">
                                                            <Trash2 className="h-4 w-4" /> Delete Part
                                                        </DropdownMenuItem>
                                                    </AlertDialogTrigger>
                                                    <AlertDialogContent className="rounded-3xl">
                                                        <AlertDialogHeader>
                                                            <AlertDialogTitle>Delete this part?</AlertDialogTitle>
                                                            <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
                                                        </AlertDialogHeader>
                                                        <AlertDialogFooter>
                                                            <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
                                                            <AlertDialogAction onClick={() => handleDeleteChapter(ch.id)} className="bg-destructive hover:bg-destructive/90 rounded-full px-6">Delete</AlertDialogAction>
                                                        </AlertDialogFooter>
                                                    </AlertDialogContent>
                                                </AlertDialog>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </div>
                                </div>
                                );
                            })}
                        </div>
                      ) : (
                          <div className="py-20 px-6 text-center space-y-4">
                              <div className="h-14 w-14 rounded-2xl bg-muted/50 border border-border/60 flex items-center justify-center mx-auto">
                                  <BookOpen className="h-7 w-7 text-muted-foreground/50" />
                              </div>
                              <div className="space-y-1">
                                  <h3 className="font-headline text-lg font-bold">No parts yet</h3>
                                  <p className="text-sm text-muted-foreground">Start writing your first chapter to bring this manuscript to life.</p>
                              </div>
                              <Button onClick={handleAddChapter} className="rounded-full px-7 gap-2">
                                  <Plus className="h-4 w-4" /> Add First Part
                              </Button>
                          </div>
                      )}
                  </CardContent>
              </Card>
          </TabsContent>

          <TabsContent value="advanced" className="animate-in fade-in duration-500 space-y-6">
              <div className="grid md:grid-cols-2 gap-6 items-start">
                  <div className="space-y-6">
                    <Card className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
                        <CardHeader className="pb-4 border-b border-border/50 bg-muted/20">
                            <CardTitle className="text-lg font-headline flex items-center gap-2"><Globe className="h-5 w-5 text-primary" /> Visibility &amp; Status</CardTitle>
                            <CardDescription>Choose who can discover and read your manuscript.</CardDescription>
                        </CardHeader>
                        <CardContent className="p-5 sm:p-6 space-y-5">
                            <RadioGroup
                                value={visibility}
                                onValueChange={async (v) => {
                                    const nextVisibility = v as 'Public' | 'Private' | 'Unlisted';
                                    const wasPrivate = visibility !== 'Public';
                                    setVisibility(nextVisibility);
                                    if (!story || !user || !db) return;
                                    const nextStatus = nextVisibility === 'Public' && story.status === 'Draft' ? 'Ongoing' : story.status;
                                    await updateDoc(doc(db, 'stories', story.id), {
                                        visibility: nextVisibility,
                                        status: nextStatus,
                                        lastUpdated: serverTimestamp(),
                                    });
                                    setSaveStatus('Saved');
                                    if (nextVisibility === 'Public' && wasPrivate) {
                                        const { notifyFollowersOnPublish } = await import('@/lib/notifyFollowers');
                                        const count = await notifyFollowersOnPublish({
                                            author: {
                                                id: story.author?.id || user.id,
                                                username: story.author?.username || user.username,
                                                displayName: story.author?.displayName || user.displayName,
                                                avatarUrl: story.author?.avatarUrl || user.avatarUrl,
                                            },
                                            storyId: story.id,
                                            storyTitle: title || story.title,
                                            kind: 'book_published',
                                        });
                                        toast({
                                            title: 'Book Published Live',
                                            description: count > 0 ? `Notified ${count} reader${count === 1 ? '' : 's'} in your Circle in real time.` : 'Your book is now discoverable publicly.',
                                        });
                                    }
                                }}
                                className="space-y-2.5"
                            >
                                <label
                                  htmlFor="pub"
                                  className={cn(
                                    "flex items-center gap-3.5 p-3.5 rounded-2xl border cursor-pointer transition-all",
                                    visibility === 'Public'
                                      ? "border-primary/50 bg-primary/5 ring-1 ring-primary/20"
                                      : "border-border/60 hover:bg-muted/40"
                                  )}
                                >
                                    <RadioGroupItem value="Public" id="pub" />
                                    <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                                        <Globe className="h-4 w-4" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <span className="font-bold text-sm block">Public</span>
                                        <span className="text-xs text-muted-foreground block">Everyone can read &amp; your Circle gets notified</span>
                                    </div>
                                </label>

                                <label
                                  htmlFor="unl"
                                  className={cn(
                                    "flex items-center gap-3.5 p-3.5 rounded-2xl border cursor-pointer transition-all",
                                    visibility === 'Unlisted'
                                      ? "border-primary/50 bg-primary/5 ring-1 ring-primary/20"
                                      : "border-border/60 hover:bg-muted/40"
                                  )}
                                >
                                    <RadioGroupItem value="Unlisted" id="unl" />
                                    <div className="h-9 w-9 rounded-xl bg-muted text-foreground/70 flex items-center justify-center shrink-0">
                                        <Eye className="h-4 w-4" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <span className="font-bold text-sm block">Unlisted</span>
                                        <span className="text-xs text-muted-foreground block">Only people with the direct link can open it</span>
                                    </div>
                                </label>

                                <label
                                  htmlFor="pri"
                                  className={cn(
                                    "flex items-center gap-3.5 p-3.5 rounded-2xl border cursor-pointer transition-all",
                                    visibility === 'Private'
                                      ? "border-primary/50 bg-primary/5 ring-1 ring-primary/20"
                                      : "border-border/60 hover:bg-muted/40"
                                  )}
                                >
                                    <RadioGroupItem value="Private" id="pri" />
                                    <div className="h-9 w-9 rounded-xl bg-muted text-foreground/70 flex items-center justify-center shrink-0">
                                        <Lock className="h-4 w-4" />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <span className="font-bold text-sm block">Private</span>
                                        <span className="text-xs text-muted-foreground block">Visible only to you and your teammates</span>
                                    </div>
                                </label>
                            </RadioGroup>

                            <div className="space-y-2 pt-4 border-t border-border/50">
                                <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Book Status</Label>
                                <Select
                                    value={story.status || 'Draft'}
                                    onValueChange={(val) => handleUpdateField('status', val)}
                                >
                                    <SelectTrigger className="h-11 rounded-xl bg-muted/30 border border-border/70">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="Draft">Draft (Hidden from feeds)</SelectItem>
                                        <SelectItem value="Ongoing">Ongoing (Published)</SelectItem>
                                        <SelectItem value="Completed">Completed (Published)</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
                        <CardHeader className="pb-4 border-b border-border/50 bg-muted/20">
                            <CardTitle className="text-lg font-headline flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-amber-500" /> Content Rating</CardTitle>
                        </CardHeader>
                        <CardContent className="p-5 sm:p-6">
                            <div className="flex items-center justify-between gap-4 p-4 bg-muted/30 border border-border/60 rounded-2xl">
                                <div className="space-y-0.5">
                                    <Label className="text-sm font-bold block">Mature Content (18+)</Label>
                                    <p className="text-xs text-muted-foreground">Marks this book for adult readers only</p>
                                </div>
                                <Switch
                                    checked={isMature}
                                    onCheckedChange={(v) => { setIsMature(v); handleUpdateField('isMature', v); }}
                                />
                            </div>
                        </CardContent>
                    </Card>
                  </div>

                  <div className="space-y-6">
                    <Card className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
                        <CardHeader className="pb-4 border-b border-border/50 bg-muted/20">
                            <CardTitle className="text-lg font-headline flex items-center gap-2"><AlertCircle className="h-5 w-5 text-primary" /> Reader Disclaimer</CardTitle>
                            <CardDescription>Shown automatically before readers open your story or first chapter. Updating this text prompts readers to review the new note.</CardDescription>
                        </CardHeader>
                        <CardContent className="p-5 sm:p-6 space-y-3">
                            <Textarea
                                value={disclaimer}
                                onFocus={() => { focusedFieldRef.current = 'disclaimer'; }}
                                onChange={e => {
                                  setDisclaimer(e.target.value);
                                  setDisclaimerDirty(true);
                                }}
                                onBlur={() => {
                                  focusedFieldRef.current = null;
                                  if (disclaimerDirty) {
                                    handleUpdateField('disclaimer', disclaimer.trim());
                                  }
                                }}
                                placeholder="E.g. Content note: Includes intense themes, strong language, or sensitive subjects..."
                                className="rounded-xl bg-muted/30 border border-border/70 resize-none text-sm h-36 p-3.5"
                            />
                            <div className="flex items-center justify-between gap-2 pt-1">
                                <span className={cn("text-xs font-medium", disclaimerDirty ? "text-amber-600" : "text-muted-foreground")}>
                                    {disclaimerDirty ? 'Unsaved changes' : disclaimer.trim() ? 'Active in reading mode' : 'No disclaimer set'}
                                </span>
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => handleUpdateField('disclaimer', disclaimer.trim())}
                                  disabled={saveStatus === 'Saving...' || !disclaimerDirty}
                                  className="rounded-full px-4 gap-1.5"
                                >
                                  {saveStatus === 'Saving...' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                                  Save Disclaimer
                                </Button>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
                        <CardHeader className="pb-4 border-b border-border/50 bg-muted/20">
                            <div className="flex items-center justify-between gap-2">
                                <CardTitle className="text-lg font-headline flex items-center gap-2">
                                    <ShieldCheck className="h-5 w-5 text-emerald-500" />
                                    Content Shield &amp; Reader Controls
                                </CardTitle>
                                <Badge variant="secondary" className="rounded-full text-[10px] font-bold uppercase tracking-wide bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                                    Full Access
                                </Badge>
                            </div>
                            <CardDescription>Protect your writing and control how readers interact across every chapter.</CardDescription>
                        </CardHeader>
                        <CardContent className="p-5 sm:p-6 space-y-4">
                            <div className="flex items-center justify-between gap-4 p-3.5 bg-muted/30 border border-border/60 rounded-2xl">
                                <div className="space-y-0.5 min-w-0">
                                    <Label className="text-sm font-bold flex items-center gap-1.5">
                                        <Lock className="h-3.5 w-3.5 text-primary" /> Copy &amp; Selection Shield
                                    </Label>
                                    <p className="text-xs text-muted-foreground">Blocks native copying, sharing, and OS/Google popups in Reading Mode (readers can press &amp; hold or double-tap directly on text to highlight or comment in-app)</p>
                                </div>
                                <Switch
                                    checked={protectCopying}
                                    onCheckedChange={(v) => {
                                      setProtectCopying(v);
                                      handleUpdateField('protectCopying', v);
                                    }}
                                />
                            </div>

                            <div className="flex items-center justify-between gap-4 p-3.5 bg-muted/30 border border-border/60 rounded-2xl">
                                <div className="space-y-0.5 min-w-0">
                                    <Label className="text-sm font-bold flex items-center gap-1.5">
                                        <MessageSquare className="h-3.5 w-3.5 text-primary" /> Reader Comments
                                    </Label>
                                    <p className="text-xs text-muted-foreground">Let readers post reactions and discuss chapters</p>
                                </div>
                                <Switch
                                    checked={allowComments}
                                    onCheckedChange={(v) => {
                                      setAllowComments(v);
                                      handleUpdateField('allowComments', v);
                                    }}
                                />
                            </div>

                            <div className="flex items-center justify-between gap-4 p-3.5 bg-muted/30 border border-border/60 rounded-2xl">
                                <div className="space-y-0.5 min-w-0">
                                    <Label className="text-sm font-bold flex items-center gap-1.5">
                                        <Highlighter className="h-3.5 w-3.5 text-primary" /> Quote Highlights
                                    </Label>
                                    <p className="text-xs text-muted-foreground">Allow readers to highlight and save favorite lines</p>
                                </div>
                                <Switch
                                    checked={allowHighlights}
                                    onCheckedChange={(v) => {
                                      setAllowHighlights(v);
                                      handleUpdateField('allowHighlights', v);
                                    }}
                                />
                            </div>

                            <div className="space-y-2 pt-2 border-t border-border/50">
                                <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Rights &amp; Attribution</Label>
                                <Select
                                    value={copyrightType}
                                    onValueChange={(val: 'all-rights-reserved' | 'creative-commons' | 'public-archive') => {
                                      setCopyrightType(val);
                                      handleUpdateField('copyrightType', val);
                                    }}
                                >
                                    <SelectTrigger className="h-11 rounded-xl bg-muted/30 border border-border/70">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all-rights-reserved">All Rights Reserved</SelectItem>
                                        <SelectItem value="creative-commons">Creative Commons (Attribution)</SelectItem>
                                        <SelectItem value="public-archive">Open Archive</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
                        <CardHeader className="pb-4 border-b border-border/50 bg-muted/20">
                            <div className="flex items-center justify-between gap-2">
                                <CardTitle className="text-lg font-headline flex items-center gap-2">
                                    <Sparkles className="h-5 w-5 text-primary" />
                                    Author End-Card &amp; Reader Prompt
                                </CardTitle>
                                <Badge variant="secondary" className="rounded-full text-[10px] font-bold uppercase tracking-wide bg-primary/10 text-primary border border-primary/20">
                                    Reader Bonus
                                </Badge>
                            </div>
                            <CardDescription>Create a custom closing card and reader prompt — pick a specific chapter for unique cards or apply one across all chapters.</CardDescription>
                        </CardHeader>
                        <CardContent className="p-5 sm:p-6 space-y-4">
                            <div className="space-y-1.5">
                                <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Select Chapter or Apply to All</Label>
                                <Select value={spotlightScope} onValueChange={handleSelectSpotlightScope}>
                                    <SelectTrigger className="h-11 rounded-xl bg-muted/30 border border-border/70 text-sm">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All Chapters (Apply to All)</SelectItem>
                                        {orderedChapters.map((ch) => (
                                            <SelectItem key={ch.id} value={ch.id}>
                                                Part {ch.order}: {ch.title}{story.chapterSpotlights?.[ch.id]?.enabled ? ' (Custom)' : ''}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex items-center justify-between gap-4 p-3.5 bg-muted/30 border border-border/60 rounded-2xl">
                                <div className="space-y-0.5 min-w-0">
                                    <Label className="text-sm font-bold block">
                                        {spotlightScope === 'all' ? 'Apply to All Chapters' : 'Enable End-Card for This Chapter'}
                                    </Label>
                                    <p className="text-xs text-muted-foreground">
                                        {spotlightScope === 'all'
                                            ? 'Appears at the end of every chapter unless overridden per chapter'
                                            : 'Shows this unique end-card when readers reach the end of this chapter'}
                                    </p>
                                </div>
                                <Switch
                                    checked={spotlightEnabled}
                                    onCheckedChange={(v) => {
                                      setSpotlightEnabled(v);
                                      saveAuthorSpotlight({ enabled: v });
                                    }}
                                />
                            </div>

                            <div className="space-y-3">
                                <div className="space-y-1.5">
                                    <Label htmlFor="spotlightTitle" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Card Heading</Label>
                                    <Input
                                        id="spotlightTitle"
                                        value={spotlightTitle}
                                        onFocus={() => { focusedFieldRef.current = 'spotlight'; }}
                                        onChange={e => { setSpotlightTitle(e.target.value); setSpotlightDirty(true); }}
                                        onBlur={() => {
                                          focusedFieldRef.current = null;
                                          if (spotlightDirty) saveAuthorSpotlight();
                                        }}
                                        placeholder="Thanks for reading!"
                                        className="h-10 rounded-xl bg-muted/30 border border-border/70 text-sm"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="spotlightMessage" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Closing Message</Label>
                                    <Textarea
                                        id="spotlightMessage"
                                        value={spotlightMessage}
                                        onFocus={() => { focusedFieldRef.current = 'spotlight'; }}
                                        onChange={e => { setSpotlightMessage(e.target.value); setSpotlightDirty(true); }}
                                        onBlur={() => {
                                          focusedFieldRef.current = null;
                                          if (spotlightDirty) saveAuthorSpotlight();
                                        }}
                                        placeholder="Share an update schedule, personal sign-off, or shoutout to your readers..."
                                        className="rounded-xl bg-muted/30 border border-border/70 resize-none text-sm h-24 p-3"
                                    />
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="spotlightPrompt" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Reader Prompt</Label>
                                        <Input
                                            id="spotlightPrompt"
                                            value={spotlightPrompt}
                                            onFocus={() => { focusedFieldRef.current = 'spotlight'; }}
                                            onChange={e => { setSpotlightPrompt(e.target.value); setSpotlightDirty(true); }}
                                            onBlur={() => {
                                              focusedFieldRef.current = null;
                                              if (spotlightDirty) saveAuthorSpotlight();
                                            }}
                                            placeholder="e.g. What happens next?"
                                            className="h-10 rounded-xl bg-muted/30 border border-border/70 text-sm"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Reader Action Button</Label>
                                        <Select
                                            value={spotlightCta}
                                            onValueChange={(val: 'comment' | 'vote' | 'follow' | 'none') => {
                                              setSpotlightCta(val);
                                              saveAuthorSpotlight({ ctaType: val });
                                            }}
                                        >
                                            <SelectTrigger className="h-10 rounded-xl bg-muted/30 border border-border/70 text-sm">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="comment">Answer in Comments</SelectItem>
                                                <SelectItem value="vote">Support with a Vote</SelectItem>
                                                <SelectItem value="follow">Join Author&apos;s Circle</SelectItem>
                                                <SelectItem value="none">Message Only</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>
                            </div>

                            {(spotlightMessage.trim() || spotlightPrompt.trim()) && (
                                <div className="p-4 rounded-2xl bg-primary/5 border border-primary/20 space-y-2">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-primary block">Reader Preview</span>
                                    <p className="font-headline font-bold text-sm text-foreground">{spotlightTitle.trim() || 'Thanks for reading!'}</p>
                                    {spotlightMessage.trim() && (
                                        <p className="text-xs text-muted-foreground whitespace-pre-line leading-relaxed">{spotlightMessage}</p>
                                    )}
                                    {spotlightPrompt.trim() && (
                                        <p className="text-xs font-medium text-foreground/90 italic pt-1">“{spotlightPrompt}”</p>
                                    )}
                                </div>
                            )}

                            <div className="flex items-center justify-between gap-2 pt-1">
                                <span className={cn("text-xs font-medium", spotlightDirty ? "text-amber-600" : "text-muted-foreground")}>
                                    {spotlightDirty
                                      ? 'Unsaved changes'
                                      : spotlightScope === 'all'
                                        ? spotlightEnabled
                                          ? 'Active across all chapters (unless overridden)'
                                          : 'Apply-to-All is off — only selected chapters show'
                                        : spotlightEnabled
                                          ? 'Custom end-card active for this chapter'
                                          : story.authorSpotlight?.enabled && story.authorSpotlight?.applyToAll !== false
                                            ? 'Using Apply-to-All default on this chapter'
                                            : 'No end-card set for this chapter'}
                                </span>
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => saveAuthorSpotlight()}
                                    disabled={saveStatus === 'Saving...' || !spotlightDirty}
                                    className="rounded-full px-4 gap-1.5"
                                >
                                    {saveStatus === 'Saving...' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                                    Save End-Card
                                </Button>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="rounded-3xl border border-destructive/25 bg-destructive/5 shadow-sm overflow-hidden">
                        <CardHeader className="pb-4 bg-destructive/10 border-b border-destructive/15">
                            <CardTitle className="text-lg text-destructive flex items-center gap-2 font-headline">
                                <ShieldAlert className="h-5 w-5" /> Danger Zone
                            </CardTitle>
                            <CardDescription>Permanently remove this manuscript and everything inside it.</CardDescription>
                        </CardHeader>
                        <CardContent className="p-5 sm:p-6">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div className="space-y-1">
                                    <h4 className="font-bold text-sm text-foreground">Delete Manuscript</h4>
                                    <p className="text-xs text-muted-foreground leading-relaxed">Erases all parts, comments, and read history. This cannot be undone.</p>
                                </div>
                                <AlertDialog>
                                    <AlertDialogTrigger asChild>
                                        <Button variant="destructive" className="rounded-full h-10 px-5 font-semibold text-xs shrink-0 shadow-sm">
                                            <Trash2 className="h-4 w-4 mr-2" /> Delete Book
                                        </Button>
                                    </AlertDialogTrigger>
                                    <AlertDialogContent className="rounded-3xl">
                                        <AlertDialogHeader>
                                            <AlertDialogTitle className="text-xl font-headline font-bold text-destructive">Erase this manuscript?</AlertDialogTitle>
                                            <AlertDialogDescription className="text-sm">
                                                Every part, comment, and read count will be deleted. This action is permanent.
                                            </AlertDialogDescription>
                                        </AlertDialogHeader>
                                        <AlertDialogFooter>
                                            <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
                                            <AlertDialogAction
                                                onClick={handleDeleteStory}
                                                className="bg-destructive hover:bg-destructive/90 rounded-full px-6 font-bold"
                                            >
                                                Confirm Deletion
                                            </AlertDialogAction>
                                        </AlertDialogFooter>
                                    </AlertDialogContent>
                                </AlertDialog>
                            </div>
                        </CardContent>
                    </Card>
                  </div>
              </div>
          </TabsContent>

          <TabsContent value="team" className="animate-in fade-in duration-500">
              <div className="max-w-2xl mx-auto space-y-6">
                <Card className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
                    <CardHeader className="pb-4 bg-muted/20 border-b border-border/50">
                        <CardTitle className="font-headline text-xl flex items-center gap-2"><Users className="h-5 w-5 text-primary" /> Writing Team</CardTitle>
                        <CardDescription>Invite co-authors to help write, edit parts, and update manuscript details.</CardDescription>
                    </CardHeader>
                    <CardContent className="p-5 sm:p-6 space-y-6">
                        {isOwner && (
                            <div className="space-y-2">
                                <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Invite by Username</Label>
                                <div className="flex gap-2">
                                    <div className="relative flex-1">
                                        <AtSign className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                                        <Input
                                            placeholder="Enter teammate username..."
                                            value={collaboratorUsername}
                                            onChange={e => setCollaboratorUsername(e.target.value)}
                                            onKeyDown={e => {
                                              if (e.key === 'Enter' && collaboratorUsername.trim() && !isProcessingCollaboration) {
                                                e.preventDefault();
                                                handleAddCollaborator();
                                              }
                                            }}
                                            className="pl-10 h-11 rounded-xl bg-muted/30 border border-border/70"
                                        />
                                    </div>
                                    <Button onClick={handleAddCollaborator} disabled={isProcessingCollaboration || !collaboratorUsername.trim()} className="rounded-xl h-11 px-5 gap-1.5 font-semibold">
                                        {isProcessingCollaboration ? <Loader2 className="h-4 w-4 animate-spin" /> : <><UserPlus className="h-4 w-4" /> Invite</>}
                                    </Button>
                                </div>
                            </div>
                        )}

                        <div className="space-y-3">
                             <Label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Members ({(story.collaborators?.length || 0) + 1})</Label>
                             <div className="grid gap-2.5">
                                {story.author && (
                                    <div className="flex items-center justify-between p-3.5 bg-primary/5 rounded-2xl border border-primary/20">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <Avatar className="h-10 w-10 border border-primary/30 shadow-sm">
                                                <AvatarImage src={story.author.avatarUrl} />
                                                <AvatarFallback>{(story.author.username || 'A').substring(0,1).toUpperCase()}</AvatarFallback>
                                            </Avatar>
                                            <div className="min-w-0">
                                                <p className="font-bold text-sm truncate">@{story.author.username}</p>
                                                <p className="text-xs text-muted-foreground truncate">{story.author.displayName || story.author.username}</p>
                                            </div>
                                        </div>
                                        <Badge className="rounded-full bg-primary/15 text-primary border border-primary/25 font-semibold text-[11px]">Owner</Badge>
                                    </div>
                                )}

                                {story.collaborators && story.collaborators.length > 0 ? story.collaborators.map(collab => (
                                    <div key={collab.id} className="flex items-center justify-between p-3.5 bg-muted/25 rounded-2xl border border-border/60 hover:border-primary/30 transition-all">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <Avatar className="h-10 w-10 border border-border shadow-sm">
                                                <AvatarImage src={collab.avatarUrl} />
                                                <AvatarFallback>{collab.username?.substring(0,1).toUpperCase()}</AvatarFallback>
                                            </Avatar>
                                            <div className="min-w-0">
                                                <p className="font-bold text-sm truncate">@{collab.username}</p>
                                                <p className="text-xs text-muted-foreground truncate">{collab.displayName || collab.username}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <Badge variant="outline" className="rounded-full text-[11px] font-semibold">Editor</Badge>
                                            {isOwner && (
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-full"
                                                    aria-label={`Remove @${collab.username}`}
                                                    onClick={() => {
                                                        if (!db) return;
                                                        updateDoc(doc(db, 'stories', story.id), {
                                                            collaborators: arrayRemove(collab),
                                                            collaboratorIds: arrayRemove(collab.id)
                                                        });
                                                    }}
                                                >
                                                    <X className="h-4 w-4" />
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                )) : (
                                    <div className="text-center py-8 bg-muted/15 rounded-2xl border border-dashed border-border/70">
                                        <p className="text-xs text-muted-foreground">No co-authors added yet — you are writing solo.</p>
                                    </div>
                                )}
                             </div>
                        </div>
                    </CardContent>
                </Card>
              </div>
          </TabsContent>
      </Tabs>
    </div>
  );
}

export default function WriteDetailsPage() {
  return (
    <Suspense fallback={<div className="flex justify-center items-center h-screen"><Loader2 className="animate-spin text-primary" /></div>}>
      <StoryDetailsInner />
    </Suspense>
  );
}
