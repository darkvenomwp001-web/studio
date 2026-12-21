'use client';

import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent } from '@/components/ui/card';
import { 
    Loader2, 
    ChevronRight, 
    UserCog, 
    KeyRound, 
    Bell, 
    MessageCircle, 
    Settings, 
    Palette, 
    Info, 
    FileText, 
    ShieldCheck, 
    Database, 
    Shield,
    LogOut,
    BookMarked,
    ArrowLeft,
    HelpCircle,
    Star,
    Archive,
    CheckCircle2,
    Crown,
    LayoutGrid
} from 'lucide-react';
import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { APP_VERSION_LABEL } from '@/lib/app-version';
import { isAppOwner, isPremiumOrOwner } from '@/lib/ownership';

interface SettingsLinkProps {
  href: string;
  icon: React.ElementType;
  title: string;
  description: string;
  iconColor?: string;
  bgColor?: string;
  badge?: string;
}

const SettingsLink: React.FC<SettingsLinkProps> = ({ href, icon: Icon, title, description, iconColor = "text-primary", bgColor = "bg-primary/10", badge }) => (
  <Link
    href={href}
    className="group block w-full min-w-0 max-w-full hover:bg-black/[0.03] dark:hover:bg-white/[0.05] p-3 sm:p-4 rounded-2xl transition-all duration-300 border border-transparent hover:border-black/5 dark:hover:border-white/10"
  >
    <div className="flex items-center gap-3 sm:gap-4 w-full min-w-0">
      <div className={cn("p-2.5 sm:p-3 rounded-2xl group-hover:scale-105 transition-all duration-300 shadow-sm shrink-0", bgColor, iconColor)}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
          <h3 className="font-headline font-bold text-sm sm:text-base text-foreground group-hover:text-primary transition-colors break-words">
            {title}
          </h3>
          {badge && (
            <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-primary/10 text-primary shrink-0 whitespace-nowrap">
              {badge}
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground leading-snug line-clamp-2 sm:line-clamp-1 mt-0.5 break-words">
          {description}
        </p>
      </div>
      <ChevronRight className="h-4 w-4 text-muted-foreground/40 group-hover:translate-x-0.5 group-hover:text-primary transition-all shrink-0" />
    </div>
  </Link>
);

export default function SettingsHubPage() {
  const { user, loading, signOutFirebase } = useAuth();
  const router = useRouter();
  
  if (loading || !user) {
    return (
      <div className="flex flex-col justify-center items-center min-h-[calc(100vh-12rem)] gap-4 px-4">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <p className="text-xs font-medium text-muted-foreground">Loading settings...</p>
      </div>
    );
  }

  const isOwner = isAppOwner(user);
  const isPremium = isPremiumOrOwner(user);

  return (
    <div className="w-full min-w-0 max-w-4xl mx-auto box-border space-y-6 sm:space-y-8 py-5 sm:py-10 px-4 sm:px-6 pb-32 overflow-x-clip animate-in fade-in duration-500">
      <div className="flex justify-start w-full min-w-0">
        <Button 
            variant="ghost" 
            onClick={() => router.push(`/profile/${user.id}`)} 
            className="-ml-2 text-muted-foreground hover:text-foreground font-bold text-xs gap-2"
        >
            <ArrowLeft className="h-4 w-4" />
            Back to Profile
        </Button>
      </div>

      <header className="w-full min-w-0 max-w-full flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-6 p-4 sm:p-8 rounded-3xl sm:rounded-[2.5rem] bg-white/70 dark:bg-zinc-900/70 border border-white/80 dark:border-white/[0.12] shadow-[0_20px_50px_rgba(15,23,42,0.08)] backdrop-blur-2xl overflow-hidden">
        <div className="relative group shrink-0">
            <Avatar className="h-20 w-20 sm:h-28 sm:w-28 border-4 border-background shadow-2xl group-hover:scale-105 transition-transform duration-500">
                <AvatarImage src={user?.avatarUrl} alt={user?.displayName} />
                <AvatarFallback className="text-xl sm:text-2xl font-bold bg-primary/15 text-primary">
                  {user?.username?.substring(0,2).toUpperCase()}
                </AvatarFallback>
            </Avatar>
            <div className="absolute -bottom-1 -right-1 p-1.5 sm:p-2 bg-primary text-primary-foreground rounded-full border-4 border-background shadow-lg">
                <Settings className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            </div>
        </div>
        <div className="space-y-1.5 text-center sm:text-left flex-1 min-w-0 w-full">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 min-w-0">
              <h1 className="text-xl sm:text-3xl font-headline font-bold text-foreground break-words">Settings & Control Hub</h1>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
                <CheckCircle2 className="h-3 w-3" /> {APP_VERSION_LABEL} Synced
              </span>
            </div>
            <p className="text-muted-foreground text-xs sm:text-sm font-medium break-words">
              Manage your credentials, sunset automation, reading preferences, and profile appearance.
            </p>
        </div>
      </header>

      <div className="flex flex-col gap-6 sm:gap-8 w-full min-w-0">
        {/* Owner Administration (Only visible to @arnv) */}
        {isOwner && (
          <section className="space-y-2.5 w-full min-w-0">
            <h2 className="text-[10px] uppercase tracking-[0.22em] font-black text-primary px-2">Owner Control Room</h2>
            <Card className="w-full min-w-0 rounded-3xl sm:rounded-[2.5rem] border-2 border-primary/40 shadow-2xl bg-primary/5 backdrop-blur-xl overflow-hidden">
              <CardContent className="p-1.5 sm:p-2 space-y-1 min-w-0">
                  <SettingsLink href="/admin" icon={Crown} title="Admin Access Panel" description="Platform moderation, user management, and system status." iconColor="text-primary" bgColor="bg-primary/20" badge="Owner Only" />
                  <SettingsLink href="/admin/carousel" icon={LayoutGrid} title="Homepage Carousel Studio" description="Manage homepage featured banner slides and action links." iconColor="text-accent" bgColor="bg-accent/20" badge="Admin" />
              </CardContent>
            </Card>
          </section>
        )}

        {/* Exclusive Hideout Lounge (Only visible to Premium / Owner) */}
        {(isOwner || isPremium) && (
          <section className="space-y-2.5 w-full min-w-0">
            <h2 className="text-[10px] uppercase tracking-[0.22em] font-black text-accent px-2">Elite Access</h2>
            <Card className="w-full min-w-0 rounded-3xl sm:rounded-[2.5rem] border border-accent/40 shadow-xl bg-accent/5 backdrop-blur-xl overflow-hidden">
              <CardContent className="p-1.5 sm:p-2 space-y-1 min-w-0">
                  <SettingsLink href="/hideout" icon={Crown} title="The Hideout Lounge" description="Private VIP sanctuary, early releases, and executive chats." iconColor="text-accent" bgColor="bg-accent/20" badge="VIP Sanctuary" />
              </CardContent>
            </Card>
          </section>
        )}

        {/* Profile & Security */}
        <section className="space-y-2.5 w-full min-w-0">
          <h2 className="text-[10px] uppercase tracking-[0.22em] font-black text-muted-foreground/60 px-2">Account & Credentials</h2>
          <Card className="w-full min-w-0 rounded-3xl sm:rounded-[2.5rem] border border-white/75 dark:border-white/[0.12] shadow-xl bg-card/60 backdrop-blur-xl overflow-hidden">
            <CardContent className="p-1.5 sm:p-2 space-y-1 min-w-0">
                <SettingsLink href="/settings/profile" icon={UserCog} title="Edit Profile" description="Update your display name, bio, and avatar image." iconColor="text-blue-500" bgColor="bg-blue-500/10" />
                <SettingsLink href="/settings/account" icon={KeyRound} title="Email & Password" description="Secure your login credentials and security keys." iconColor="text-orange-500" bgColor="bg-orange-500/10" />
                <SettingsLink href="/settings/safety" icon={Shield} title="Safety & Privacy" description="Manage blocked users, close friends, and content filters." iconColor="text-red-500" bgColor="bg-red-500/10" />
            </CardContent>
          </Card>
        </section>

        {/* Experience & Personalization */}
        <section className="space-y-2.5 w-full min-w-0">
          <h2 className="text-[10px] uppercase tracking-[0.22em] font-black text-muted-foreground/60 px-2">Atmosphere & Reader</h2>
          <Card className="w-full min-w-0 rounded-3xl sm:rounded-[2.5rem] border border-white/75 dark:border-white/[0.12] shadow-xl bg-card/60 backdrop-blur-xl overflow-hidden">
            <CardContent className="p-1.5 sm:p-2 space-y-1 min-w-0">
                <SettingsLink 
                  href="/settings/appearance" 
                  icon={Palette} 
                  title="Appearance & Toolbar" 
                  description="Bottom toolbar liquid glass styles, custom colors, and night mode." 
                  iconColor="text-pink-500" 
                  bgColor="bg-pink-500/10" 
                  badge="New"
                />
                <SettingsLink href="/settings/reader" icon={BookMarked} title="Reader Preferences" description="Fine-tune navigation gestures, auto-scroll, and line-focus mode." iconColor="text-orange-400" bgColor="bg-orange-400/10" />
                <SettingsLink href="/settings/notifications" icon={Bell} title="Alerts & Push" description="Configure chapter alerts and activity notifications." iconColor="text-yellow-500" bgColor="bg-yellow-500/10" />
                <SettingsLink href="/settings/messaging" icon={MessageCircle} title="Chat & Inbox" description="Control who can send you direct messages and letters." iconColor="text-emerald-500" bgColor="bg-emerald-500/10" />
            </CardContent>
          </Card>
        </section>
        
        {/* Memory & Journey */}
        <section className="space-y-2.5 w-full min-w-0">
          <h2 className="text-[10px] uppercase tracking-[0.22em] font-black text-muted-foreground/60 px-2">Memory & Archives</h2>
          <Card className="w-full min-w-0 rounded-3xl sm:rounded-[2.5rem] border border-white/75 dark:border-white/[0.12] shadow-xl bg-card/60 backdrop-blur-xl overflow-hidden">
            <CardContent className="p-1.5 sm:p-2 space-y-1 min-w-0">
                <SettingsLink href="/settings/data" icon={Database} title="Storage & Memory" description="Manage offline cache, downloaded stories, and storage cleanup." iconColor="text-teal-500" bgColor="bg-teal-500/10" />
                <SettingsLink href="/settings/archives" icon={Archive} title="Archives & Hidden Nodes" description="View retracted chapters and hidden story items." iconColor="text-purple-400" bgColor="bg-purple-400/10" />
                <SettingsLink href="/settings/echoes" icon={Star} title="My Journey & Echoes" description="Review earned achievements and reading milestones." iconColor="text-amber-500" bgColor="bg-amber-500/10" />
            </CardContent>
          </Card>
        </section>

        {/* Support & Legal */}
        <section className="space-y-2.5 w-full min-w-0">
          <h2 className="text-[10px] uppercase tracking-[0.22em] font-black text-muted-foreground/60 px-2">Support & Rules</h2>
          <Card className="w-full min-w-0 rounded-3xl sm:rounded-[2.5rem] border border-white/75 dark:border-white/[0.12] shadow-xl bg-card/60 backdrop-blur-xl overflow-hidden">
            <CardContent className="p-1.5 sm:p-2 space-y-1 min-w-0">
              <SettingsLink href="/settings/features" icon={HelpCircle} title="Platform Guide" description="Overview of features, collaboration, and writing tools." iconColor="text-blue-400" bgColor="bg-blue-400/10" />
              <SettingsLink href="/settings/terms" icon={FileText} title="Rules & Terms" description="Read our community guidelines and terms of service." iconColor="text-muted-foreground" bgColor="bg-muted" />
              <SettingsLink href="/settings/privacy" icon={ShieldCheck} title="Privacy Policy" description="How your data is protected and stored." iconColor="text-muted-foreground" bgColor="bg-muted" />
              <SettingsLink href="/settings/help" icon={Info} title="Help & Feedback" description="Report issues or contact platform support." iconColor="text-muted-foreground" bgColor="bg-muted" />
            </CardContent>
          </Card>
        </section>

        <section className="pt-2 w-full min-w-0">
            <Button 
                variant="ghost" 
                onClick={signOutFirebase} 
                className="w-full max-w-full h-14 sm:h-16 rounded-2xl sm:rounded-[2rem] text-destructive hover:bg-destructive/10 hover:text-destructive font-bold uppercase text-xs tracking-[0.14em] sm:tracking-[0.2em] transition-all border border-transparent hover:border-destructive/20"
            >
                <LogOut className="mr-2 h-5 w-5 shrink-0" />
                Sign Out of DVHIDEOUT
            </Button>
        </section>
      </div>
      
      <footer className="pt-8 text-center w-full min-w-0">
        <p className="text-[10px] text-muted-foreground/40 uppercase tracking-[0.2em] sm:tracking-[0.35em] font-black break-words">
          DVHIDEOUT {APP_VERSION_LABEL.toUpperCase()} • SETTINGS HUB
        </p>
      </footer>
    </div>
  );
}
