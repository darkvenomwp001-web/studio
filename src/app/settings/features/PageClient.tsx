'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  ArrowLeft,
  BookOpen,
  Library,
  PenTool,
  MessageCircle,
  ShieldCheck,
  CheckCircle2,
  Circle,
  ChevronDown,
  ChevronUp,
  Sparkles,
  ExternalLink,
  Lightbulb,
  RotateCcw,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface GuideStep {
  id: string;
  title: string;
  summary: string;
  details: string[];
  tip: string;
  href?: string;
  cta?: string;
}

interface GuideCategory {
  id: string;
  label: string;
  icon: React.ElementType;
  headline: string;
  description: string;
  color: string;
  steps: GuideStep[];
}

const GUIDE_CATEGORIES: GuideCategory[] = [
  {
    id: 'reading',
    label: 'Reading',
    icon: BookOpen,
    headline: 'Read comfortably, day or night',
    description: 'Everything you need to enjoy distraction-free chapters at your own pace.',
    color: 'from-orange-500/20 to-amber-500/10 text-orange-500',
    steps: [
      {
        id: 'tap-toolbar',
        title: 'Tap the screen to show or hide reading controls',
        summary: 'Keep the whole page clean while reading and bring back menus whenever you need them.',
        details: [
          'Tap once anywhere on the chapter text to reveal the top header and bottom toolbar.',
          'Tap again to hide both bars so you can focus fully on the story.',
          'Use the progress bar at the very top edge to see how close you are to the end of the chapter.',
        ],
        tip: 'Buttons, links, and chapter comments never accidentally hide your controls.',
        href: '/stories',
        cta: 'Browse Stories',
      },
      {
        id: 'text-theme',
        title: 'Customize text size, fonts, and page color',
        summary: 'Adjust spacing, page brightness, and reading width to reduce eye strain.',
        details: [
          'Open Text & Theme in the bottom toolbar to switch between Light, Warm, Dark, and Black backgrounds.',
          'Use Text Size to pick a comfortable font size, line spacing, and page width.',
          'Try Focus, Warm, Contrast, Ruler, or Paper modes to highlight the line you are reading.',
        ],
        tip: 'Turn on Lock in Reading Modes if you want to prevent accidental taps while holding your phone.',
        href: '/settings/reader',
        cta: 'Reader Preferences',
      },
      {
        id: 'chapter-sounds',
        title: 'Play background mood sounds while you read',
        summary: 'Add gentle rain, fireplace, or ambient soundscapes right inside the reader.',
        details: [
          'Open Sounds from the bottom toolbar and pick a track that matches the chapter.',
          'Slide the volume bar smoothly—changing volume keeps the sound playing without restarting.',
          'Tap again to switch tracks or mute instantly.',
        ],
        tip: 'Sounds pause automatically when you close the chapter.',
      },
    ],
  },
  {
    id: 'library',
    label: 'Library',
    icon: Library,
    headline: 'Organize every book you love',
    description: 'Keep your Current Reads, Offline Downloads, Reading Lists, and Shelf Notes in one tidy place.',
    color: 'from-blue-500/20 to-indigo-500/10 text-blue-500',
    steps: [
      {
        id: 'current-offline',
        title: 'Keep Current Reads and Offline books handy',
        summary: 'Jump back into active stories or download chapters for travel.',
        details: [
          'Open Library and stay on Current Reads to continue right where you left off.',
          'Check Available Offline to open stories you saved on your device without internet.',
          'Star your favorite books so they appear inside Saved Stories anytime.',
        ],
        tip: 'You can free up device space anytime in Storage & Downloads.',
        href: '/library',
        cta: 'Open Library',
      },
      {
        id: 'reading-lists',
        title: 'Build, rename, and share Reading Lists',
        summary: 'Group stories by mood, genre, or favorites and send lists to friends.',
        details: [
          'Switch to Reading Lists in the Library toolbar and create a custom shelf.',
          'Rename or delete a list anytime with a single tap.',
          'Share your Reading List link so others can discover the books you recommend.',
        ],
        tip: 'Create themed lists like Late Night Comfort or Weekend Binges.',
        href: '/library',
        cta: 'Manage Lists',
      },
      {
        id: 'shelf-notes',
        title: 'Write personal Shelf Notes & star ratings',
        summary: 'Keep your own review, star rating, and thoughts for any book in your library.',
        details: [
          'Tap Shelf Notes in your Library toolbar and pick a book from your shelves.',
          'Add a star rating and write what you loved, favorite quotes, or chapter thoughts.',
          'Share any Shelf Note smoothly to Status Updates or the community Feed when ready.',
        ],
        tip: 'Shelf Notes stay private until you choose to post them.',
      },
    ],
  },
  {
    id: 'writing',
    label: 'Writing',
    icon: PenTool,
    headline: 'Write, publish, and track your stories',
    description: 'A clean studio for your published books, private drafts, and reader insights.',
    color: 'from-emerald-500/20 to-teal-500/10 text-emerald-500',
    steps: [
      {
        id: 'writer-studio',
        title: 'Manage Published stories and Drafts cleanly',
        summary: 'Switch between live books and private works-in-progress with one tap.',
        details: [
          'Open Writer Studio—or tap Published Stories right from your Profile page.',
          'Use the Published and Drafts tabs at the top to stay organized.',
          'Start a new book with New Story or continue editing any chapter right away.',
        ],
        tip: 'Drafts remain completely private until you press Publish.',
        href: '/write',
        cta: 'Open Writer Studio',
      },
      {
        id: 'writer-stats',
        title: 'Check your Writer Stats & milestones',
        summary: 'See total reads, votes, top chapters, recent comments, and milestone progress.',
        details: [
          'Visit Writer Stats from Settings or Writer Studio for a live snapshot of your books.',
          'Compare your top-performing stories with visual ranking bars.',
          'Track milestones from your first published story to 1,000+ reads.',
        ],
        tip: 'Your stats update automatically whenever readers read, vote, or comment.',
        href: '/settings/echoes',
        cta: 'View Writer Stats',
      },
    ],
  },
  {
    id: 'social',
    label: 'Notes & Chat',
    icon: MessageCircle,
    headline: 'Connect through Notes, Feed, and Chat',
    description: 'Share moments with music, reply to readers, and control your inbox privacy.',
    color: 'from-pink-500/20 to-rose-500/10 text-pink-500',
    steps: [
      {
        id: 'music-notes',
        title: 'Post Status Updates & Music Notes',
        summary: 'Share a quick thought, mood, or song clip with your Circles and Moots.',
        details: [
          'Tap your Note bubble at the top of the Home page to post a short update.',
          'Attach a song snippet so visitors can listen smoothly while viewing your Note.',
          'Post Shelf Notes directly to your Status or the Feed to spark book conversations.',
        ],
        tip: 'Switching between Notes automatically stops the previous track.',
        href: '/',
        cta: 'Go to Home',
      },
      {
        id: 'chat-inbox',
        title: 'Customize your Chat & Inbox privacy',
        summary: 'Use smooth toggle switches to decide who can reach you and what they see.',
        details: [
          'Choose whether everyone, only people in your Circles, or nobody can send you messages.',
          'Turn Read Receipts, Active Status, Last Seen, and Typing Indicators on or off anytime.',
          'Filter unfamiliar message requests and mute chat notification sounds if you need quiet time.',
        ],
        tip: 'Message Previews can be turned off so private texts stay hidden on your lock screen.',
        href: '/settings/messaging',
        cta: 'Chat & Inbox Settings',
      },
    ],
  },
  {
    id: 'safety',
    label: 'Personalize & Safety',
    icon: ShieldCheck,
    headline: 'Make DVHIDEOUT feel truly yours',
    description: 'Set up your colors, alerts, email updates, and account protection in minutes.',
    color: 'from-violet-500/20 to-purple-500/10 text-violet-500',
    steps: [
      {
        id: 'appearance',
        title: 'Style your theme and bottom toolbar',
        summary: 'Switch between light mode, dark mode, accent colors, and glass toolbar styles.',
        details: [
          'Open Appearance & Toolbar to pick the look that fits your reading mood.',
          'Preview changes immediately across your app.',
          'Combine Dark mode with Warm reading pages for comfortable nighttime reading.',
        ],
        tip: 'You can always change back with one tap.',
        href: '/settings/appearance',
        cta: 'Open Appearance',
      },
      {
        id: 'email-alerts',
        title: 'Turn on real-time notifications & emails',
        summary: 'Never miss a new chapter, vote, comment reply, or message from friends.',
        details: [
          'Open Notifications & Email to choose phone alerts and email alerts separately.',
          'Use the Send Test Email button to confirm your inbox receives updates right away.',
          'If email alerts are not connected yet, a clear setup notice will let you know.',
        ],
        tip: 'Check your spam or promotions folder once if it is your first email alert.',
        href: '/settings/notifications',
        cta: 'Notification Settings',
      },
      {
        id: 'privacy-safety',
        title: 'Stay safe with blocks & privacy rules',
        summary: 'Manage blocked accounts, close friends, and mature content preferences.',
        details: [
          'Visit Safety & Privacy to control who can interact with your profile.',
          'Read our updated Privacy Policy and Rules & Terms for clear, plain-language details.',
          'Send a note through Help & Feedback whenever you need a hand.',
        ],
        tip: 'Your account email is never displayed publicly to other readers.',
        href: '/settings/safety',
        cta: 'Safety & Privacy',
      },
    ],
  },
];

const STORAGE_KEY = 'dvhideout_platform_guide_completed_v1';

export default function PlatformGuidePage() {
  const router = useRouter();
  const [activeCategoryId, setActiveCategoryId] = useState<string>(GUIDE_CATEGORIES[0].id);
  const [expandedStepId, setExpandedStepId] = useState<string | null>(GUIDE_CATEGORIES[0].steps[0].id);
  const [completedIds, setCompletedIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setCompletedIds(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleCompleted = (id: string) => {
    setCompletedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const resetProgress = () => {
    setCompletedIds([]);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const activeCategory = GUIDE_CATEGORIES.find((cat) => cat.id === activeCategoryId) || GUIDE_CATEGORIES[0];
  const totalSteps = GUIDE_CATEGORIES.reduce((acc, cat) => acc + cat.steps.length, 0);
  const doneCount = completedIds.length;
  const progressPercent = totalSteps > 0 ? Math.round((doneCount / totalSteps) * 100) : 0;

  const handleSelectCategory = (cat: GuideCategory) => {
    setActiveCategoryId(cat.id);
    setExpandedStepId(cat.steps[0]?.id || null);
  };

  return (
    <div className="w-full min-w-0 max-w-4xl lg:max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-28 md:pb-14 space-y-6 animate-in fade-in duration-500">
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          onClick={() => router.push('/settings')}
          className="-ml-2 text-muted-foreground hover:text-foreground font-bold text-xs gap-2"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Settings
        </Button>
        {doneCount > 0 && (
          <Button variant="ghost" size="sm" onClick={resetProgress} className="text-xs text-muted-foreground gap-1.5">
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Checklist
          </Button>
        )}
      </div>

      {/* Hero Progress Banner */}
      <header className="relative overflow-hidden rounded-3xl border border-border/60 bg-gradient-to-br from-primary/10 via-card/90 to-accent/10 p-6 sm:p-8 shadow-sm">
        <div className="space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-primary bg-primary/15 px-3 py-1.5 rounded-full">
            <Sparkles className="h-3.5 w-3.5" />
            Interactive Platform Guide
          </div>
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-4xl font-headline font-bold text-foreground">
              Learn DVHIDEOUT in minutes
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground max-w-2xl">
              Pick a topic below, expand any tip to explore how it works, and check off steps as you try them out.
            </p>
          </div>

          <div className="pt-2 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-foreground">
                {doneCount === totalSteps
                  ? 'You explored every tip!'
                  : `${doneCount} of ${totalSteps} tips explored`}
              </span>
              <span className="text-primary">{progressPercent}%</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-muted/70 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary to-orange-400 transition-all duration-500 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>
      </header>

      {/* Interactive Category Switcher */}
      <div className="flex overflow-x-auto gap-2 pb-1 scrollbar-hide">
        {GUIDE_CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const isSelected = cat.id === activeCategory.id;
          const catDone = cat.steps.filter((s) => completedIds.includes(s.id)).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleSelectCategory(cat)}
              className={cn(
                'flex items-center gap-2 px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-bold whitespace-nowrap transition-all duration-300 shrink-0 active:scale-95',
                isSelected
                  ? 'bg-primary text-primary-foreground border-primary shadow-md shadow-primary/20'
                  : 'bg-card/80 text-foreground border-border/60 hover:bg-muted/60'
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{cat.label}</span>
              <span
                className={cn(
                  'text-[10px] px-1.5 py-0.5 rounded-full font-bold',
                  isSelected ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground'
                )}
              >
                {catDone}/{cat.steps.length}
              </span>
            </button>
          );
        })}
      </div>

      {/* Category Panel */}
      <section
        key={activeCategory.id}
        className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300"
      >
        <div className={cn('rounded-3xl p-5 sm:p-6 bg-gradient-to-r border border-border/50', activeCategory.color)}>
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-2xl bg-background/80 shadow-sm shrink-0">
              <activeCategory.icon className="h-5 w-5" />
            </div>
            <div className="space-y-1 text-foreground">
              <h2 className="text-lg sm:text-xl font-headline font-bold">{activeCategory.headline}</h2>
              <p className="text-xs sm:text-sm text-muted-foreground">{activeCategory.description}</p>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          {activeCategory.steps.map((step, index) => {
            const isExpanded = expandedStepId === step.id;
            const isDone = completedIds.includes(step.id);

            return (
              <Card
                key={step.id}
                className={cn(
                  'rounded-3xl border transition-all duration-300 overflow-hidden',
                  isExpanded
                    ? 'border-primary/40 shadow-md bg-card'
                    : 'border-border/60 bg-card/80 hover:border-border'
                )}
              >
                <div className="flex items-center gap-3 p-4 sm:p-5">
                  <button
                    type="button"
                    aria-label={isDone ? 'Mark step incomplete' : 'Mark step complete'}
                    onClick={() => toggleCompleted(step.id)}
                    className={cn(
                      'shrink-0 transition-transform duration-200 active:scale-90',
                      isDone ? 'text-emerald-500' : 'text-muted-foreground/50 hover:text-primary'
                    )}
                  >
                    {isDone ? <CheckCircle2 className="h-6 w-6" /> : <Circle className="h-6 w-6" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setExpandedStepId(isExpanded ? null : step.id)}
                    className="flex-1 text-left min-w-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-primary/80">Step {index + 1}</span>
                        {isDone && (
                          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                            Tried it
                          </span>
                        )}
                      </div>
                      <h3
                        className={cn(
                          'text-sm sm:text-base font-headline font-bold leading-snug',
                          isDone ? 'text-muted-foreground line-through decoration-emerald-500/40' : 'text-foreground'
                        )}
                      >
                        {step.title}
                      </h3>
                      <p className="text-xs text-muted-foreground line-clamp-2">{step.summary}</p>
                    </div>
                    <span className="text-muted-foreground shrink-0">
                      {isExpanded ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                    </span>
                  </button>
                </div>

                {isExpanded && (
                  <CardContent className="px-4 sm:px-5 pb-5 pt-0 space-y-4 animate-in fade-in slide-in-from-top-1 duration-200">
                    <div className="pl-9 space-y-3 border-t border-border/40 pt-4">
                      <ul className="space-y-2 text-xs sm:text-sm text-foreground/90 leading-relaxed">
                        {step.details.map((line, i) => (
                          <li key={i} className="flex items-start gap-2.5">
                            <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>

                      <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-foreground">
                        <Lightbulb className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                        <span>
                          <strong className="font-bold">Quick Tip:</strong> {step.tip}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {step.href && step.cta && (
                          <Button asChild size="sm" className="rounded-full font-bold text-xs gap-1.5">
                            <Link href={step.href}>
                              {step.cta}
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                        )}
                        <Button
                          variant={isDone ? 'secondary' : 'outline'}
                          size="sm"
                          onClick={() => toggleCompleted(step.id)}
                          className="rounded-full font-bold text-xs"
                        >
                          {isDone ? 'Completed' : 'Mark as Tried'}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
