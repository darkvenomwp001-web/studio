'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { isAppOwner } from '@/lib/ownership';
import {
  createDefaultNotificationAdminConfig,
  getNotificationAdminConfig,
  interpolateTemplate,
  saveNotificationAdminConfig,
  type NotificationAdminConfig,
  type NotificationFormatPreset,
  type NotificationTemplateEntry,
  type NotificationTemplateKey,
} from '@/lib/notification-templates';
import Header from '@/components/layout/Header';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import {
  isEmbeddedFrame,
  sendSelfTestPush,
  showServiceWorkerNotification,
} from '@/lib/push-client';
import {
  ArrowLeft,
  BellRing,
  CheckCircle2,
  Crown,
  Loader2,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';

const PLACEHOLDER_CHIPS: { token: string; label: string }[] = [
  { token: '{{actor}}', label: 'Sender Name' },
  { token: '{{handle}}', label: '@username' },
  { token: '{{message}}', label: 'Auto Action Text' },
  { token: '{{brand}}', label: 'Brand Name' },
  { token: '{{storyTitle}}', label: 'Story Title' },
  { token: '{{chapterTitle}}', label: 'Chapter Title' },
];

const CATEGORY_TABS: { id: string; label: string; keys?: NotificationTemplateKey[] }[] = [
  { id: 'all', label: 'All Triggers' },
  {
    id: 'stories',
    label: 'Stories & Chapters',
    keys: ['new_chapter', 'story_update', 'new_letter', 'letter_response'],
  },
  {
    id: 'social',
    label: 'Social & Mentions',
    keys: ['comment', 'comment_reply', 'mention', 'new_follower', 'reaction', 'repost'],
  },
  {
    id: 'messages',
    label: 'Chat & Broadcasts',
    keys: ['direct_message', 'announcement', 'achievement_unlocked'],
  },
];

export default function NotificationAdminPage() {
  const {
    user,
    loading,
    notificationPermission,
    enablePushNotifications,
    refreshNotificationPermission,
  } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  const { showIsland } = useDynamicIsland();

  const [isClient, setIsClient] = useState(false);
  const [config, setConfig] = useState<NotificationAdminConfig>(() =>
    createDefaultNotificationAdminConfig()
  );
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');
  const [testingKey, setTestingKey] = useState<string | null>(null);
  const [previewResults, setPreviewResults] = useState<
    Record<string, { ok: boolean; label: string } | undefined>
  >({});
  const [newFormatLabel, setNewFormatLabel] = useState('');
  const [newFormatTitle, setNewFormatTitle] = useState('{{actor}}');
  const [newFormatBody, setNewFormatBody] = useState('{{message}}');
  const [newFormatSample, setNewFormatSample] = useState('shared a new update.');
  const [addingFormat, setAddingFormat] = useState(false);

  const isOwner = isAppOwner(user);

  useEffect(() => {
    setIsClient(true);
    void refreshNotificationPermission();
  }, [refreshNotificationPermission]);

  useEffect(() => {
    if (!isClient || !isOwner) return;
    let active = true;
    setLoadingTemplates(true);
    getNotificationAdminConfig(true)
      .then((loaded) => {
        if (active) setConfig(loaded);
      })
      .finally(() => {
        if (active) setLoadingTemplates(false);
      });
    return () => {
      active = false;
    };
  }, [isClient, isOwner]);

  const templateEntries = useMemo(() => {
    const all = Object.values(config.templates);
    const cat = CATEGORY_TABS.find((c) => c.id === activeCategory);
    const byCategory = cat?.keys ? all.filter((e) => cat.keys!.includes(e.key)) : all;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byCategory;
    return byCategory.filter(
      (entry) =>
        entry.label.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.titleTemplate.toLowerCase().includes(q) ||
        entry.bodyTemplate.toLowerCase().includes(q)
    );
  }, [config.templates, activeCategory, searchQuery]);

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
            Notification Admin controls are reserved exclusively for the platform owner (@arnv).
          </p>
        </div>
        <Button onClick={() => router.push('/settings/notifications')} className="rounded-full px-8 bg-primary">
          Back to Notification Settings
        </Button>
      </div>
    );
  }

  const updateTemplateField = <K extends keyof NotificationTemplateEntry>(
    key: NotificationTemplateKey,
    field: K,
    value: NotificationTemplateEntry[K]
  ) => {
    setConfig((prev) => ({
      ...prev,
      templates: {
        ...prev.templates,
        [key]: {
          ...prev.templates[key],
          [field]: value,
        },
      },
    }));
  };

  const appendPlaceholder = (
    key: NotificationTemplateKey,
    field: 'titleTemplate' | 'bodyTemplate',
    token: string
  ) => {
    const current = config.templates[key][field];
    const separator = current && !current.endsWith(' ') ? ' ' : '';
    updateTemplateField(key, field, `${current}${separator}${token}`);
  };

  const handleSave = async (nextConfig?: NotificationAdminConfig) => {
    if (!isOwner || !user?.id) return;
    const toSave = nextConfig || config;
    setSaving(true);
    try {
      const saved = await saveNotificationAdminConfig(toSave, user.id, user.username);
      setConfig(saved);
      showIsland({
        title: 'Formats saved',
        description: 'All notification previews now use your latest format.',
        type: 'success',
      });
    } catch (err) {
      toast({
        title: 'Could not save formats',
        description: err instanceof Error ? err.message : 'Please check your connection and try again.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddCustomFormat = async () => {
    if (!isOwner || !user?.id) return;
    const cleanLabel = newFormatLabel.trim();
    if (!cleanLabel) {
      toast({ title: 'Please enter a format name.', variant: 'destructive' });
      return;
    }
    setAddingFormat(true);
    try {
      const slug = `custom_${cleanLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 32) || 'format'}_${Date.now().toString(36)}`;
      const preset: NotificationFormatPreset = {
        id: slug,
        label: cleanLabel,
        titleTemplate: newFormatTitle.trim() || '{{actor}}',
        bodyTemplate: newFormatBody.trim() || '{{message}}',
        exampleMessage: newFormatSample.trim() || 'shared a new update.',
        createdAt: new Date().toISOString(),
      };
      const newTemplateEntry: NotificationTemplateEntry = {
        key: slug as NotificationTemplateKey,
        label: cleanLabel,
        description: 'Custom notification preview format.',
        enabled: true,
        titleTemplate: preset.titleTemplate,
        bodyTemplate: preset.bodyTemplate,
        exampleMessage: preset.exampleMessage || 'shared a new update.',
      };
      const updatedConfig: NotificationAdminConfig = {
        ...config,
        customFormats: [...(config.customFormats || []), preset],
        templates: {
          ...config.templates,
          [slug]: newTemplateEntry,
        },
      };
      const saved = await saveNotificationAdminConfig(updatedConfig, user.id, user.username);
      setConfig(saved);
      setNewFormatLabel('');
      setNewFormatTitle('{{actor}}');
      setNewFormatBody('{{message}}');
      setNewFormatSample('shared a new update.');
      showIsland({
        title: 'New format saved',
        description: `"${cleanLabel}" is now saved to your previews.`,
        type: 'success',
      });
    } catch (err) {
      toast({
        title: 'Could not add format',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'destructive',
      });
    } finally {
      setAddingFormat(false);
    }
  };

  const handleDeleteCustomFormat = async (formatId: string) => {
    if (!isOwner || !user?.id) return;
    const nextTemplates = { ...config.templates };
    delete nextTemplates[formatId];
    const updatedConfig: NotificationAdminConfig = {
      ...config,
      customFormats: (config.customFormats || []).filter((f) => f.id !== formatId),
      templates: nextTemplates,
    };
    await handleSave(updatedConfig);
  };

  const handleApplyFormatToDefault = async (preset: NotificationFormatPreset) => {
    const updatedConfig: NotificationAdminConfig = {
      ...config,
      defaultTitleTemplate: preset.titleTemplate,
    };
    await handleSave(updatedConfig);
  };

  const handleResetDefaults = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    setConfig(createDefaultNotificationAdminConfig());
    setConfirmReset(false);
    toast({
      title: 'Defaults restored in editor',
      description: 'Tap Save Changes to publish the default templates live.',
    });
  };

  const handleTriggerLivePreview = async (
    entry: NotificationTemplateEntry,
    previewTitle: string,
    previewBody: string
  ) => {
    if (!isOwner || !user?.id) return;
    setTestingKey(entry.key);
    try {
      let perm = await refreshNotificationPermission();
      const embedded = isEmbeddedFrame();

      if (perm === 'default') {
        await enablePushNotifications();
        perm = await refreshNotificationPermission();
      }

      const safeTitle = (previewTitle || config.brandName || 'DVHIDEOUT').trim();
      const safeBody = (previewBody || entry.exampleMessage).trim();

      // Trigger in-app Dynamic Island banner so owner immediately sees the live alert inside the app too
      showIsland({
        title: safeTitle,
        description: safeBody,
        type: 'info',
      });

      const res = await sendSelfTestPush(user.avatarUrl, {
        title: safeTitle,
        body: safeBody,
        url: '/admin/notifications',
        tag: `admin-preview-${entry.key}-${Date.now()}`,
      });

      if (res.remoteSentCount > 0) {
        setPreviewResults((prev) => ({
          ...prev,
          [entry.key]: {
            ok: true,
            label: `Popped up via Push Service (${res.remoteSentCount} device${
              res.remoteSentCount === 1 ? '' : 's'
            })`,
          },
        }));
        toast({
          title: 'Live pop-up delivered',
          description: `Sent "${safeTitle}" via Push Service to your registered device.`,
        });
      } else {
        const directShown =
          res.localShown ||
          (await showServiceWorkerNotification({
            title: safeTitle,
            body: safeBody,
            icon: user.avatarUrl || '/pwa-192x192.png',
            url: '/admin/notifications',
            tag: `admin-preview-local-${entry.key}-${Date.now()}`,
          }));

        if (directShown) {
          setPreviewResults((prev) => ({
            ...prev,
            [entry.key]: {
              ok: true,
              label: 'Popped up in Phone / Browser Notification Bar',
            },
          }));
          toast({
            title: 'Live pop-up displayed',
            description: 'Your phone/browser notification bar displayed the preview alert.',
          });
        } else {
          const reasonMsg = embedded
            ? 'Blocked inside preview frame — open directly in Chrome/Safari to test OS pop-up.'
            : perm === 'denied'
              ? 'Browser notification permission is blocked for this site.'
              : 'No OS pop-up fired (grant notification permission in browser settings).';
          setPreviewResults((prev) => ({
            ...prev,
            [entry.key]: {
              ok: false,
              label: reasonMsg,
            },
          }));
          toast({
            title: 'System pop-up did not fire',
            description: reasonMsg,
            variant: 'destructive',
          });
        }
      }
    } finally {
      setTestingKey(null);
    }
  };

  return (
    <div className="min-h-screen w-full min-w-0 bg-background pb-32">
      <Header />

      <main className="w-full min-w-0 max-w-5xl mx-auto px-3.5 sm:px-6 pt-6 sm:pt-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              onClick={() => router.push('/settings/notifications')}
              className="gap-2 text-muted-foreground hover:text-foreground -ml-2"
            >
              <ArrowLeft className="h-4 w-4" /> Notification Settings
            </Button>
            <Button variant="ghost" asChild className="text-muted-foreground hover:text-foreground">
              <Link href="/admin">Owner Admin Hub</Link>
            </Button>
          </div>
          <Badge className="bg-primary text-primary-foreground font-semibold text-xs px-3.5 py-1.5 rounded-full gap-1.5">
            <Crown className="h-3.5 w-3.5" />
            <span>Owner Only Editor</span>
          </Badge>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-4xl font-headline font-bold tracking-tight flex items-center gap-2.5">
              <BellRing className="h-7 w-7 sm:h-8 sm:w-8 text-primary shrink-0" />
              <span>Notification Admin</span>
            </h1>
            <p className="text-sm text-muted-foreground max-w-2xl">
              Customize exact titles, message formatting, and active triggers that users receive when automatic notifications fire.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Badge
              variant={notificationPermission === 'granted' ? 'default' : 'secondary'}
              className="rounded-xl px-3 py-1.5 text-xs font-medium"
            >
              {notificationPermission === 'granted'
                ? 'Pop-Ups Allowed'
                : notificationPermission === 'denied'
                  ? 'Pop-Ups Blocked'
                  : 'Pop-Ups Not Enabled'}
            </Badge>
            <Button
              type="button"
              variant="outline"
              onClick={handleResetDefaults}
              disabled={saving || loadingTemplates}
              className="min-h-[42px] rounded-xl gap-2"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{confirmReset ? 'Click Again to Reset' : 'Reset Defaults'}</span>
            </Button>
            <Button
              type="button"
              onClick={() => handleSave()}
              disabled={saving || loadingTemplates}
              className="min-h-[42px] rounded-xl gap-2 font-semibold"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </Button>
          </div>
        </div>

        {/* Brand & Variable Legend */}
        <Card className="border-border/60 bg-card/70 backdrop-blur-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base sm:text-lg flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              <span>Global Sender Identity &amp; Smart Placeholders</span>
            </CardTitle>
            <CardDescription>
              Use placeholders below in any notification title or body so details fill in automatically when triggered.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="notif-brand-name">
                  Brand Name (<code className="font-mono text-primary">{'{{brand}}'}</code>)
                </Label>
                <Input
                  id="notif-brand-name"
                  value={config.brandName}
                  maxLength={60}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, brandName: e.target.value }))
                  }
                  placeholder="DVHIDEOUT"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="notif-default-title">Fallback Notification Title</Label>
                <Input
                  id="notif-default-title"
                  value={config.defaultTitleTemplate}
                  maxLength={120}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, defaultTitleTemplate: e.target.value }))
                  }
                  placeholder="{{actor}}"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {PLACEHOLDER_CHIPS.map((chip) => (
                <div
                  key={chip.token}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-muted/40 px-2.5 py-1 text-xs"
                >
                  <code className="font-mono font-semibold text-primary">{chip.token}</code>
                  <span className="text-muted-foreground">{chip.label}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Add Custom Preview Format */}
        <Card className="border-border/60 bg-card/70 backdrop-blur-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base sm:text-lg flex items-center gap-2">
              <Plus className="h-4 w-4 text-primary" />
              <span>Add Custom Preview Format</span>
            </CardTitle>
            <CardDescription>
              Create and save a reusable format to your default previews list. It stays saved after reloading.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="new-format-label">Format Name</Label>
                <Input
                  id="new-format-label"
                  value={newFormatLabel}
                  maxLength={80}
                  onChange={(e) => setNewFormatLabel(e.target.value)}
                  placeholder="e.g. Story Drop Alert"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-format-title">Title Format</Label>
                <Input
                  id="new-format-title"
                  value={newFormatTitle}
                  maxLength={140}
                  onChange={(e) => setNewFormatTitle(e.target.value)}
                  placeholder="{{actor}} on {{brand}}"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-format-body">Message Format</Label>
                <Input
                  id="new-format-body"
                  value={newFormatBody}
                  maxLength={280}
                  onChange={(e) => setNewFormatBody(e.target.value)}
                  placeholder="{{actor}} {{message}}"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-format-sample">Preview Sample Text</Label>
                <Input
                  id="new-format-sample"
                  value={newFormatSample}
                  maxLength={160}
                  onChange={(e) => setNewFormatSample(e.target.value)}
                  placeholder="posted a new chapter."
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                onClick={handleAddCustomFormat}
                disabled={addingFormat || saving || !newFormatLabel.trim()}
                className="min-h-[42px] rounded-xl gap-2 font-semibold"
              >
                {addingFormat ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                <span>{addingFormat ? 'Saving Format...' : 'Add & Save Format'}</span>
              </Button>
            </div>

            {(config.customFormats || []).length > 0 && (
              <div className="pt-2 border-t border-border/40 space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">Saved Custom Formats</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(config.customFormats || []).map((preset) => (
                    <div
                      key={preset.id}
                      className="rounded-xl border border-border/60 bg-muted/25 p-3 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-semibold truncate">{preset.label}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {preset.titleTemplate} · {preset.bodyTemplate}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleApplyFormatToDefault(preset)}
                          className="h-8 px-2 text-[11px] rounded-lg"
                        >
                          Use Default
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => handleDeleteCustomFormat(preset.id)}
                          aria-label={`Delete ${preset.label}`}
                          className="h-8 w-8 rounded-lg text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Filter & Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORY_TABS.map((tab) => (
              <Button
                key={tab.id}
                type="button"
                size="sm"
                variant={activeCategory === tab.id ? 'default' : 'outline'}
                onClick={() => setActiveCategory(tab.id)}
                className="rounded-xl"
              >
                {tab.label}
              </Button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter notification types..."
              className="pl-9 rounded-xl"
            />
          </div>
        </div>

        {/* Templates List */}
        {loadingTemplates ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : templateEntries.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              No notification templates match your current filter.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {templateEntries.map((entry) => {
              const previewTitle = interpolateTemplate(entry.titleTemplate, {
                actor: 'ARNV',
                handle: 'arnv',
                message: entry.exampleMessage,
                brand: config.brandName || 'DVHIDEOUT',
                storyTitle: 'Highschool Detectives',
                chapterTitle: 'Chapter 4',
              });
              const previewBody = interpolateTemplate(entry.bodyTemplate, {
                actor: 'ARNV',
                handle: 'arnv',
                message: entry.exampleMessage,
                brand: config.brandName || 'DVHIDEOUT',
                storyTitle: 'Highschool Detectives',
                chapterTitle: 'Chapter 4',
              });

              return (
                <Card
                  key={entry.key}
                  className={
                    entry.enabled
                      ? 'border-border/60 bg-card/80'
                      : 'border-border/40 bg-muted/20 opacity-75'
                  }
                >
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="text-base sm:text-lg">{entry.label}</CardTitle>
                          <Badge variant="outline" className="font-mono text-[11px] rounded-md">
                            {entry.key}
                          </Badge>
                        </div>
                        <CardDescription>{entry.description}</CardDescription>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Label htmlFor={`toggle-${entry.key}`} className="text-xs font-medium">
                          {entry.enabled ? 'Active' : 'Paused'}
                        </Label>
                        <Switch
                          id={`toggle-${entry.key}`}
                          checked={entry.enabled}
                          onCheckedChange={(checked) =>
                            updateTemplateField(entry.key, 'enabled', checked)
                          }
                        />
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <Label htmlFor={`title-${entry.key}`}>Push Title Format</Label>
                          <Input
                            id={`title-${entry.key}`}
                            value={entry.titleTemplate}
                            maxLength={140}
                            onChange={(e) =>
                              updateTemplateField(entry.key, 'titleTemplate', e.target.value)
                            }
                          />
                          <div className="flex flex-wrap gap-1">
                            {['{{actor}}', '{{handle}}', '{{brand}}'].map((tok) => (
                              <button
                                key={tok}
                                type="button"
                                onClick={() => appendPlaceholder(entry.key, 'titleTemplate', tok)}
                                className="rounded-md border border-border/60 bg-muted/40 hover:bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                              >
                                + {tok}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor={`body-${entry.key}`}>Notification Message Format</Label>
                          <Textarea
                            id={`body-${entry.key}`}
                            value={entry.bodyTemplate}
                            rows={2}
                            maxLength={280}
                            onChange={(e) =>
                              updateTemplateField(entry.key, 'bodyTemplate', e.target.value)
                            }
                          />
                          <div className="flex flex-wrap gap-1">
                            {['{{message}}', '{{actor}}', '{{handle}}', '{{brand}}'].map((tok) => (
                              <button
                                key={tok}
                                type="button"
                                onClick={() => appendPlaceholder(entry.key, 'bodyTemplate', tok)}
                                className="rounded-md border border-border/60 bg-muted/40 hover:bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                              >
                                + {tok}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Live Phone Lock-Screen Preview & Live Pop-Up Tester */}
                      <div className="rounded-2xl border border-border/60 bg-muted/30 p-3.5 flex flex-col justify-between space-y-3">
                        <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <Smartphone className="h-3.5 w-3.5 text-primary" />
                            Live User Phone Preview
                          </span>
                          <span>{entry.enabled ? 'Will deliver' : 'Paused'}</span>
                        </div>
                        <div className="rounded-xl border border-border/70 bg-background/90 p-3 shadow-sm space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-primary">
                              {config.brandName || 'DVHIDEOUT'}
                            </span>
                            <span className="text-[11px] text-muted-foreground">now</span>
                          </div>
                          <p className="text-sm font-semibold text-foreground break-words">
                            {previewTitle || 'DVHIDEOUT'}
                          </p>
                          <p className="text-xs text-muted-foreground break-words leading-relaxed">
                            {previewBody || entry.exampleMessage}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              handleTriggerLivePreview(entry, previewTitle, previewBody)
                            }
                            disabled={testingKey === entry.key}
                            className="rounded-xl gap-1.5 min-h-[38px] font-semibold"
                          >
                            {testingKey === entry.key ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {testingKey === entry.key ? 'Sending Pop-Up...' : 'Live Preview'}
                            </span>
                          </Button>

                          {previewResults[entry.key] && (
                            <span
                              className={
                                previewResults[entry.key]!.ok
                                  ? 'inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400'
                                  : 'inline-flex items-center gap-1.5 text-[11px] font-medium text-destructive'
                              }
                            >
                              {previewResults[entry.key]!.ok ? (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              ) : (
                                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                              )}
                              <span>{previewResults[entry.key]!.label}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </main>

      <BottomNavigationBar />
    </div>
  );
}
