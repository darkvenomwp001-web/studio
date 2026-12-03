import Link from 'next/link';
import Logo from '@/components/layout/Logo';
import { ArrowLeft } from 'lucide-react';

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative min-h-screen flex flex-col overflow-x-clip bg-background">
      {/* Subtle Ambient Light Diffusion for Glass Refraction */}
      <div aria-hidden="true" className="fixed inset-0 -z-10 pointer-events-none overflow-hidden">
        <div className="absolute -top-28 left-1/4 w-[520px] h-[520px] rounded-full bg-primary/15 dark:bg-primary/20 blur-[130px]" />
        <div className="absolute bottom-0 right-1/4 w-[460px] h-[460px] rounded-full bg-accent/15 dark:bg-accent/15 blur-[130px]" />
      </div>

      {/* Compact Top Navigation */}
      <header className="w-full max-w-6xl mx-auto flex items-center justify-between px-4 sm:px-6 pt-5 pb-2">
        <Logo />
        <Link
          href="/"
          className="min-h-[44px] px-3.5 rounded-xl inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Explore Stories</span>
        </Link>
      </header>

      {/* Main Centered Stage */}
      <main className="flex-1 flex items-center justify-center w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {children}
      </main>
    </div>
  );
}
