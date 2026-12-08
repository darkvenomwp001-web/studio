'use client';

import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent } from '@/components/ui/card';
import { Loader2, ChevronRight, UserCog, KeyRound, Sparkles, Bell, MessageCircle, Settings, Palette, Users, FileText, ShieldCheck, Info, Smartphone } from 'lucide-react';
import Link from 'next/link';
import { PWAInstallButton } from '@/components/pwa/PWAInstallButton';
import { usePWAInstall } from '@/hooks/usePWAInstall';

interface SettingsLinkProps {
  href: string;
  icon: React.ElementType;
  title: string;
  description: string;
}

const SettingsLink: React.FC<SettingsLinkProps> = ({ href, icon: Icon, title, description }) => (
  <Link href={href} className="block hover:bg-muted/50 p-3 sm:p-4 rounded-lg transition-colors">
    <div className="flex items-center min-w-0 gap-3 sm:gap-4">
      <div className="p-2 bg-muted rounded-full shrink-0">
        <Icon className="h-5 w-5 text-muted-foreground" />
      </div>
      <div className="flex-1 min-w-0">
        <h3 className="font-semibold truncate">{title}</h3>
        <p className="text-sm text-muted-foreground truncate">{description}</p>
      </div>
      <ChevronRight className="h-5 w-5 text-muted-foreground shrink-0" />
    </div>
  </Link>
);


export default function SettingsHubPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const { isInstalled, isIOS, canInstallNative } = usePWAInstall();
  
  if (loading && !user) {
    return (
      <div className="flex justify-center items-center min-h-[calc(100vh-12rem)]">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  if (!user && !loading) {
    router.push('/auth/signin');
    return null;
  }

  return (
    <div className="max-w-3xl mx-auto space-y-8 sm:space-y-10 py-6 sm:py-8 px-3.5 sm:px-6 pb-28">
      <header className="text-center">
        <h1 className="text-3xl sm:text-4xl font-headline font-bold text-primary mb-2 flex items-center justify-center gap-3">
          <Settings className="h-8 w-8 sm:h-10 sm:w-10" /> Settings
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground">Manage your account, content, and preferences.</p>
      </header>

      {!isInstalled && (canInstallNative || isIOS) && (
        <Card className="border-primary/25 bg-primary/5">
          <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2.5 rounded-xl bg-primary/15 text-primary shrink-0">
                <Smartphone className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold">Install DVHIDEOUT on your phone</h2>
                <p className="text-xs text-muted-foreground">
                  Get app-style navigation and lock-screen push notifications.
                </p>
              </div>
            </div>
            <PWAInstallButton compact />
          </CardContent>
        </Card>
      )}

      <div className="space-y-8">
        {/* Account Section */}
        <section>
          <h2 className="text-lg font-headline font-semibold mb-2 px-4">Your Account</h2>
          <Card>
            <CardContent className="p-2">
                <SettingsLink href="/settings/profile" icon={UserCog} title="Edit Profile" description="Update your avatar, username, bio, and more." />
                <SettingsLink href="/settings/account" icon={KeyRound} title="Account Details" description="Manage your email and password." />
            </CardContent>
          </Card>
        </section>

        {/* Content Management Section */}
        <section>
          <h2 className="text-lg font-headline font-semibold mb-2 px-4">Content & Management</h2>
          <Card>
            <CardContent className="p-2">
                <SettingsLink href="/settings/echoes" icon={Sparkles} title="Echoes" description="Rediscover your journey and impact." />
            </CardContent>
          </Card>
        </section>
        
        {/* Interactions & Appearance Section */}
        <section>
            <h2 className="text-lg font-headline font-semibold mb-2 px-4">Preferences</h2>
            <Card>
                 <CardContent className="p-2">
                    <SettingsLink href="/settings/notifications" icon={Bell} title="Notifications" description="Manage phone push alerts and email updates." />
                    <SettingsLink href="/settings/messaging" icon={MessageCircle} title="Messaging" description="Control who can message you." />
                    <SettingsLink href="/settings/close-friends" icon={Users} title="Close Friends" description="Manage your list for private statuses." />
                     <SettingsLink href="/settings/appearance" icon={Palette} title="Appearance" description="Customize the look and feel." />
                </CardContent>
            </Card>
        </section>

        {/* About Section */}
        <section>
          <h2 className="text-lg font-headline font-semibold mb-2 px-4">About</h2>
          <Card>
            <CardContent className="p-2">
              <SettingsLink href="/settings/terms" icon={FileText} title="Terms of Service" description="Read the rules and guidelines." />
              <SettingsLink href="/settings/privacy" icon={ShieldCheck} title="Privacy Policy" description="Learn how we handle your data." />
              <SettingsLink href="/settings/help" icon={Info} title="Help & Support" description="Get help or contact us." />
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  );
}
