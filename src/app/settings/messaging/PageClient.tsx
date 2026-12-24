'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  ArrowLeft,
  Loader2,
  MessageCircle,
  CheckCheck,
  Radio,
  Clock,
  ShieldAlert,
  EyeOff,
  VolumeX,
  Image as ImageIcon,
  Smile,
  Keyboard,
  Users,
  UserCheck,
  Lock,
  Archive,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

type AuthUser = NonNullable<ReturnType<typeof useAuth>['user']>;
type MessagingPrefs = NonNullable<AuthUser['messagingSettings']>;
type MessagingKey = keyof MessagingPrefs;
type PrivacyPrefs = NonNullable<AuthUser['privacySettings']>;

interface IOSToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
}

function IOSToggle({ checked, onChange, disabled, label }: IOSToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-[31px] w-[51px] shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-[#34C759]' : 'bg-zinc-300 dark:bg-zinc-700'
      )}
    >
      <span
        className={cn(
          'pointer-events-none inline-block h-[27px] w-[27px] transform rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,0.18)] ring-0 transition duration-200 ease-in-out',
          checked ? 'translate-x-[20px]' : 'translate-x-0'
        )}
      />
    </button>
  );
}

const DEFAULT_MESSAGING_PREFS: Required<MessagingPrefs> = {
  typingIndicators: true,
  filterMessageRequests: true,
  showMessagePreview: true,
  muteSounds: false,
  autoDownloadMedia: true,
  allowReactions: true,
  archiveReadThreads: false,
};

export default function MessagingSettingsPage() {
  const { user, loading, updateUserProfile } = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  const [messagingPrefs, setMessagingPrefs] = useState<Required<MessagingPrefs>>(DEFAULT_MESSAGING_PREFS);
  const [audience, setAudience] = useState<'everyone' | 'following' | 'none'>('everyone');
  const [readReceipts, setReadReceipts] = useState(true);
  const [onlineStatus, setOnlineStatus] = useState<'everyone' | 'following' | 'none'>('everyone');
  const [lastSeen, setLastSeen] = useState<'everyone' | 'following' | 'none'>('everyone');
  const [savingKey, setSavingKey] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setMessagingPrefs({
      ...DEFAULT_MESSAGING_PREFS,
      ...(user.messagingSettings || {}),
    });
    setAudience(user.messagingPreference || 'everyone');
    setReadReceipts(user.privacySettings?.readReceipts ?? true);
    setOnlineStatus(user.privacySettings?.onlineStatus || 'everyone');
    setLastSeen(user.privacySettings?.lastSeen || 'everyone');
  }, [user]);

  const saveUpdate = async (key: string, payload: Partial<AuthUser>, rollback: () => void) => {
    if (!user) return;
    setSavingKey(key);
    try {
      await updateUserProfile(payload);
      toast({ title: 'Saved', description: 'Your chat preferences have been updated.' });
    } catch {
      rollback();
      toast({
        variant: 'destructive',
        title: 'Could not save',
        description: 'Please try again in a moment.',
      });
    } finally {
      setSavingKey(null);
    }
  };

  const updateMessagingToggle = async (key: MessagingKey, value: boolean) => {
    const prev = messagingPrefs;
    const next = { ...messagingPrefs, [key]: value };
    setMessagingPrefs(next);
    await saveUpdate(String(key), { messagingSettings: next }, () => setMessagingPrefs(prev));
  };

  const updateAudience = async (value: 'everyone' | 'following' | 'none') => {
    const prev = audience;
    setAudience(value);
    await saveUpdate('audience', { messagingPreference: value }, () => setAudience(prev));
  };

  const updatePrivacyField = async <K extends keyof PrivacyPrefs>(
    key: K,
    value: PrivacyPrefs[K],
    applyLocal: (v: PrivacyPrefs[K]) => void,
    prevValue: PrivacyPrefs[K]
  ) => {
    if (!user) return;
    applyLocal(value);
    const nextPrivacy: PrivacyPrefs = {
      ...(user.privacySettings || {}),
      [key]: value,
    };
    await saveUpdate(String(key), { privacySettings: nextPrivacy }, () => applyLocal(prevValue));
  };

  if (loading || !user) {
    return (
      <div className="flex flex-col justify-center items-center min-h-[calc(100vh-12rem)] gap-3">
        <Loader2 className="h-9 w-9 animate-spin text-primary" />
        <p className="text-xs text-muted-foreground">Loading chat settings...</p>
      </div>
    );
  }

  const audienceOptions: {
    value: 'everyone' | 'following' | 'none';
    label: string;
    desc: string;
    icon: React.ElementType;
  }[] = [
    { value: 'everyone', label: 'Everyone', desc: 'Any member can start a conversation with you.', icon: Users },
    { value: 'following', label: 'My Circles', desc: 'Only accounts in your Circle can message you directly.', icon: UserCheck },
    { value: 'none', label: 'Nobody', desc: 'Pause all new direct messages.', icon: Lock },
  ];

  const inboxRows: {
    key: MessagingKey;
    title: string;
    description: string;
    icon: React.ElementType;
    color: string;
  }[] = [
    {
      key: 'typingIndicators',
      title: 'Typing Indicator',
      description: 'Show animated dots while you are composing a reply.',
      icon: Keyboard,
      color: 'text-violet-500 bg-violet-500/10',
    },
    {
      key: 'filterMessageRequests',
      title: 'Filter Message Requests',
      description: 'Move chats from people you do not follow into a separate Requests folder.',
      icon: ShieldAlert,
      color: 'text-orange-500 bg-orange-500/10',
    },
    {
      key: 'showMessagePreview',
      title: 'Show Message Previews',
      description: 'Include message text inside alert popups and banners.',
      icon: EyeOff,
      color: 'text-pink-500 bg-pink-500/10',
    },
    {
      key: 'muteSounds',
      title: 'Mute Chat Sounds',
      description: 'Keep new message notifications silent while reading.',
      icon: VolumeX,
      color: 'text-zinc-500 bg-zinc-500/10',
    },
    {
      key: 'autoDownloadMedia',
      title: 'Auto-Load Shared Media',
      description: 'Automatically load photos and story cards inside conversations.',
      icon: ImageIcon,
      color: 'text-teal-500 bg-teal-500/10',
    },
    {
      key: 'allowReactions',
      title: 'Emoji Reactions',
      description: 'Allow quick emoji reactions on messages you send and receive.',
      icon: Smile,
      color: 'text-yellow-500 bg-yellow-500/10',
    },
    {
      key: 'archiveReadThreads',
      title: 'Auto-Archive Read Chats',
      description: 'Keep your inbox tidy by moving read conversations to Archive.',
      icon: Archive,
      color: 'text-sky-500 bg-sky-500/10',
    },
  ];

  return (
    <div className="w-full min-w-0 max-w-3xl lg:max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-28 md:pb-14 space-y-6 animate-in fade-in duration-500">
      <div className="flex justify-start">
        <Button
          variant="ghost"
          onClick={() => router.push('/settings')}
          className="-ml-2 text-muted-foreground hover:text-foreground font-bold text-xs gap-2"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Settings
        </Button>
      </div>

      <header className="rounded-3xl border border-border/60 bg-card/85 p-6 sm:p-8 space-y-2 shadow-sm">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-full">
          <MessageCircle className="h-4 w-4" />
          Chat &amp; Inbox
        </div>
        <h1 className="text-2xl sm:text-3xl font-headline font-bold text-foreground">
          Messaging Privacy &amp; Controls
        </h1>
        <p className="text-sm text-muted-foreground">
          Decide who can message you and fine-tune how your chats behave. Changes save instantly.
        </p>
      </header>

      {/* Who can message me */}
      <Card className="rounded-3xl border-border/60 bg-card/85">
        <CardHeader>
          <CardTitle className="font-headline text-lg">Who Can Message You</CardTitle>
          <CardDescription>Choose who is allowed to start a new direct message with you.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {audienceOptions.map((opt) => {
            const Icon = opt.icon;
            const active = audience === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={savingKey === 'audience'}
                onClick={() => updateAudience(opt.value)}
                className={cn(
                  'w-full flex items-center gap-3.5 p-3.5 sm:p-4 rounded-2xl border text-left transition-all',
                  active
                    ? 'border-[#34C759]/60 bg-[#34C759]/10 shadow-sm'
                    : 'border-border/60 hover:bg-muted/40'
                )}
              >
                <div
                  className={cn(
                    'p-2.5 rounded-2xl shrink-0',
                    active ? 'bg-[#34C759] text-white' : 'bg-muted text-muted-foreground'
                  )}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm text-foreground">{opt.label}</p>
                  <p className="text-xs text-muted-foreground">{opt.desc}</p>
                </div>
                <div
                  className={cn(
                    'h-5 w-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors',
                    active ? 'border-[#34C759]' : 'border-muted-foreground/30'
                  )}
                >
                  {active && <span className="h-2.5 w-2.5 rounded-full bg-[#34C759]" />}
                </div>
              </button>
            );
          })}
        </CardContent>
      </Card>

      {/* Activity & Privacy */}
      <Card className="rounded-3xl border-border/60 bg-card/85">
        <CardHeader>
          <CardTitle className="font-headline text-lg">Activity &amp; Privacy</CardTitle>
          <CardDescription>Manage what other readers can see while you chat.</CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border/50">
          <div className="flex items-center justify-between gap-4 py-4 first:pt-1">
            <div className="flex items-start gap-3 min-w-0">
              <div className="p-2.5 rounded-2xl shrink-0 text-blue-500 bg-blue-500/10">
                <CheckCheck className="h-4 w-4" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <p className="font-bold text-sm text-foreground">Read Receipts</p>
                <p className="text-xs text-muted-foreground leading-snug">
                  Let others see when you have read their message.
                </p>
              </div>
            </div>
            <IOSToggle
              checked={readReceipts}
              disabled={savingKey === 'readReceipts'}
              label="Read Receipts"
              onChange={(val) => updatePrivacyField('readReceipts', val, (v) => setReadReceipts(Boolean(v)), readReceipts)}
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="p-2.5 rounded-2xl shrink-0 text-emerald-500 bg-emerald-500/10">
                <Radio className="h-4 w-4" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <p className="font-bold text-sm text-foreground">Active Online Status</p>
                <p className="text-xs text-muted-foreground leading-snug">
                  Show a green dot when you are currently using DVHIDEOUT.
                </p>
              </div>
            </div>
            <IOSToggle
              checked={onlineStatus !== 'none'}
              disabled={savingKey === 'onlineStatus'}
              label="Active Online Status"
              onChange={(val) =>
                updatePrivacyField(
                  'onlineStatus',
                  val ? 'everyone' : 'none',
                  (v) => setOnlineStatus(v || 'everyone'),
                  onlineStatus
                )
              }
            />
          </div>

          <div className="flex items-center justify-between gap-4 py-4 last:pb-1">
            <div className="flex items-start gap-3 min-w-0">
              <div className="p-2.5 rounded-2xl shrink-0 text-amber-500 bg-amber-500/10">
                <Clock className="h-4 w-4" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <p className="font-bold text-sm text-foreground">Last Seen Time</p>
                <p className="text-xs text-muted-foreground leading-snug">
                  Display when you were last active inside your chats.
                </p>
              </div>
            </div>
            <IOSToggle
              checked={lastSeen !== 'none'}
              disabled={savingKey === 'lastSeen'}
              label="Last Seen Time"
              onChange={(val) =>
                updatePrivacyField(
                  'lastSeen',
                  val ? 'everyone' : 'none',
                  (v) => setLastSeen(v || 'everyone'),
                  lastSeen
                )
              }
            />
          </div>
        </CardContent>
      </Card>

      {/* Inbox Experience */}
      <Card className="rounded-3xl border-border/60 bg-card/85">
        <CardHeader>
          <CardTitle className="font-headline text-lg">Inbox Experience</CardTitle>
          <CardDescription>Control typing dots, filters, media, reactions, and archiving.</CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border/50">
          {inboxRows.map((row) => {
            const Icon = row.icon;
            return (
              <div key={row.key} className="flex items-center justify-between gap-4 py-4 first:pt-1 last:pb-1">
                <div className="flex items-start gap-3 min-w-0">
                  <div className={cn('p-2.5 rounded-2xl shrink-0', row.color)}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-bold text-sm text-foreground">{row.title}</p>
                    <p className="text-xs text-muted-foreground leading-snug">{row.description}</p>
                  </div>
                </div>
                <IOSToggle
                  checked={Boolean(messagingPrefs[row.key])}
                  disabled={savingKey === row.key}
                  label={row.title}
                  onChange={(val) => updateMessagingToggle(row.key, val)}
                />
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
