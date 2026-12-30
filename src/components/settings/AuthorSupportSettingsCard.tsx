'use client';

import { useState, useEffect, useRef, type ChangeEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { uploadToCloudinary } from '@/lib/cloudinary';
import {
  PH_SUPPORT_PRESETS,
  FREE_DONATION_SITE_EXAMPLES,
  createEmptySupportChannel,
  normalizeAuthorSupportSettings,
  normalizeSupportUrlInput,
  sanitizeSupportUrl,
  type SupportPreset,
} from '@/lib/author-support';
import type { AuthorSupportChannel, AuthorSupportSettings } from '@/types';
import {
  HeartHandshake,
  QrCode,
  ExternalLink,
  Plus,
  Trash2,
  UploadCloud,
  Loader2,
  Check,
  Landmark,
  Wallet,
  Link2,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface AuthorSupportSettingsCardProps {
  initialSettings?: AuthorSupportSettings | null;
  onSave: (settings: AuthorSupportSettings) => Promise<void>;
  disabled?: boolean;
}

export default function AuthorSupportSettingsCard({
  initialSettings,
  onSave,
  disabled = false,
}: AuthorSupportSettingsCardProps) {
  const { toast } = useToast();

  const [enabled, setEnabled] = useState(Boolean(initialSettings?.enabled));
  const [headline, setHeadline] = useState(initialSettings?.headline || '');
  const [message, setMessage] = useState(initialSettings?.message || '');
  const [externalPlatformName, setExternalPlatformName] = useState(
    initialSettings?.externalPlatformName || ''
  );
  const [externalSupportUrl, setExternalSupportUrl] = useState(
    initialSettings?.externalSupportUrl || ''
  );
  const [defaultChapterSupportLabel, setDefaultChapterSupportLabel] = useState(
    initialSettings?.defaultChapterSupportLabel || ''
  );
  const [channels, setChannels] = useState<AuthorSupportChannel[]>(
    Array.isArray(initialSettings?.channels) ? initialSettings.channels : []
  );

  const [uploadingChannelId, setUploadingChannelId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const qrInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    if (!initialSettings) return;
    setEnabled(Boolean(initialSettings.enabled));
    setHeadline(initialSettings.headline || '');
    setMessage(initialSettings.message || '');
    setExternalPlatformName(initialSettings.externalPlatformName || '');
    setExternalSupportUrl(initialSettings.externalSupportUrl || '');
    setDefaultChapterSupportLabel(initialSettings.defaultChapterSupportLabel || '');
    setChannels(Array.isArray(initialSettings.channels) ? initialSettings.channels : []);
  }, [initialSettings]);

  const handleAddChannel = (preset: SupportPreset) => {
    if (channels.length >= 12) {
      toast({
        title: 'Channel limit reached',
        description: 'You can add up to 12 payment or external donation channels.',
        variant: 'destructive',
      });
      return;
    }
    const nextChannel = createEmptySupportChannel(preset);
    setChannels((prev) => [...prev, nextChannel]);
    if (!enabled) setEnabled(true);
  };

  const handleUpdateChannel = (
    channelId: string,
    patch: Partial<AuthorSupportChannel>
  ) => {
    setChannels((prev) =>
      prev.map((ch) => (ch.id === channelId ? { ...ch, ...patch } : ch))
    );
  };

  const handleRemoveChannel = (channelId: string) => {
    setChannels((prev) => prev.filter((ch) => ch.id !== channelId));
  };

  const handleQrFileChange = async (
    channelId: string,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast({
        title: 'QR file too large',
        description: 'Please upload a QR code image under 5 MB.',
        variant: 'destructive',
      });
      return;
    }

    setUploadingChannelId(channelId);
    try {
      const uploadedUrl = await uploadToCloudinary(file, 'image', {
        maxDimension: 1200,
        quality: 0.9,
      });
      handleUpdateChannel(channelId, { qrImageUrl: uploadedUrl });
      toast({ title: 'QR code uploaded' });
    } catch {
      toast({
        title: 'Upload failed',
        description: 'Could not upload QR code image. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setUploadingChannelId(null);
    }
  };

  const handleSaveSupport = async () => {
    const rawExternal = externalSupportUrl.trim();
    if (rawExternal && !normalizeSupportUrlInput(rawExternal)) {
      toast({
        title: 'Invalid external donation URL',
        description: 'Please enter a valid https:// or http:// link to your donation page.',
        variant: 'destructive',
      });
      return;
    }

    const normalized = normalizeAuthorSupportSettings({
      enabled,
      headline,
      message,
      externalPlatformName,
      externalSupportUrl: normalizeSupportUrlInput(rawExternal),
      defaultChapterSupportLabel,
      channels,
      updatedAt: new Date().toISOString(),
    });

    setIsSaving(true);
    try {
      await onSave(normalized);
      setExternalSupportUrl(normalized.externalSupportUrl || '');
      setChannels(normalized.channels);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2200);
      toast({
        title: 'Reader support links saved',
        description: normalized.enabled
          ? 'Readers will see the support icon inside your chapters.'
          : 'Your support channels are saved while chapter display is paused.',
      });
    } catch {
      toast({
        title: 'Could not save support links',
        description: 'Please check your connection and try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const safePreviewExternalUrl = sanitizeSupportUrl(
    normalizeSupportUrlInput(externalSupportUrl)
  );

  return (
    <Card
      id="support-donations"
      className="shadow-2xl border-none bg-card/70 overflow-hidden rounded-[2rem] sm:rounded-[2.5rem]"
    >
      <CardHeader className="p-5 sm:p-8 pb-4 border-b border-border/40 bg-muted/15">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2.5 font-headline text-xl sm:text-2xl">
              <div className="h-9 w-9 rounded-2xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                <HeartHandshake className="h-5 w-5" />
              </div>
              Reader Support &amp; PH Donations
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm leading-relaxed">
              Link GCash, Maya, Philippine banks, QR codes, or any free external donations site so readers can send voluntary in-kind support or request special-access chapters.
            </CardDescription>
          </div>
          <div className="flex items-center gap-3 self-start sm:self-center px-3.5 py-2 rounded-2xl bg-background/80 border border-border/50 shrink-0">
            <Label htmlFor="support-enabled-toggle" className="text-xs font-semibold cursor-pointer whitespace-nowrap">
              Show in Chapters
            </Label>
            <Switch
              id="support-enabled-toggle"
              checked={enabled}
              onCheckedChange={setEnabled}
              disabled={disabled || isSaving}
            />
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-5 sm:p-8 space-y-7">
        {/* Free Outsider Donation Website */}
        <div className="space-y-4 p-4 sm:p-5 rounded-2xl bg-muted/20 border border-border/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-primary">
              <Link2 className="h-4 w-4 shrink-0" />
              <h3 className="text-xs font-bold uppercase tracking-wider">
                Free External Donations Website
              </h3>
            </div>
            {safePreviewExternalUrl && (
              <a
                href={safePreviewExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline whitespace-nowrap"
              >
                Test Link <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Use any free outsider donation page (such as Ko-fi, Buy Me a Coffee, Gank, or your own QR/bank bio link) where your QR code or account details are hosted.
          </p>
          <div className="grid sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="externalPlatformName" className="text-xs font-semibold text-muted-foreground">
                Website / Platform Name
              </Label>
              <Input
                id="externalPlatformName"
                value={externalPlatformName}
                onChange={(e) => setExternalPlatformName(e.target.value)}
                placeholder="e.g. Ko-fi, Gank, Buy Me a Coffee"
                className="h-11 rounded-xl bg-background border-border/60"
                disabled={disabled || isSaving}
                maxLength={60}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="externalSupportUrl" className="text-xs font-semibold text-muted-foreground">
                Donation / Tip Page URL
              </Label>
              <Input
                id="externalSupportUrl"
                type="url"
                value={externalSupportUrl}
                onChange={(e) => setExternalSupportUrl(e.target.value)}
                placeholder="https://ko-fi.com/yourhandle"
                className="h-11 rounded-xl bg-background border-border/60"
                disabled={disabled || isSaving}
                maxLength={1000}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-muted-foreground">
            <span>Popular free tip sites:</span>
            {FREE_DONATION_SITE_EXAMPLES.map((ex) => (
              <button
                key={ex.name}
                type="button"
                onClick={() => {
                  if (!externalPlatformName.trim()) setExternalPlatformName(ex.name);
                }}
                className="underline decoration-dotted hover:text-foreground transition-colors"
              >
                {ex.name}
              </button>
            ))}
          </div>
        </div>

        <Separator className="opacity-40" />

        {/* GCash, Maya & Philippine Banks + QR Codes */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-primary">
                <Wallet className="h-4 w-4 shrink-0" />
                <h3 className="text-xs font-bold uppercase tracking-wider">
                  GCash, Maya &amp; Philippine Banks
                </h3>
              </div>
              <p className="text-xs text-muted-foreground">
                Add your direct wallet or bank channels and upload your InstaPay / QR Ph code for easy scanning.
              </p>
            </div>
          </div>

          {/* Preset Quick Add Strip */}
          <div className="flex flex-wrap gap-2">
            {PH_SUPPORT_PRESETS.map((preset) => (
              <Button
                key={preset.key}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleAddChannel(preset)}
                disabled={disabled || isSaving || channels.length >= 12}
                className="min-h-[40px] rounded-xl px-3 gap-1.5 text-xs font-semibold border-border/70 hover:border-primary/40 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5 text-primary" />
                {preset.label}
              </Button>
            ))}
          </div>

          {channels.length > 0 ? (
            <div className="space-y-4 pt-1">
              {channels.map((channel, idx) => {
                const isUploadingThisQr = uploadingChannelId === channel.id;
                const safeQrUrl = sanitizeSupportUrl(channel.qrImageUrl);

                return (
                  <div
                    key={channel.id}
                    className="rounded-2xl border border-border/70 bg-background/70 p-4 sm:p-5 space-y-4 shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          {channel.provider === 'bank' ? (
                            <Landmark className="h-4 w-4" />
                          ) : channel.provider === 'external' ? (
                            <Link2 className="h-4 w-4" />
                          ) : (
                            <QrCode className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-foreground truncate">
                            {channel.label || `Channel ${idx + 1}`}
                          </p>
                          <p className="text-[11px] text-muted-foreground capitalize">
                            {channel.provider === 'bank' ? 'Philippine Bank Transfer' : channel.provider}
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoveChannel(channel.id)}
                        disabled={disabled || isSaving}
                        className="min-h-[40px] px-3 rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive shrink-0 gap-1.5"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span className="text-xs font-semibold">Remove</span>
                      </Button>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-muted-foreground">
                          Channel Label
                        </Label>
                        <Input
                          value={channel.label}
                          onChange={(e) =>
                            handleUpdateChannel(channel.id, { label: e.target.value })
                          }
                          placeholder="e.g. GCash, Maya, BPI Savings"
                          className="h-11 rounded-xl bg-muted/25 border-border/60"
                          disabled={disabled || isSaving}
                          maxLength={60}
                        />
                      </div>

                      {channel.provider === 'bank' && (
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold text-muted-foreground">
                            Bank Name
                          </Label>
                          <Input
                            value={channel.bankName || ''}
                            onChange={(e) =>
                              handleUpdateChannel(channel.id, { bankName: e.target.value })
                            }
                            placeholder="e.g. BPI, BDO, UnionBank, GoTyme"
                            className="h-11 rounded-xl bg-muted/25 border-border/60"
                            disabled={disabled || isSaving}
                            maxLength={80}
                          />
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-muted-foreground">
                          Account Holder Name
                        </Label>
                        <Input
                          value={channel.accountName || ''}
                          onChange={(e) =>
                            handleUpdateChannel(channel.id, { accountName: e.target.value })
                          }
                          placeholder="Name or initials shown on transfer"
                          className="h-11 rounded-xl bg-muted/25 border-border/60"
                          disabled={disabled || isSaving}
                          maxLength={80}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-muted-foreground">
                          {channel.provider === 'external'
                            ? 'Optional Handle / Tag'
                            : 'Mobile / Account Number'}
                        </Label>
                        <Input
                          value={channel.accountNumber || ''}
                          onChange={(e) =>
                            handleUpdateChannel(channel.id, { accountNumber: e.target.value })
                          }
                          placeholder={
                            channel.provider === 'gcash' || channel.provider === 'maya'
                              ? '09XX XXX XXXX'
                              : 'Account number'
                          }
                          className="h-11 rounded-xl bg-muted/25 border-border/60 tabular-nums"
                          disabled={disabled || isSaving}
                          maxLength={80}
                        />
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-[160px_1fr] gap-4 items-start pt-1">
                      <div className="space-y-2">
                        <Label className="text-xs font-semibold text-muted-foreground block">
                          QR Code Image
                        </Label>
                        <div className="relative h-36 w-36 rounded-2xl border border-border/70 bg-white flex items-center justify-center overflow-hidden shadow-inner">
                          {safeQrUrl ? (
                            <img
                              src={safeQrUrl}
                              alt={`${channel.label} QR code`}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-contain p-1.5"
                            />
                          ) : (
                            <div className="text-center p-3 text-zinc-400">
                              <QrCode className="h-8 w-8 mx-auto mb-1 opacity-60" />
                              <span className="text-[11px] font-medium block">No QR yet</span>
                            </div>
                          )}
                          {isUploadingThisQr && (
                            <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                              <Loader2 className="h-6 w-6 animate-spin text-white" />
                            </div>
                          )}
                        </div>
                        <input
                          ref={(el) => {
                            qrInputRefs.current[channel.id] = el;
                          }}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleQrFileChange(channel.id, e)}
                        />
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => qrInputRefs.current[channel.id]?.click()}
                            disabled={disabled || isSaving || isUploadingThisQr}
                            className="min-h-[38px] rounded-xl px-3 text-xs font-semibold gap-1.5"
                          >
                            <UploadCloud className="h-3.5 w-3.5" />
                            {safeQrUrl ? 'Replace QR' : 'Upload QR'}
                          </Button>
                          {safeQrUrl && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                handleUpdateChannel(channel.id, { qrImageUrl: '' })
                              }
                              disabled={disabled || isSaving}
                              className="min-h-[38px] px-2.5 rounded-xl text-xs text-muted-foreground hover:text-destructive"
                            >
                              Clear
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold text-muted-foreground">
                            External QR / Payment Link (optional)
                          </Label>
                          <Input
                            type="url"
                            value={channel.externalUrl || ''}
                            onChange={(e) =>
                              handleUpdateChannel(channel.id, { externalUrl: e.target.value })
                            }
                            placeholder="https://... (if hosted on an external tip website)"
                            className="h-11 rounded-xl bg-muted/25 border-border/60"
                            disabled={disabled || isSaving}
                            maxLength={1000}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold text-muted-foreground">
                            Note for Readers (optional)
                          </Label>
                          <Input
                            value={channel.instructions || ''}
                            onChange={(e) =>
                              handleUpdateChannel(channel.id, { instructions: e.target.value })
                            }
                            placeholder="e.g. Works with InstaPay QR Ph from any PH bank"
                            className="h-11 rounded-xl bg-muted/25 border-border/60"
                            disabled={disabled || isSaving}
                            maxLength={240}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-border/70 bg-muted/15 p-6 text-center space-y-1.5">
              <p className="text-sm font-semibold text-foreground">No PH wallets or bank accounts added yet</p>
              <p className="text-xs text-muted-foreground">
                Tap GCash, Maya, BPI, BDO, UnionBank, GoTyme, or SeaBank above to add your details and QR code.
              </p>
            </div>
          )}
        </div>

        <Separator className="opacity-40" />

        {/* Author Message & Special Chapter Default */}
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="supportHeadline" className="text-xs font-semibold text-muted-foreground">
                Support Panel Heading
              </Label>
              <Input
                id="supportHeadline"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Support this story & writer"
                className="h-11 rounded-xl bg-muted/20 border-border/60"
                disabled={disabled || isSaving}
                maxLength={90}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="defaultChapterSupportLabel" className="text-xs font-semibold text-muted-foreground">
                Suggested In-Kind Gift / Special Chapter Note
              </Label>
              <Input
                id="defaultChapterSupportLabel"
                value={defaultChapterSupportLabel}
                onChange={(e) => setDefaultChapterSupportLabel(e.target.value)}
                placeholder="e.g. Any amount or ₱50 for special chapters"
                className="h-11 rounded-xl bg-muted/20 border-border/60"
                disabled={disabled || isSaving}
                maxLength={80}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="supportMessage" className="text-xs font-semibold text-muted-foreground">
              Thank-You &amp; Compensation Note for Readers
            </Label>
            <Textarea
              id="supportMessage"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              placeholder="Share how voluntary in-kind tips help keep your chapters going, or how readers can claim special-access chapters after supporting..."
              className="rounded-xl bg-muted/20 border-border/60 resize-none text-sm p-3.5"
              disabled={disabled || isSaving}
              maxLength={400}
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-border/40">
          <p className="text-xs text-muted-foreground leading-relaxed">
            All donations and chapter perks go directly between reader and writer via your chosen external site, e-wallet, or bank.
          </p>
          <Button
            type="button"
            onClick={handleSaveSupport}
            disabled={disabled || isSaving || Boolean(uploadingChannelId)}
            className="min-h-[44px] rounded-xl px-6 font-semibold whitespace-nowrap shrink-0 gap-2 shadow-md shadow-primary/20"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : justSaved ? (
              <Check className="h-4 w-4" />
            ) : (
              <HeartHandshake className="h-4 w-4" />
            )}
            {justSaved ? 'Saved Support Links' : 'Save Support & Donations'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
