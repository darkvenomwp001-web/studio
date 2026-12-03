'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  UserPlus,
  Loader2,
  Eye,
  EyeOff,
  AtSign,
  Mail,
  Lock,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { FormEvent, useState, useMemo } from 'react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import AuthShowcaseShell from '@/components/auth/AuthShowcaseShell';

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

export default function SignUpPage() {
  const { signUpWithEmailPassword, signInWithGoogle, authLoading, loading: initialAuthLoading } = useAuth();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [passwordOne, setPasswordOne] = useState('');
  const [passwordTwo, setPasswordTwo] = useState('');
  const [showPasswordOne, setShowPasswordOne] = useState(false);
  const [showPasswordTwo, setShowPasswordTwo] = useState(false);
  const { toast } = useToast();

  const isAlphanumeric = (str: string) => /[a-zA-Z]/.test(str) && /[0-9]/.test(str);

  const passwordStrength = useMemo(() => {
    if (!passwordOne) return { level: 0, label: '' };
    const hasLength = passwordOne.length >= 6;
    const hasAlphaNum = isAlphanumeric(passwordOne);
    const hasBonus = passwordOne.length >= 10 || /[^a-zA-Z0-9]/.test(passwordOne);

    if (hasLength && hasAlphaNum && hasBonus) return { level: 3, label: 'Strong' };
    if (hasLength && hasAlphaNum) return { level: 2, label: 'Ready' };
    return { level: 1, label: 'Needs 6+ chars & letter + number' };
  }, [passwordOne]);

  const passwordsMatch = passwordTwo.length > 0 && passwordOne === passwordTwo;
  const passwordsMismatch = passwordTwo.length > 0 && passwordOne !== passwordTwo;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanUsername = username.trim().replace(/\s+/g, '');
    const cleanEmail = email.trim();

    if (!cleanUsername || !cleanEmail || !passwordOne || !passwordTwo) {
      toast({ title: 'Input Required', description: 'Please fill in all fields.', variant: 'destructive' });
      return;
    }
    if (passwordOne !== passwordTwo) {
      toast({ title: 'Password Mismatch', description: 'Passwords do not match.', variant: 'destructive' });
      return;
    }
    if (passwordOne.length < 6) {
      toast({
        title: 'Weak Password',
        description: 'Password should be at least 6 characters long.',
        variant: 'destructive',
      });
      return;
    }
    if (!isAlphanumeric(passwordOne)) {
      toast({
        title: 'Password Requirements',
        description: 'Passwords must contain both letters and numbers.',
        variant: 'destructive',
      });
      return;
    }
    await signUpWithEmailPassword({ username: cleanUsername, email: cleanEmail, passwordOne });
  };

  const isAnyLoading = authLoading || initialAuthLoading;

  return (
    <AuthShowcaseShell
      mode="signup"
      showcaseKicker="Write · Save · Share"
      showcaseTitle="Your stories deserve a space of their own."
      showcaseDescription="Publish chapters, save books offline, share status updates, and build your reader community from one account."
    >
      <div className="space-y-5">
        <div className="space-y-1.5 text-center sm:text-left">
          <h1 className="text-2xl sm:text-3xl font-headline font-bold tracking-tight text-foreground">
            Create your account
          </h1>
          <p className="text-sm text-muted-foreground">
            Join readers and writers on DVHIDEOUT in seconds.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="username" className="text-xs font-semibold text-foreground/85">
              Username
            </Label>
            <div className="relative flex items-center">
              <AtSign className="absolute left-3.5 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                id="username"
                name="username"
                autoComplete="username"
                placeholder="YourCreativeHandle"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={isAnyLoading}
                className="h-12 pl-10 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] focus-visible:ring-2 focus-visible:ring-primary/40"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-xs font-semibold text-foreground/85">
              Email
            </Label>
            <div className="relative flex items-center">
              <Mail className="absolute left-3.5 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isAnyLoading}
                className="h-12 pl-10 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] focus-visible:ring-2 focus-visible:ring-primary/40"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password" className="text-xs font-semibold text-foreground/85">
              Password
            </Label>
            <div className="relative flex items-center">
              <Lock className="absolute left-3.5 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                id="password"
                name="password"
                type={showPasswordOne ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Min. 6 chars with letters & numbers"
                required
                value={passwordOne}
                onChange={(e) => setPasswordOne(e.target.value)}
                disabled={isAnyLoading}
                className="h-12 pl-10 pr-12 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] focus-visible:ring-2 focus-visible:ring-primary/40"
              />
              <button
                type="button"
                aria-label={showPasswordOne ? 'Hide password' : 'Show password'}
                onClick={() => setShowPasswordOne((prev) => !prev)}
                disabled={isAnyLoading}
                className="absolute right-0.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground transition-colors"
              >
                {showPasswordOne ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {/* Password Strength Meter */}
            {passwordOne.length > 0 ? (
              <div className="space-y-1 pt-1">
                <div className="grid grid-cols-3 gap-1.5">
                  {[1, 2, 3].map((step) => (
                    <div
                      key={step}
                      className={cn(
                        'h-1.5 rounded-full transition-colors',
                        passwordStrength.level >= step
                          ? passwordStrength.level === 1
                            ? 'bg-amber-500'
                            : passwordStrength.level === 2
                            ? 'bg-primary'
                            : 'bg-emerald-500'
                          : 'bg-black/10 dark:bg-white/10'
                      )}
                    />
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground">{passwordStrength.label}</p>
              </div>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Use 6+ characters combining letters and numbers.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirm-password" className="text-xs font-semibold text-foreground/85">
              Confirm Password
            </Label>
            <div className="relative flex items-center">
              <Lock className="absolute left-3.5 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                id="confirm-password"
                name="confirmPassword"
                type={showPasswordTwo ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Re-enter your password"
                required
                value={passwordTwo}
                onChange={(e) => setPasswordTwo(e.target.value)}
                disabled={isAnyLoading}
                className="h-12 pl-10 pr-12 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.08] dark:border-white/[0.1] focus-visible:ring-2 focus-visible:ring-primary/40"
              />
              <button
                type="button"
                aria-label={showPasswordTwo ? 'Hide confirmation password' : 'Show confirmation password'}
                onClick={() => setShowPasswordTwo((prev) => !prev)}
                disabled={isAnyLoading}
                className="absolute right-0.5 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground transition-colors"
              >
                {showPasswordTwo ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {passwordsMatch && (
              <p className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Passwords match
              </p>
            )}
            {passwordsMismatch && (
              <p className="inline-flex items-center gap-1 text-[11px] font-medium text-destructive">
                <AlertCircle className="h-3.5 w-3.5" />
                Passwords do not match
              </p>
            )}
          </div>

          <Button
            type="submit"
            disabled={isAnyLoading}
            className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-semibold shadow-lg shadow-primary/25 transition-all active:scale-[0.98]"
          >
            {authLoading && !initialAuthLoading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <UserPlus className="mr-2 h-4 w-4" />
            )}
            <span>Create Account</span>
          </Button>
        </form>

        <div className="relative flex items-center">
          <span className="flex-1 border-t border-border/60" />
          <span className="px-3 text-xs text-muted-foreground">or</span>
          <span className="flex-1 border-t border-border/60" />
        </div>

        <button
          type="button"
          onClick={() => signInWithGoogle()}
          disabled={isAnyLoading}
          className="w-full h-12 rounded-xl bg-white/75 dark:bg-white/[0.07] hover:bg-white dark:hover:bg-white/[0.12] border border-black/[0.09] dark:border-white/[0.14] text-sm font-semibold text-foreground shadow-sm flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] disabled:opacity-50"
        >
          <GoogleMark />
          <span>Continue with Google</span>
        </button>

        <div className="space-y-2 text-center text-xs text-muted-foreground">
          <p>
            Already have an account?{' '}
            <Link
              href="/auth/signin"
              className={`font-semibold text-primary hover:underline ${isAnyLoading ? 'pointer-events-none opacity-50' : ''}`}
            >
              Sign in
            </Link>
          </p>
          <p className="text-[11px] text-muted-foreground/80">
            By signing up, you agree to our{' '}
            <Link href="/settings/terms" className="underline hover:text-foreground">
              Terms
            </Link>{' '}
            and{' '}
            <Link href="/settings/privacy" className="underline hover:text-foreground">
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      </div>
    </AuthShowcaseShell>
  );
}
