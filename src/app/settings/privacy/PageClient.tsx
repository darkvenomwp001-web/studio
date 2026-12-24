'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, ShieldCheck, Lock, Eye, Bell, BookOpen, Database } from 'lucide-react';
import { APP_VERSION_LABEL } from '@/lib/app-version';

interface PolicyItem {
  number: string;
  heading: string;
  paragraphs: string[];
}

interface PolicySection {
  id: string;
  icon: React.ElementType;
  title: string;
  summary: string;
  items: PolicyItem[];
}

const PRIVACY_SECTIONS: PolicySection[] = [
  {
    id: 'collection',
    icon: Database,
    title: '1. Information We Collect',
    summary: 'What details you share with us when creating an account, reading, writing, and applying for access.',
    items: [
      {
        number: '1.1',
        heading: 'Account Profile and Sign-In Details',
        paragraphs: [
          'When you register for DVHIDEOUT, we collect basic account information such as your display name, username, email address, and profile photograph. These details allow us to create your personal reading space, display your chosen identity alongside comments or stories, and help you sign back in securely from any device.',
          'Your email address is kept private from other readers and is never shown publicly on your profile page, story cards, or reading lists. We use it only for essential account recovery, security notices, and the optional notification emails you explicitly choose to receive in your settings.',
          'You may update your display name, biography, profile image, and reading preferences at any time from Edit Profile or Email & Password settings. Whenever you save a change, your updated profile is reflected across your account immediately.',
        ],
      },
      {
        number: '1.2',
        heading: 'Stories, Shelf Notes, Reading Lists, and Library Activity',
        paragraphs: [
          'DVHIDEOUT stores the creative content and personal organization tools you choose to create, including published stories, private drafts, chapters, comments, Reading Lists, Archive selections, and Shelf Notes with your personal star ratings and reflections.',
          'Private drafts, archived books, and private Shelf Notes remain visible only to you until you deliberately choose to publish a chapter or share a note to Status Updates or the community Feed. Your reading progress and bookmarked chapters are saved so you can pick up exactly where you left off.',
          'When you save a book for offline reading, a copy of the selected chapters is stored privately inside your own browser or device storage. This allows you to read smoothly without an internet connection, and you can remove downloaded stories at any time from Storage & Downloads.',
        ],
      },
      {
        number: '1.3',
        heading: 'Writer Applications and Verification Forms',
        paragraphs: [
          'If you apply for Writer Access or special community roles through our attached Google Form, your responses are collected solely for review by the DVHIDEOUT administration team. Readers do not receive editing rights to the application form, and completed responses are not shared publicly.',
          'Submission confirmations sent from the app notify the platform owner that your request is ready for review without exposing your answers to other members. You should only submit truthful information that you are comfortable having reviewed for account approval.',
          'After your application is approved or declined, we retain only the minimum status record needed to keep your account permissions accurate and prevent duplicate review requests.',
        ],
      },
    ],
  },
  {
    id: 'usage',
    icon: Eye,
    title: '2. How We Use Your Information',
    summary: 'How your preferences power reading comfort, social features, music notes, and community safety.',
    items: [
      {
        number: '2.1',
        heading: 'Personalized Reading and Library Experience',
        paragraphs: [
          'We use your saved preferences—such as font style, text size, page theme, reading mode, and line spacing—to make every chapter comfortable to read on both phones and larger screens. Your preferences follow your account so you do not have to reconfigure the reader every time you open a new book.',
          'Your Current Reads, Saved Stories, Archive, and Reading Lists are organized solely to keep your personal Library clean and easy to navigate. We do not sell your reading history or pass your personal Shelf Notes to outside advertisers.',
          'Aggregate counts such as total reads, chapter votes, and comment activity are displayed to authors inside Writer Stats so creators can understand which stories connect best with their readers.',
        ],
      },
      {
        number: '2.2',
        heading: 'Status Updates, Music Previews, and Community Feed',
        paragraphs: [
          'When you post a Status Update, attach a short music clip to a Note, or share a Shelf Note to the Feed, that content is shown to the audience you selected. Other readers can view, react to, or reply according to your safety and privacy settings.',
          'Music previews attached to Notes play directly inside the app for listening convenience and are linked only to the song details you pick when publishing the Note. We do not record audio from your microphone or monitor background listening outside the app.',
          'If you restrict your profile, block a member, or limit who can reply or send direct messages, those controls are applied automatically across your profile, Feed posts, and inbox.',
        ],
      },
    ],
  },
  {
    id: 'notifications',
    icon: Bell,
    title: '3. Notifications, Email Alerts, and Communications',
    summary: 'How push alerts, real-time email notifications, and direct messages are handled.',
    items: [
      {
        number: '3.1',
        heading: 'In-App, Push, and Email Notifications',
        paragraphs: [
          'When you turn on notifications, DVHIDEOUT sends timely updates about new chapters from authors in your Circles, replies to your comments, story votes, and direct messages. You can turn individual categories on or off whenever you like inside Notifications & Email settings.',
          'Email notifications are delivered through our secure email delivery service only when your email alerts switch is enabled and your server email connection is active. Every alert email contains a concise summary and a direct button to open the relevant page inside DVHIDEOUT.',
          'If you ever stop receiving alerts you expect, you can use the built-in test email button in Notifications & Email settings to confirm delivery immediately or switch back to in-app alerts only.',
        ],
      },
      {
        number: '3.2',
        heading: 'Direct Messages and Inbox Privacy',
        paragraphs: [
          'Messages you send in Chat & Inbox are shared strictly between the participants of that conversation. Using your Chat & Inbox settings, you can choose whether everyone, only people in your Circles, or nobody can start a new chat with you.',
          'Additional privacy toggles allow you to turn off read receipts, hide your active online dot, hide your last seen time, disable typing indicators, filter unfamiliar message requests, and hide message preview text on alerts.',
          'We review reported messages only when a member explicitly submits a safety report so we can protect the community from harassment, spam, or unwanted links.',
        ],
      },
    ],
  },
  {
    id: 'security',
    icon: Lock,
    title: '4. Security, Protection, and Storage',
    summary: 'Practical safeguards protecting your account, stories, and private drafts.',
    items: [
      {
        number: '4.1',
        heading: 'Account Protection and Secure Access',
        paragraphs: [
          'All traffic between your device and DVHIDEOUT is encrypted using modern secure web connections so passwords, drafts, and private messages cannot be intercepted in transit. Passwords are managed through industry-standard protected sign-in services and are never stored in plain text.',
          'Access rules verify your identity on every request before allowing edits to a profile, story, draft, Reading List, or private Shelf Note. Other users cannot alter your published works, inspect your private drafts, or view restricted administrative tools.',
          'We encourage you to use a unique password, sign out when using shared devices, and report any suspicious activity immediately through Help & Feedback.',
        ],
      },
      {
        number: '4.2',
        heading: 'Offline Caching and Browser Storage',
        paragraphs: [
          'To keep pages fast and allow offline reading, DVHIDEOUT saves selected story content and essential interface files in your browser storage. Offline story downloads stay local to your device and are kept separate from your online account backups.',
          'Whenever we release improvements or bug fixes, the app updates its saved files automatically so you receive the latest version without losing your saved stories or personal bookmarks.',
          'Clearing your browser data or removing downloads in Storage & Downloads will delete local offline copies without erasing your online account, published stories, or Reading Lists.',
        ],
      },
    ],
  },
  {
    id: 'rights',
    icon: BookOpen,
    title: '5. Your Privacy Choices and Controls',
    summary: 'How you can access, update, export, or remove your personal data.',
    items: [
      {
        number: '5.1',
        heading: 'Managing Visibility, Blocks, and Content Controls',
        paragraphs: [
          'You remain in full control of who sees your activity on DVHIDEOUT. Through Safety & Privacy and Chat & Inbox, you can curate Close Friends lists, mute or block disruptive accounts, control direct message access, and hide mature content from your browsing experience.',
          'Authors may edit, unpublish, archive, or delete their stories and chapters at any time. Readers may also rename, update, share, or remove their Reading Lists and Shelf Notes whenever their preferences change.',
          'Changes you make to your visibility settings take effect right away so you can adjust your comfort level without waiting for manual support approval.',
        ],
      },
      {
        number: '5.2',
        heading: 'Account Deletion and Policy Updates',
        paragraphs: [
          'If you decide to leave DVHIDEOUT, you may request account removal through Help & Feedback or your account settings. Once confirmed, your profile, private drafts, Shelf Notes, and personal settings are scheduled for permanent removal from active systems.',
          'Certain limited records—such as resolved safety reports or required administrative records—may be kept briefly when necessary to resolve disputes, protect other members, or meet legal obligations.',
          'We may update this Privacy Policy as new features are introduced. When meaningful changes occur, we update the version notice shown at the bottom of this page and summarize important updates in plain, readable language.',
        ],
      },
    ],
  },
];

export default function PrivacyPolicyPage() {
  const router = useRouter();

  return (
    <div className="w-full min-w-0 max-w-4xl lg:max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-28 md:pb-14 space-y-6 animate-in fade-in duration-500">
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

      <header className="rounded-3xl border border-border/60 bg-card/80 backdrop-blur-xl p-6 sm:p-8 space-y-3 shadow-sm">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-primary bg-primary/10 px-3 py-1.5 rounded-full">
          <ShieldCheck className="h-4 w-4" />
          Privacy Policy
        </div>
        <h1 className="text-2xl sm:text-4xl font-headline font-bold text-foreground">
          How DVHIDEOUT Protects Your Privacy
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-2xl">
          This policy explains, in clear and straightforward language, what information we collect, how we use it to power reading, writing, and community features, and the controls you have over your account.
        </p>
        <p className="text-xs font-medium text-muted-foreground/80">
          Effective Version: {APP_VERSION_LABEL} • Last Updated: December 2026
        </p>
      </header>

      <div className="space-y-6">
        {PRIVACY_SECTIONS.map((section) => {
          const Icon = section.icon;
          return (
            <Card key={section.id} className="rounded-3xl border-border/60 bg-card/80 backdrop-blur-xl shadow-sm overflow-hidden">
              <CardHeader className="pb-4 border-b border-border/40 bg-muted/20">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-2xl bg-primary/10 text-primary shrink-0">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <CardTitle className="font-headline text-lg sm:text-xl">{section.title}</CardTitle>
                    <p className="text-xs sm:text-sm text-muted-foreground">{section.summary}</p>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-5 sm:p-7 space-y-6">
                {section.items.map((item) => (
                  <article key={item.number} className="space-y-3">
                    <h3 className="text-base sm:text-lg font-headline font-bold text-foreground flex items-baseline gap-2">
                      <span className="text-primary font-bold">{item.number}</span>
                      <span>{item.heading}</span>
                    </h3>
                    <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
                      {item.paragraphs.map((paragraph, idx) => (
                        <p key={idx}>{paragraph}</p>
                      ))}
                    </div>
                  </article>
                ))}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <footer className="text-center pt-4 space-y-1">
        <p className="text-xs text-muted-foreground">
          Questions about your privacy? Visit Help &amp; Feedback in Settings anytime.
        </p>
        <p className="text-[11px] text-muted-foreground/60 font-medium">
          DVHIDEOUT • {APP_VERSION_LABEL}
        </p>
      </footer>
    </div>
  );
}
