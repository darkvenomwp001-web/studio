'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { LogIn, Loader2, Eye, EyeOff, AtSign, Lock } from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { FormEvent, useState, useEffect, Suspense } from 'react';
import { useToast } from '@/hooks/use-toast';
import { useSearchParams } from 'next/navigation';
import AuthShowcaseShell from '@/components/auth/AuthShowcaseShell';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c1.61-3.21 2.51-6.69 2.51-10.32z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function SignInForm() {
  const {
    signInWithEmailAndPassword,
    signInWithGoogle,
    sendPasswordResetFirebase,
    savedAccounts,
    switchAccount,
    authLoading,
    loading: initialAuthLoading,
  } = useAuth();
  const searchParams = useSearchParams();
  const [emailOrUsername, setEmailOrUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const { toast } = useToast();

  const hint = searchParams.get('hint');
  const switchHandle = searchParams.get('user');
  const isAddingAccount = searchParams.get('mode') === 'addAccount';
  const isSwitchingAccount = searchParams.get('mode') === 'switch';

  useEffect(() => {
    if (hint) {
      setEmailOrUsername(hint);
    }
  }, [hint]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!emailOrUsername.trim() || !password) {
      toast({
        title: 'Input Required',
        description: 'Please enter both email/username and password.',
        variant: 'destructive',
      });
      return;
    }
    await signInWithEmailAndPassword({ emailOrUsername: emailOrUsername.trim(), passwordOne: password });
  };

  const handleGoogleSignIn = async () => {
    await signInWithGoogle();
  };

  const handlePasswordResetRequest = async () => {
    if (!resetEmail.trim()) {
      toast({
        title: 'Email Required',
        description: 'Please enter your email address to reset your password.',
        variant: 'destructive',
      });
      return;
    }
    const success = await sendPasswordResetFirebase(resetEmail.trim());
    if (success) {
      setIsResetDialogOpen(false);
      setResetEmail('');
    }
  };

  const isAnyLoading = authLoading || initialAuthLoading;
  const quickAccounts = !hint && !isAddingAccount && !isSwitchingAccount ? savedAccounts.slice(0, 3) : [];

  return (
    <AuthShowcaseShell
      mode="signin"
      hideModeSwitch={isAddingAccount || isSwitchingAccount}
      showcaseKicker="Read · Write · Connect"
      showcaseTitle="Step back into your next chapter."
      showcaseDescription="Pick up right where you left off across devices, manage your offline library, and follow live story updates."
    >
      <AlertDialog open={isResetDialogOpen} onOpenChange={setIsResetDialogOpen}>
        <div className="space-y-6">
          <div className="space-y-1.5 text-center sm:text-left">
            <h1 className="text-2xl sm:text-3xl font-headline font-bold tracking-tight text-foreground">
              {isSwitchingAccount
                ? `Switch to @${switchHandle || hint}`
                : isAddingAccount
                  ? 'Add another account'
                  : 'Welcome back'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isSwitchingAccount
                ? `Enter your password to sign in as @${switchHandle || hint}.`
                : hint
                  ? `Ready to sign back in as @${hint}?`
                  : isAddingAccount
                    ? 'Sign in with another account for quick switching.'
                    : 'Sign in to access your library, drafts, and updates.'}
            </p>
          </div>

          {/* Quick Resume Saved Identities */}
          {quickAccounts.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Quick resume</p>
              <div className="flex flex-wrap gap-2">
                {quickAccounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    disabled={isAnyLoading}
                    onClick={() => switchAccount(acc)}
                    className="min-h-[44px] pl-1.5 pr-3 rounded-2xl bg-black/[0.04] dark:bg-white/[0.07] hover:bg-primary/10 border border-black/[0.07] dark:border-white/[0.12] flex items-center gap-2 text-xs font-semibold text-foreground transition-all active:scale-95 disabled:opacity-50"
                  >
                    <Avatar className="h-7 w-7 border border-white/60 dark:border-white/15">
                      <AvatarImage src={acc.avatarUrl} alt={acc.username} />
                      <AvatarFallback className="text-[10px] font-bold bg-primary/15 text-primary">
                        {(acc.username || 'U').substring(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="truncate max-w-[120px]">@{acc.username}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="emailOrUsername" className="text-xs font-semibold text-foreground/85">
                Email or Username
              </Label>
              <div className="relative flex items-center">
                <AtSign className="absolute left-3.5 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  id="emailOrUsername"
                  type="text"
                  autoComplete="username"
                  placeholder="you@example.com or username"
                  required
                  value={emailOrUsername}
                  onChange={(e) => {
                    setEmailOrUsername(e.target.value);
                    if (e.target.value.includes('@')) {
                      setResetEmail(e.target.value);
                    }
                  }}
                  disabled={isAnyLoading}
                  className="h-12 pl-10 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] focus-visible:ring-2 focus-visible:ring-primary/40"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-xs font-semibold text-foreground/85">
                  Password
                </Label>
                <AlertDialogTrigger asChild>
                  <button
                    type="button"
                    disabled={isAnyLoading}
                    className="text-xs font-semibold text-primary hover:underline disabled:opacity-50 min-h-[28px]"
                  >
                    Forgot password?
                  </button>
                </AlertDialogTrigger>
              </div>
              <div className="relative flex items-center">
                <Lock className="absolute left-3.5 h-4 w-4 text-muted-foreground pointer-events-none" />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isAnyLoading}
                  className="h-12 pl-10 pr-12 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] focus-visible:ring-2 focus-visible:ring-primary/40"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={isAnyLoading}
                  className="absolute right-0.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={isAnyLoading}
              className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-semibold shadow-lg shadow-primary/25 transition-all active:scale-[0.98]"
            >
              {authLoading && !initialAuthLoading && (emailOrUsername || password) ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <LogIn className="mr-2 h-4 w-4" />
              )}
              <span>{hint ? 'Resume Session' : 'Sign In'}</span>
            </Button>
          </form>

          {!isAddingAccount && (
            <>
              <div className="relative flex items-center">
                <span className="flex-1 border-t border-border/60" />
                <span className="px-3 text-xs text-muted-foreground">or</span>
                <span className="flex-1 border-t border-border/60" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isAnyLoading}
                className="w-full h-12 rounded-xl bg-white/75 dark:bg-white/[0.07] hover:bg-white dark:hover:bg-white/[0.12] border border-black/[0.09] dark:border-white/[0.14] text-sm font-semibold text-foreground shadow-sm flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] disabled:opacity-50"
              >
                {authLoading && !initialAuthLoading && !(emailOrUsername || password) ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <GoogleMark />
                )}
                <span>Continue with Google</span>
              </button>
            </>
          )}

          <p className="text-center text-xs sm:text-sm text-muted-foreground">
            New to DVHIDEOUT?{' '}
            <Link
              href="/auth/signup"
              className={`font-semibold text-primary hover:underline ${isAnyLoading ? 'pointer-events-none opacity-50' : ''}`}
            >
              Create an account
            </Link>
          </p>
        </div>

        <AlertDialogContent className="rounded-3xl bg-white/90 dark:bg-zinc-900/90 backdrop-blur-2xl border border-white/70 dark:border-white/[0.14]">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-headline">Reset your password</AlertDialogTitle>
            <AlertDialogDescription>
              Enter your email address below and we will send a password reset link.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="reset-email">Email Address</Label>
            <Input
              id="reset-email"
              type="email"
              placeholder="you@example.com"
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              disabled={authLoading}
              className="h-11 rounded-xl"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={authLoading} className="rounded-xl">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handlePasswordResetRequest}
              disabled={authLoading || !resetEmail.trim()}
              className="rounded-xl"
            >
              {authLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Send Reset Link
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AuthShowcaseShell>
  );
}

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center p-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <SignInForm />
    </Suspense>
  );
}
