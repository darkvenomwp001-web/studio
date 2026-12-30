'use client';

import { useState, useEffect, useMemo, useRef, type ChangeEvent } from 'react';
import Link from 'next/link';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { db } from '@/lib/firebase';
import { uploadToCloudinary } from '@/lib/cloudinary';
import {
  hasConfiguredAuthorSupport,
  sanitizeSupportUrl,
  submitChapterSupportRequest,
} from '@/lib/author-support';
import type {
  Chapter,
  Story,
  SupportChannelProvider,
  User as AppUser,
} from '@/types';
import {
  HeartHandshake,
  QrCode,
  ExternalLink,
  Copy,
  Check,
  Lock,
  Unlock,
  Landmark,
  Wallet,
  UploadCloud,
  Loader2,
  Gift,
  Sparkles,
  WifiOff,
  Maximize2,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface ChapterSupportSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  story: Story;
  chapter: Chapter;
  authorProfile: AppUser | null;
  isLoadingAuthor?: boolean;
  isOffline?: boolean;
  isLockedExclusive?: boolean;
  initialTab?: 'support' | 'unlock';
}

export default function ChapterSupportSheet({
  open,
  onOpenChange,
  story,
  chapter,
  authorProfile,
  isLoadingAuthor = false,
  isOffline = false,
  isLockedExclusive = false,
  initialTab = 'support',
}: ChapterSupportSheetProps) {
  const { user, addNotification } = useAuth();
  const { toast } = useToast();

  const supportSettings = authorProfile?.supportSettings || null;
  const isSupportReady = hasConfiguredAuthorSupport(supportSettings);
  const channels = useMemo(
    () => (Array.isArray(supportSettings?.channels) ? supportSettings.channels : []),
    [supportSettings]
  );
  const safeExternalUrl = sanitizeSupportUrl(supportSettings?.externalSupportUrl);

  const [activeTab, setActiveTab] = useState<'support' | 'unlock'>(initialTab);
  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [zoomedQrUrl, setZoomedQrUrl] = useState<string | null>(null);

  // Special Access / In-Kind Proof Form State
  const [selectedFormChannel, setSelectedFormChannel] = useState<string>('GCash');
  const [amountText, setAmountText] = useState<string>(chapter.supportSuggestedAmount || '');
  const [referenceCode, setReferenceCode] = useState<string>('');
  const [receiptUrl, setReceiptUrl] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedRequestId, setSubmittedRequestId] = useState<string | null>(null);

  const receiptInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(isLockedExclusive && initialTab === 'unlock' ? 'unlock' : initialTab);
      setSubmittedRequestId(null);
      setAmountText(chapter.supportSuggestedAmount || supportSettings?.defaultChapterSupportLabel || '');
    }
  }, [open, initialTab, isLockedExclusive, chapter.id, chapter.supportSuggestedAmount, supportSettings?.defaultChapterSupportLabel]);

  useEffect(() => {
    if (channels.length > 0 && !channels.some((c) => c.id === selectedChannelId)) {
      setSelectedChannelId(channels[0].id);
      setSelectedFormChannel(channels[0].label || 'GCash');
    } else if (channels.length === 0 && safeExternalUrl) {
      setSelectedFormChannel(supportSettings?.externalPlatformName || 'External Donation Website');
    }
  }, [channels, selectedChannelId, safeExternalUrl, supportSettings?.externalPlatformName]);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === selectedChannelId) || channels[0] || null,
    [channels, selectedChannelId]
  );

  const channelOptionsForForm = useMemo(() => {
    const list: { label: string; provider: SupportChannelProvider }[] = channels.map((c) => ({
      label: c.label,
      provider: c.provider,
    }));
    if (safeExternalUrl) {
      list.push({
        label: supportSettings?.externalPlatformName || 'External Donation Website',
        provider: 'external',
      });
    }
    if (list.length === 0) {
      list.push(
        { label: 'GCash', provider: 'gcash' },
        { label: 'Maya', provider: 'maya' },
        { label: 'Philippine Bank Transfer', provider: 'bank' },
        { label: 'External Donation Website', provider: 'external' }
      );
    }
    return list;
  }, [channels, safeExternalUrl, supportSettings?.externalPlatformName]);

  const handleCopy = async (text: string, key: string, label: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
      toast({ title: `${label} copied` });
    } catch {
      toast({
        title: 'Copy failed',
        description: 'Please copy the account number manually.',
        variant: 'destructive',
      });
    }
  };

  const handleReceiptChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      toast({
        title: 'Receipt file too large',
        description: 'Please keep proof images under 6 MB.',
        variant: 'destructive',
      });
      return;
    }
    setIsUploadingReceipt(true);
    try {
      const url = await uploadToCloudinary(file, 'image', { maxDimension: 1400, quality: 0.85 });
      setReceiptUrl(url);
      toast({ title: 'Receipt attached' });
    } catch {
      toast({
        title: 'Upload failed',
        description: 'Could not upload receipt image. You can still submit your reference number.',
        variant: 'destructive',
      });
    } finally {
      setIsUploadingReceipt(false);
    }
  };

  const handleSubmitSupportVerification = async () => {
    if (!user) {
      toast({
        title: 'Sign in required',
        description: 'Please sign in first so the writer knows which account to grant access to.',
        variant: 'destructive',
      });
      return;
    }
    if (isOffline || !db) {
      toast({
        title: 'Offline mode',
        description: 'Reconnect to submit your verification or unlock request.',
        variant: 'destructive',
      });
      return;
    }
    if (!referenceCode.trim()) {
      toast({
        title: 'Reference code required',
        description: 'Enter your GCash / Maya / Bank / Tip Site reference or transaction code.',
        variant: 'destructive',
      });
      return;
    }

    const chosenOption = channelOptionsForForm.find((o) => o.label === selectedFormChannel);
    const provider: SupportChannelProvider = chosenOption?.provider || 'other';

    setIsSubmitting(true);
    try {
      const res = await submitChapterSupportRequest({
        db,
        story,
        chapterId: chapter.id,
        chapterOrder: chapter.order,
        chapterTitle: chapter.title,
        reader: {
          id: user.id,
          username: user.username,
          displayName: user.displayName || user.username,
          avatarUrl: user.avatarUrl,
        },
        requestKind: isLockedExclusive ? 'special_access' : 'in_kind_tip',
        provider,
        channelLabel: selectedFormChannel,
        amountText: amountText.trim() || 'In-kind gift',
        referenceCode: referenceCode.trim(),
        receiptImageUrl: receiptUrl,
        note: note.trim(),
        addNotification,
      });

      setSubmittedRequestId(res.requestId);
      setReferenceCode('');
      setNote('');
      setReceiptUrl('');
      toast({
        title: isLockedExclusive ? 'Special access request sent!' : 'Support verification sent!',
        description: `@${story.author?.username || 'the author'} has been notified.`,
      });
    } catch {
      toast({
        title: 'Submission failed',
        description: 'Could not send your support notice. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isOwnStory = Boolean(user && story.author?.id && user.id === story.author.id);
  const safeActiveQrUrl = sanitizeSupportUrl(activeChannel?.qrImageUrl);
  const safeActiveChannelUrl = sanitizeSupportUrl(activeChannel?.externalUrl);

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          className="max-h-[88dvh] flex flex-col p-0 gap-0 rounded-t-3xl border-t border-border/60 border-x-0 border-b-0 shadow-2xl bg-background/95 backdrop-blur-2xl overflow-hidden max-w-2xl mx-auto"
        >
          <div className="shrink-0 px-5 pt-3 pb-3 border-b border-border/40">
            <div className="mx-auto w-10 h-1 rounded-full bg-muted-foreground/25 mb-3" />
            <SheetHeader className="text-left space-y-1">
              <SheetTitle className="font-headline text-lg sm:text-xl flex items-center gap-2">
                <div className="h-8 w-8 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                  <HeartHandshake className="h-4 w-4" />
                </div>
                <span className="truncate">
                  {supportSettings?.headline?.trim() ||
                    `Support @${story.author?.username || 'Author'}`}
                </span>
              </SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground truncate">
                Part {chapter.order}: {chapter.title} • {story.title}
              </SheetDescription>
            </SheetHeader>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {isOffline ? (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-center space-y-2">
                <WifiOff className="h-7 w-7 text-amber-500 mx-auto" />
                <p className="text-sm font-bold text-foreground">You are offline</p>
                <p className="text-xs text-muted-foreground">
                  Reconnect to view live author QR codes, external tip links, or send special-access requests.
                </p>
              </div>
            ) : isLoadingAuthor ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                <p className="text-xs text-muted-foreground">Loading writer support channels...</p>
              </div>
            ) : (
              <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'support' | 'unlock')} className="w-full">
                <TabsList className="grid w-full grid-cols-2 rounded-2xl bg-muted/50 p-1 h-11 mb-4">
                  <TabsTrigger value="support" className="rounded-xl text-xs font-bold gap-1.5">
                    <Gift className="h-3.5 w-3.5" />
                    Donate / PH Wallets
                  </TabsTrigger>
                  <TabsTrigger value="unlock" className="rounded-xl text-xs font-bold gap-1.5">
                    {isLockedExclusive ? <Lock className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                    {isLockedExclusive ? 'Unlock Chapter' : 'Send Receipt / Note'}
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="support" className="space-y-4 mt-0 focus-visible:outline-none">
                  {!isSupportReady ? (
                    <div className="rounded-2xl border border-dashed border-border/70 bg-muted/20 p-6 text-center space-y-3">
                      <QrCode className="h-9 w-9 text-muted-foreground/50 mx-auto" />
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-foreground">
                          No donation channels linked yet
                        </p>
                        <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed">
                          @{story.author?.username || 'This writer'} hasn&apos;t added a GCash, Maya, Philippine bank QR, or external donation website link yet.
                        </p>
                      </div>
                      {isOwnStory && (
                        <Link href="/settings/profile#support-donations" onClick={() => onOpenChange(false)}>
                          <Button className="min-h-[44px] rounded-xl px-5 font-semibold text-xs gap-2 mt-1">
                            <HeartHandshake className="h-4 w-4" />
                            Set Up GCash / Maya / Bank &amp; QR Links
                          </Button>
                        </Link>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* Author Thank-You Message */}
                      {supportSettings?.message && (
                        <div className="rounded-2xl bg-primary/5 border border-primary/20 p-4 space-y-1">
                          <p className="text-xs font-semibold text-primary">Author&apos;s Note</p>
                          <p className="text-xs sm:text-sm text-foreground/90 whitespace-pre-line leading-relaxed">
                            {supportSettings.message}
                          </p>
                        </div>
                      )}

                      {/* Free External Donations Website */}
                      {safeExternalUrl && (
                        <div className="rounded-2xl border border-primary/30 bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                          <div className="space-y-0.5 min-w-0">
                            <p className="text-xs font-bold uppercase tracking-wider text-primary">
                              External Donation Website
                            </p>
                            <p className="text-sm font-bold text-foreground truncate">
                              {supportSettings?.externalPlatformName?.trim() || 'Direct Tip & QR Page'}
                            </p>
                            <p className="text-[11px] text-muted-foreground truncate">
                              {safeExternalUrl}
                            </p>
                          </div>
                          <a
                            href={safeExternalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-sm hover:bg-primary/90 transition-all whitespace-nowrap shrink-0"
                          >
                            Open Tip Site
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      )}

                      {/* PH E-Wallets & Banks Channel Selector */}
                      {channels.length > 0 && (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                              <Wallet className="h-3.5 w-3.5 text-primary" />
                              GCash, Maya &amp; Philippine Banks
                            </Label>
                            <span className="text-[11px] text-muted-foreground">
                              Direct in-kind transfer
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {channels.map((ch) => {
                              const isSelected = activeChannel?.id === ch.id;
                              return (
                                <button
                                  key={ch.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedChannelId(ch.id);
                                    setSelectedFormChannel(ch.label);
                                  }}
                                  className={cn(
                                    'min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-bold transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5',
                                    isSelected
                                      ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                                      : 'border-border/70 bg-muted/30 text-foreground hover:bg-muted/60'
                                  )}
                                >
                                  {ch.provider === 'bank' ? (
                                    <Landmark className="h-3.5 w-3.5 shrink-0" />
                                  ) : (
                                    <QrCode className="h-3.5 w-3.5 shrink-0" />
                                  )}
                                  {ch.label}
                                </button>
                              );
                            })}
                          </div>

                          {activeChannel && (
                            <div className="rounded-2xl border border-border/70 bg-card p-4 sm:p-5 space-y-4 shadow-sm">
                              <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
                                {safeActiveQrUrl && (
                                  <div className="space-y-2 shrink-0 flex flex-col items-center">
                                    <button
                                      type="button"
                                      onClick={() => setZoomedQrUrl(safeActiveQrUrl)}
                                      className="relative group h-40 w-40 rounded-2xl bg-white border border-border/70 p-2 shadow-inner overflow-hidden"
                                      title="Tap to enlarge QR code"
                                    >
                                      <img
                                        src={safeActiveQrUrl}
                                        alt={`${activeChannel.label} QR Code`}
                                        referrerPolicy="no-referrer"
                                        className="h-full w-full object-contain"
                                      />
                                      <span className="absolute bottom-1.5 right-1.5 h-7 w-7 rounded-lg bg-black/70 text-white flex items-center justify-center opacity-80 group-hover:opacity-100">
                                        <Maximize2 className="h-3.5 w-3.5" />
                                      </span>
                                    </button>
                                    <span className="text-[11px] text-muted-foreground">
                                      Tap QR to zoom / screenshot
                                    </span>
                                  </div>
                                )}

                                <div className="flex-1 min-w-0 w-full space-y-3">
                                  <div>
                                    <p className="text-xs font-bold uppercase tracking-wider text-primary">
                                      {activeChannel.label}
                                    </p>
                                    {activeChannel.bankName && (
                                      <p className="text-xs text-muted-foreground font-medium">
                                        {activeChannel.bankName}
                                      </p>
                                    )}
                                  </div>

                                  {activeChannel.accountName && (
                                    <div className="space-y-0.5">
                                      <p className="text-[11px] text-muted-foreground">Account Name</p>
                                      <p className="text-sm font-bold text-foreground break-words">
                                        {activeChannel.accountName}
                                      </p>
                                    </div>
                                  )}

                                  {activeChannel.accountNumber && (
                                    <div className="space-y-1">
                                      <p className="text-[11px] text-muted-foreground">Account / Mobile Number</p>
                                      <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-muted/35 border border-border/50">
                                        <span className="text-sm font-bold tabular-nums tracking-wide text-foreground truncate">
                                          {activeChannel.accountNumber}
                                        </span>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="secondary"
                                          onClick={() =>
                                            handleCopy(
                                              activeChannel.accountNumber || '',
                                              activeChannel.id,
                                              activeChannel.label
                                            )
                                          }
                                          className="min-h-[36px] rounded-lg px-3 gap-1.5 text-xs font-semibold shrink-0 whitespace-nowrap"
                                        >
                                          {copiedKey === activeChannel.id ? (
                                            <>
                                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                                              Copied
                                            </>
                                          ) : (
                                            <>
                                              <Copy className="h-3.5 w-3.5" />
                                              Copy
                                            </>
                                          )}
                                        </Button>
                                      </div>
                                    </div>
                                  )}

                                  {activeChannel.instructions && (
                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                      {activeChannel.instructions}
                                    </p>
                                  )}

                                  {safeActiveChannelUrl && (
                                    <a
                                      href={safeActiveChannelUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline pt-0.5"
                                    >
                                      Open External Payment Link <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Direct Transition to Receipt / Special Access Request */}
                      <div className="rounded-2xl bg-muted/25 border border-border/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <p className="text-xs font-bold text-foreground">
                            {isLockedExclusive
                              ? 'Already sent your in-kind support?'
                              : 'Want to notify the writer about your gift?'}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Send your reference code so @{story.author?.username || 'the author'} can acknowledge or unlock special chapters.
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => setActiveTab('unlock')}
                          className="min-h-[42px] rounded-xl px-4 text-xs font-bold whitespace-nowrap shrink-0"
                        >
                          {isLockedExclusive ? 'Request Chapter Unlock →' : 'Send Proof / Note →'}
                        </Button>
                      </div>
                    </>
                  )}
                </TabsContent>

                <TabsContent value="unlock" className="space-y-4 mt-0 focus-visible:outline-none">
                  {/* Chapter Special Access Summary Banner */}
                  <div
                    className={cn(
                      'rounded-2xl border p-4 space-y-2',
                      isLockedExclusive
                        ? 'border-amber-500/35 bg-amber-500/10'
                        : 'border-primary/25 bg-primary/5'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-foreground">
                        {isLockedExclusive ? (
                          <>
                            <Lock className="h-3.5 w-3.5 text-amber-500" />
                            Exclusive Special Chapter
                          </>
                        ) : (
                          <>
                            <Unlock className="h-3.5 w-3.5 text-primary" />
                            In-Kind Author Compensation
                          </>
                        )}
                      </span>
                      {(chapter.supportSuggestedAmount || supportSettings?.defaultChapterSupportLabel) && (
                        <span className="text-xs font-bold text-primary tabular-nums">
                          {chapter.supportSuggestedAmount || supportSettings?.defaultChapterSupportLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {chapter.supportPerksNote?.trim() ||
                        (isLockedExclusive
                          ? 'After donating via GCash, Maya, Philippine Bank, or the writer’s external tip page, submit your reference number below so the writer can unlock this chapter for your account.'
                          : 'Voluntary in-kind support goes directly to the writer in recognition of their creative work.')}
                    </p>
                    {!isSupportReady && (
                      <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                        Note: This author has not added wallet or external tip links yet. Check the Donate tab or contact the author first before transferring.
                      </p>
                    )}
                  </div>

                  {!user ? (
                    <div className="rounded-2xl border border-border/60 bg-muted/20 p-5 text-center space-y-3">
                      <p className="text-sm font-bold text-foreground">Sign in to verify your support</p>
                      <p className="text-xs text-muted-foreground">
                        We need your reader handle so the writer can grant special chapter access directly to your account.
                      </p>
                      <Link href="/auth/signin">
                        <Button className="min-h-[44px] rounded-xl px-6 text-xs font-bold">Sign In</Button>
                      </Link>
                    </div>
                  ) : submittedRequestId ? (
                    <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-5 text-center space-y-2.5">
                      <div className="h-10 w-10 rounded-full bg-emerald-500/20 text-emerald-600 flex items-center justify-center mx-auto">
                        <Check className="h-5 w-5" />
                      </div>
                      <p className="text-sm font-bold text-foreground">
                        {isLockedExclusive ? 'Unlock Request Submitted!' : 'In-Kind Support Notice Sent!'}
                      </p>
                      <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed">
                        @{story.author?.username || 'The author'} received your verification details. You will get an alert as soon as your access is approved.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSubmittedRequestId(null)}
                        className="min-h-[40px] rounded-xl px-4 text-xs font-semibold"
                      >
                        Send Another Reference
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3.5 rounded-2xl border border-border/70 bg-card p-4">
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold text-muted-foreground">
                            Channel / Website Used
                          </Label>
                          <Select value={selectedFormChannel} onValueChange={setSelectedFormChannel}>
                            <SelectTrigger className="h-11 rounded-xl bg-muted/25 border-border/60">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {channelOptionsForForm.map((opt) => (
                                <SelectItem key={opt.label} value={opt.label}>
                                  {opt.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="support-amount-input" className="text-xs font-semibold text-muted-foreground">
                            Amount / In-Kind Gift
                          </Label>
                          <Input
                            id="support-amount-input"
                            value={amountText}
                            onChange={(e) => setAmountText(e.target.value)}
                            placeholder="e.g. ₱50 or ₱100"
                            className="h-11 rounded-xl bg-muted/25 border-border/60 tabular-nums"
                            maxLength={60}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="support-ref-input" className="text-xs font-semibold text-muted-foreground">
                          Reference / Transaction Number *
                        </Label>
                        <Input
                          id="support-ref-input"
                          value={referenceCode}
                          onChange={(e) => setReferenceCode(e.target.value)}
                          placeholder="e.g. GCash Ref # 1234 567 890123"
                          className="h-11 rounded-xl bg-muted/25 border-border/60 tabular-nums"
                          maxLength={120}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-muted-foreground">
                          Receipt Screenshot (optional)
                        </Label>
                        <input
                          ref={receiptInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleReceiptChange}
                        />
                        <div className="flex flex-wrap items-center gap-2.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => receiptInputRef.current?.click()}
                            disabled={isUploadingReceipt || isSubmitting}
                            className="min-h-[42px] rounded-xl px-4 text-xs font-semibold gap-1.5"
                          >
                            {isUploadingReceipt ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <UploadCloud className="h-4 w-4" />
                            )}
                            {receiptUrl ? 'Replace Receipt Image' : 'Attach Receipt Screenshot'}
                          </Button>
                          {receiptUrl && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
                              <Check className="h-3.5 w-3.5" /> Attached
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="support-note-input" className="text-xs font-semibold text-muted-foreground">
                          Message to Author (optional)
                        </Label>
                        <Textarea
                          id="support-note-input"
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          rows={2}
                          placeholder="Leave a quick appreciation note..."
                          className="rounded-xl bg-muted/25 border-border/60 resize-none text-sm p-3"
                          maxLength={400}
                        />
                      </div>

                      <Button
                        type="button"
                        onClick={handleSubmitSupportVerification}
                        disabled={isSubmitting || isUploadingReceipt || !referenceCode.trim()}
                        className="w-full min-h-[46px] rounded-xl font-bold text-xs sm:text-sm gap-2 shadow-md shadow-primary/20"
                      >
                        {isSubmitting ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <HeartHandshake className="h-4 w-4" />
                        )}
                        {isLockedExclusive
                          ? 'Submit Verification & Request Chapter Access'
                          : 'Send In-Kind Support Confirmation'}
                      </Button>
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            )}
          </div>

          <div className="shrink-0 px-5 py-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] border-t border-border/40 bg-background/90 flex items-center justify-between gap-3">
            <p className="text-[11px] text-muted-foreground leading-snug">
              Voluntary in-kind support sent directly via author&apos;s external links, GCash, Maya, or PH bank.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="min-h-[42px] rounded-xl px-4 text-xs font-semibold shrink-0"
            >
              Close
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Enlarged QR Modal Overlay */}
      {zoomedQrUrl && (
        <div
          className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-6"
          onClick={() => setZoomedQrUrl(null)}
        >
          <button
            type="button"
            onClick={() => setZoomedQrUrl(null)}
            aria-label="Close QR zoom"
            className="absolute top-5 right-5 h-11 w-11 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <div
            className="bg-white rounded-3xl p-4 max-w-sm w-full shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="aspect-square w-full flex items-center justify-center overflow-hidden rounded-2xl">
              <img
                src={zoomedQrUrl}
                alt="Zoomed QR Code"
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
              />
            </div>
            <p className="text-center text-xs font-semibold text-zinc-700">
              Scan with GCash, Maya, or any InstaPay QR Ph banking app
            </p>
          </div>
        </div>
      )}
    </>
  );
}
