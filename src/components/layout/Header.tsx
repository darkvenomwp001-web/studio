'use client';

import Link from 'next/link';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Home, Edit3, Library, Search, Mail, Bell, UserPlus, UserX, ChevronDown, LogOut, Sparkles, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useEffect, useState, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useRouter } from 'next/navigation';
import Logo from './Logo';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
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
import { cn } from '@/lib/utils';
import { Badge } from '../ui/badge';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { canWriteStories, isPremiumOrOwner } from '@/lib/ownership';

export default function Header() {
  const [mounted, setMounted] = useState(false);
  const isOnline = useOnlineStatus();
  const { user, loading, savedAccounts, switchAccount, removeSavedAccount, signOutFirebase } = useAuth(); 
  const router = useRouter();
  
  const [isSwitcherOpen, setIsSwitcherOpen] = useState(false);
  const [showHideoutPrompt, setShowHideoutPrompt] = useState(false);
  const longPressTimer = useRef<NodeJS.Timeout | null>(null);
  const longPressTriggeredRef = useRef(false);

  useEffect(() => {
    setMounted(true);
    return () => {
      if (longPressTimer.current) {
        clearTimeout(longPressTimer.current);
        longPressTimer.current = null;
      }
    };
  }, []);
  
  if (!mounted) { 
    return (
      <header className="sticky top-0 z-50 w-full bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="w-full min-w-0 max-w-[1440px] mx-auto flex h-14 md:h-16 items-center justify-between px-3 sm:px-6 lg:px-8">
           <div className="flex items-center gap-2">
             <div className="h-8 w-32 bg-muted rounded-md animate-pulse" />
           </div>
           <div className="flex items-center gap-2">
             <div className="h-10 w-10 p-2 animate-pulse"><div className="h-7 w-7 bg-muted rounded-full" /></div>
           </div>
        </div>
      </header>
    );
  }

  const handleEnd = () => {
    if (longPressTimer.current) {
        clearTimeout(longPressTimer.current);
        longPressTimer.current = null;
    }
  };

  const handleStart = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    handleEnd();
    longPressTriggeredRef.current = false;
    longPressTimer.current = setTimeout(() => {
        longPressTimer.current = null;
        if (user) {
            longPressTriggeredRef.current = true;
            setIsSwitcherOpen(true);
            if (window.navigator.vibrate) window.navigator.vibrate(20);
        }
    }, 550); 
  };

  const handleProfileClick = (e: React.MouseEvent | React.KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (!isOnline) return;

      if (longPressTriggeredRef.current) {
          longPressTriggeredRef.current = false;
          return;
      }

      handleEnd();
      if (user) {
        router.push(`/profile/${user.id}`);
      }
      setIsSwitcherOpen(false);
  };

  const displayName = user?.displayName || user?.username;
  const canAccessHideout = isPremiumOrOwner(user);

  const handleHideoutClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!isOnline) return;
    setShowHideoutPrompt(true);
  };

  const confirmEnterHideout = () => {
    setShowHideoutPrompt(false);
    router.push('/hideout-feed');
  };

  return (
    <>
    <header className="sticky top-0 z-50 w-full bg-background/95 backdrop-blur-md supports-[backdrop-filter]:bg-background/60 border-b border-border/40">
      <div className="w-full min-w-0 max-w-[1440px] mx-auto flex h-14 md:h-16 items-center justify-between gap-2 px-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3 lg:gap-4 flex-shrink-0 origin-left">
          <Logo />
          {!isOnline && (
            <Badge variant="outline" className="flex rounded-full bg-destructive/10 text-destructive border-destructive/20 gap-1.5 animate-in fade-in duration-1000 h-6 px-2.5">
               <WifiOff className="h-3 w-3" />
               <span className="text-[10px] font-semibold hidden xs:inline">Offline</span>
            </Badge>
          )}
        </div>

        <nav className="flex items-center gap-2 md:gap-2.5 lg:gap-3 min-w-0">
          <div className="hidden md:flex items-center gap-0.5 lg:gap-1 min-w-0">
            {isOnline ? (
              <Link href="/" passHref>
                <Button variant="ghost" className="flex items-center whitespace-nowrap shrink-0 md:px-2.5 lg:px-3.5 md:gap-1.5 lg:gap-2 md:text-xs lg:text-sm hover:bg-accent/50 hover:text-accent-foreground">
                  <Home className="md:h-4 md:w-4 lg:h-[18px] lg:w-[18px]" /> Home
                </Button>
              </Link>
            ) : (
              <Button variant="ghost" disabled className="flex items-center whitespace-nowrap shrink-0 md:px-2.5 lg:px-3.5 md:gap-1.5 lg:gap-2 md:text-xs lg:text-sm opacity-40 cursor-not-allowed" title="Unavailable offline">
                <Home className="md:h-4 md:w-4 lg:h-[18px] lg:w-[18px]" /> Home
              </Button>
            )}
            <Link href="/library" passHref>
              <Button variant="ghost" className="flex items-center whitespace-nowrap shrink-0 md:px-2.5 lg:px-3.5 md:gap-1.5 lg:gap-2 md:text-xs lg:text-sm hover:bg-accent/50 hover:text-accent-foreground">
                <Library className="md:h-4 md:w-4 lg:h-[18px] lg:w-[18px]" /> Library
              </Button>
            </Link>
            {isOnline ? (
              <Link href="/search" passHref>
                <Button variant="ghost" className="flex items-center whitespace-nowrap shrink-0 md:px-2.5 lg:px-3.5 md:gap-1.5 lg:gap-2 md:text-xs lg:text-sm hover:bg-accent/50 hover:text-accent-foreground">
                  <Search className="md:h-4 md:w-4 lg:h-[18px] lg:w-[18px]" /> Search
                </Button>
              </Link>
            ) : (
              <Button variant="ghost" disabled className="flex items-center whitespace-nowrap shrink-0 md:px-2.5 lg:px-3.5 md:gap-1.5 lg:gap-2 md:text-xs lg:text-sm opacity-40 cursor-not-allowed" title="Unavailable offline">
                <Search className="md:h-4 md:w-4 lg:h-[18px] lg:w-[18px]" /> Search
              </Button>
            )}
            {canWriteStories(user) && (isOnline ? (
              <Link href="/write" passHref>
                <Button variant="ghost" className="flex items-center whitespace-nowrap shrink-0 md:px-2.5 lg:px-3.5 md:gap-1.5 lg:gap-2 md:text-xs lg:text-sm hover:bg-accent/50 hover:text-accent-foreground">
                  <Edit3 className="md:h-4 md:w-4 lg:h-[18px] lg:w-[18px]" /> Write
                </Button>
              </Link>
            ) : (
              <Button variant="ghost" disabled className="flex items-center whitespace-nowrap shrink-0 md:px-2.5 lg:px-3.5 md:gap-1.5 lg:gap-2 md:text-xs lg:text-sm opacity-40 cursor-not-allowed" title="Unavailable offline">
                <Edit3 className="md:h-4 md:w-4 lg:h-[18px] lg:w-[18px]" /> Write
              </Button>
            ))}
            {user && (isOnline ? (
              <Link href="/letters" passHref>
                <Button variant="ghost" className="flex items-center whitespace-nowrap shrink-0 md:px-2.5 lg:px-3.5 md:gap-1.5 lg:gap-2 md:text-xs lg:text-sm hover:bg-accent/50 hover:text-accent-foreground">
                  <Mail className="md:h-4 md:w-4 lg:h-[18px] lg:w-[18px]" /> Letters
                </Button>
              </Link>
            ) : (
              <Button variant="ghost" disabled className="flex items-center whitespace-nowrap shrink-0 md:px-2.5 lg:px-3.5 md:gap-1.5 lg:gap-2 md:text-xs lg:text-sm opacity-40 cursor-not-allowed" title="Unavailable offline">
                <Mail className="md:h-4 md:w-4 lg:h-[18px] lg:w-[18px]" /> Letters
              </Button>
            ))}
            {isOnline ? (
              <Link href="/notifications" passHref>
                <Button variant="ghost" className="flex items-center whitespace-nowrap shrink-0 md:px-2.5 lg:px-3.5 md:gap-1.5 lg:gap-2 md:text-xs lg:text-sm hover:bg-accent/50 hover:text-accent-foreground">
                  <Bell className="md:h-4 md:w-4 lg:h-[18px] lg:w-[18px]" /> Inbox
                </Button>
              </Link>
            ) : (
              <Button variant="ghost" disabled className="flex items-center whitespace-nowrap shrink-0 md:px-2.5 lg:px-3.5 md:gap-1.5 lg:gap-2 md:text-xs lg:text-sm opacity-40 cursor-not-allowed" title="Unavailable offline">
                <Bell className="md:h-4 md:w-4 lg:h-[18px] lg:w-[18px]" /> Inbox
              </Button>
            )}
          </div>
          
          {loading ? (
            <div className="h-10 w-10 flex items-center justify-center p-2">
                <div className="h-7 w-7 bg-muted rounded-full animate-pulse" />
            </div>
          ) : user ? (
            <div className="flex items-center gap-2">
              {canAccessHideout && (
                <button
                  type="button"
                  onClick={handleHideoutClick}
                  disabled={!isOnline}
                  aria-label="Enter Hideout Lounge"
                  title={!isOnline ? 'Unavailable offline' : 'Hideout Lounge'}
                  className={cn(
                    'relative h-10 w-10 md:h-11 md:w-11 flex items-center justify-center rounded-full transition-all group shrink-0',
                    !isOnline ? 'opacity-30 cursor-not-allowed' : 'active:scale-95'
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute h-9 w-9 md:h-10 md:w-10 rounded-full bg-primary/30 blur-[2px]',
                      isOnline && 'animate-pulse'
                    )}
                  />
                  <span className="relative h-9 w-9 md:h-10 md:w-10 rounded-full bg-gradient-to-tr from-primary via-accent to-primary p-[2px] shadow-[0_0_16px_hsl(var(--primary)/0.5)] transition-transform duration-300 group-hover:scale-105 flex items-center justify-center">
                    <span className="h-full w-full rounded-full bg-black flex items-center justify-center text-white font-headline font-black text-xs md:text-sm tracking-tight shadow-inner">
                      H
                    </span>
                  </span>
                </button>
              )}
            <DropdownMenu 
              open={isSwitcherOpen} 
              onOpenChange={(open) => {
                if (!open) {
                  setIsSwitcherOpen(false);
                  longPressTriggeredRef.current = false;
                }
              }}
            >
                <DropdownMenuTrigger asChild>
                    <button 
                        className="relative h-10 w-10 md:h-11 md:w-11 rounded-full outline-none group transition-transform active:scale-95 touch-none select-none"
                        onPointerDown={handleStart}
                        onPointerUp={handleEnd}
                        onPointerLeave={handleEnd}
                        onPointerCancel={handleEnd}
                        onContextMenu={(e) => {
                          if (longPressTriggeredRef.current || longPressTimer.current) {
                            e.preventDefault();
                          }
                        }}
                        onClick={handleProfileClick}
                    >
                        <Avatar className={cn(
                          "h-full w-full border shadow-sm transition-all group-hover:border-primary/40",
                          !isOnline ? "border-destructive/40" : "border-border/40"
                        )}>
                            <AvatarImage src={user.avatarUrl} alt={displayName || 'User'} />
                            <AvatarFallback className="bg-primary/10 text-primary font-bold">{displayName ? displayName.substring(0,1).toUpperCase() : 'U'}</AvatarFallback>
                        </Avatar>
                        {savedAccounts.length > 1 && (
                            <div className="absolute -bottom-1 -right-1 bg-background border border-border/40 rounded-full p-0.5 shadow-sm text-primary group-hover:scale-110 transition-transform">
                                <ChevronDown className="h-2.5 w-2.5" />
                            </div>
                        )}
                        {!isOnline && (
                          <div className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 bg-destructive rounded-full border-2 border-background animate-pulse" />
                        )}
                    </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72 rounded-2xl border-none shadow-3xl bg-background/95 backdrop-blur-3xl p-3 animate-in zoom-in-95 duration-200">
                    <DropdownMenuLabel className="px-4 pt-4 pb-2">
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground opacity-60">Switch Account</p>
                    </DropdownMenuLabel>
                    
                    <div className="space-y-1 mb-3">
                        {savedAccounts.map((acc) => (
                            <DropdownMenuItem 
                                key={acc.id}
                                onClick={() => {
                                    if (acc.id !== user.id) {
                                        setIsSwitcherOpen(false);
                                        switchAccount(acc);
                                    }
                                }}
                                className={cn(
                                    "flex items-center gap-3 p-3 rounded-2xl cursor-pointer transition-all",
                                    acc.id === user.id ? "bg-primary/10 border-primary/20 pointer-events-none" : "hover:bg-muted/50"
                                )}
                            >
                                <div className="relative">
                                    <Avatar className="h-10 w-10 border shadow-sm">
                                        <AvatarImage src={acc.avatarUrl} />
                                        <AvatarFallback className="font-bold">{acc.username.substring(0,1).toUpperCase()}</AvatarFallback>
                                    </Avatar>
                                    {acc.id === user.id && <div className="absolute -bottom-1 -right-1 bg-primary text-white p-0.5 rounded-full ring-2 ring-background"><Sparkles className="h-2 w-2" /></div>}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="font-bold text-sm truncate">@{acc.username}</p>
                                    <p className="text-[10px] text-muted-foreground uppercase font-black truncate">{acc.displayName}</p>
                                </div>
                                {acc.id !== user.id && (
                                    <Button 
                                        variant="ghost" 
                                        size="icon" 
                                        className="h-8 w-8 rounded-full text-muted-foreground hover:text-destructive"
                                        onClick={(e) => { e.stopPropagation(); removeSavedAccount(acc.id); }}
                                    >
                                        <UserX className="h-3.5 w-3.5" />
                                    </Button>
                                )}
                            </DropdownMenuItem>
                        ))}
                    </div>

                    <DropdownMenuSeparator className="bg-border/20 mx-3" />
                    
                    <div className="p-1">
                        <DropdownMenuItem onClick={() => router.push('/auth/signin?mode=addAccount')} className="rounded-xl gap-3 p-3 font-bold text-xs uppercase tracking-widest hover:bg-primary/5 hover:text-primary transition-all">
                            <UserPlus className="h-4 w-4" />
                            Add Account
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={signOutFirebase} className="rounded-xl gap-3 p-3 font-bold text-xs uppercase tracking-widest text-destructive hover:bg-destructive/10 focus:bg-destructive/10 transition-all">
                            <LogOut className="h-4 w-4" />
                            Sign Out All
                        </DropdownMenuItem>
                    </div>
                </DropdownMenuContent>
            </DropdownMenu>
            </div>
          ) : (
            <div className="flex gap-2">
                <Link href="/auth/signin" passHref>
                    <Button variant="ghost" size="sm">Sign In</Button>
                </Link>
                <Link href="/auth/signup" passHref>
                    <Button size="sm">Join</Button>
                </Link>
            </div>
          )}
        </nav>
      </div>
    </header>

    <AlertDialog open={showHideoutPrompt} onOpenChange={setShowHideoutPrompt}>
      <AlertDialogContent
        className="rounded-[2rem] bg-zinc-950/90 border border-primary/30 text-white shadow-[0_0_60px_hsl(var(--primary)/0.3)]"
        style={{
          backdropFilter: 'blur(26px) saturate(160%)',
          WebkitBackdropFilter: 'blur(26px) saturate(160%)',
        }}
      >
        <AlertDialogHeader className="text-center space-y-3">
          <div className="mx-auto h-16 w-16 rounded-full bg-gradient-to-tr from-primary to-accent p-[2px] shadow-xl">
            <div className="h-full w-full rounded-full bg-black flex items-center justify-center text-primary font-headline font-black text-2xl">
              H
            </div>
          </div>
          <AlertDialogTitle className="text-2xl font-headline font-bold text-center">
            You are now entering at the Hideout Lounge
          </AlertDialogTitle>
          <AlertDialogDescription className="text-zinc-400 text-sm text-center">
            Step into an exclusive OLED space built for real-time Premium signals, early chapters, and private creator transmissions.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="sm:justify-center gap-3 pt-4">
          <AlertDialogCancel className="min-h-[44px] rounded-xl bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800 px-6 font-semibold">
            Stay Here
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={confirmEnterHideout}
            className="min-h-[44px] rounded-xl bg-gradient-to-r from-primary to-accent text-white font-semibold px-8 shadow-lg shadow-primary/30 hover:opacity-90 transition-opacity"
          >
            Enter Sanctuary
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}
