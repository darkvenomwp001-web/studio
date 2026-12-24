'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, FileText, Feather, HeartHandshake, Shield, Scale } from 'lucide-react';
import { APP_VERSION_LABEL } from '@/lib/app-version';

interface RuleItem {
  number: string;
  heading: string;
  paragraphs: string[];
}

interface RuleSection {
  id: string;
  icon: React.ElementType;
  title: string;
  summary: string;
  items: RuleItem[];
}

const TERMS_SECTIONS: RuleSection[] = [
  {
    id: 'ownership',
    icon: Feather,
    title: '1. Original Work and Author Rights',
    summary: 'Your stories stay yours, and every creator deserves proper credit and respect.',
    items: [
      {
        number: '1.1',
        heading: 'You Retain Ownership of Your Writing',
        paragraphs: [
          'Every original story, chapter, synopsis, poem, Shelf Note, and comment you publish on DVHIDEOUT belongs to you. Posting your work here never transfers your copyright to the platform or to other members.',
          'By choosing to make a story public, you grant DVHIDEOUT permission only to display, format, cache for offline reading, and present your work inside the app so readers can discover and enjoy it comfortably across devices.',
          'If you later decide to unpublish, archive, or delete your story from Writer Studio, it is removed from public browsing and reading shelves promptly. You remain completely free to publish your original work elsewhere as well.',
        ],
      },
      {
        number: '1.2',
        heading: 'Originality and Zero Plagiarism Policy',
        paragraphs: [
          'You may only upload stories, cover artwork, excerpts, and comments that you created yourself or have clear permission to share. Copying another author’s book, translating a copyrighted work without consent, or reposting private writing is strictly prohibited.',
          'If you believe your original writing or artwork has been posted on DVHIDEOUT without permission, please contact our moderation team through Help & Feedback with a link to the work and a short description of your claim.',
          'Accounts found reposting stolen content may have affected stories removed immediately and face temporary suspension or permanent loss of Writer Access after review.',
        ],
      },
      {
        number: '1.3',
        heading: 'Drafts, Offline Reading, and Fair Use',
        paragraphs: [
          'Stories marked as Drafts remain strictly private inside your Writer Studio until you choose to publish them. Readers should never attempt to bypass privacy settings, scrape full chapters in bulk, or redistribute downloaded offline copies outside the app.',
          'Offline Library downloads are offered solely for convenient personal reading when you are away from an internet connection. Respecting authors means keeping their chapters inside the platform and supporting them through genuine reads, votes, and thoughtful comments.',
          'Quoting short passages in Shelf Notes or Highlights to celebrate a story is welcome when the author and book remain properly credited.',
        ],
      },
    ],
  },
  {
    id: 'community',
    icon: HeartHandshake,
    title: '2. Community Conduct and Kindness',
    summary: 'Expectations that keep comment sections, Status Updates, and Chat welcoming for everyone.',
    items: [
      {
        number: '2.1',
        heading: 'Respectful Discussions and Constructive Feedback',
        paragraphs: [
          'DVHIDEOUT is built as a safe home for readers and writers to share feedback, discuss favorite chapters, and celebrate storytelling together. Thoughtful critiques of plot, pacing, or characters are welcome when shared politely and constructively.',
          'Personal attacks, bullying, hate speech, threats, unwanted sexual remarks, and targeted harassment are never allowed in comments, Shelf Notes, Status Updates, Reading Lists, or direct messages.',
          'If another member makes you uncomfortable, please use the block and report tools right away so you can protect your space and alert our moderation team.',
        ],
      },
      {
        number: '2.2',
        heading: 'Mature Labels and Content Warnings',
        paragraphs: [
          'Authors who write stories containing mature themes, strong language, or sensitive topics must mark their book clearly as Mature and include helpful content warnings at the beginning of relevant chapters.',
          'Accurate labeling helps every reader choose stories that match their comfort level and ensures younger members can browse safely with content filters turned on.',
          'Stories containing illegal content, severe exploitation, or graphic depictions of real-world harm are not permitted under any circumstances and will be removed without notice.',
        ],
      },
      {
        number: '2.3',
        heading: 'Shelf Notes, Feed Posts, and Music Clips',
        paragraphs: [
          'Shelf Notes allow you to review books in your Library using personal star ratings and written reflections. When you share a Shelf Note to Status Updates or the Feed, keep your remarks focused on the story rather than attacking the author personally.',
          'Short music clips attached to Notes must remain respectful and appropriate for a shared community feed. Do not upload deceptive links, spam messages, or disruptive audio intended to mislead other members.',
          'Our team may hide or remove public posts that repeatedly violate community standards while preserving the rest of your private Library intact.',
        ],
      },
    ],
  },
  {
    id: 'accounts',
    icon: Shield,
    title: '3. Accounts, Applications, and Safety',
    summary: 'Rules for protecting your login, applying for Writer Access, and respecting platform security.',
    items: [
      {
        number: '3.1',
        heading: 'Account Responsibility and Impersonation',
        paragraphs: [
          'You are responsible for keeping your sign-in details secure and for activity that occurs under your account. Avoid sharing your password with others, and update it right away if you suspect someone else gained access.',
          'Pretending to be another writer, a platform administrator, or a public figure in order to mislead readers is not permitted. Fan accounts and parody profiles must state clearly in their display name or bio that they are unofficial.',
          'Multiple accounts used to evade a block, inflate story votes artificially, or flood comments with spam may be restricted together.',
        ],
      },
      {
        number: '3.2',
        heading: 'Writer Applications and Honest Submissions',
        paragraphs: [
          'Members who wish to unlock full publishing privileges may submit an application through our official Google Form. Applications are reviewed carefully to keep the catalog original, authentic, and well-maintained.',
          'Submitting false information, attempting to modify the application form itself, or impersonating another applicant will result in an automatic denial of access.',
          'Please remember that submitting an application does not guarantee immediate approval; once reviewed, your account status will update inside DVHIDEOUT.',
        ],
      },
      {
        number: '3.3',
        heading: 'Respecting Platform Security and Features',
        paragraphs: [
          'Members must use DVHIDEOUT strictly through its normal interface and may not attempt to interfere with site performance, bypass privacy restrictions, inspect private member records, or disrupt notifications and messaging.',
          'If you ever spot a glitch, visual error, or security concern—such as a broken toolbar, audio issue, or unexpected access message—please report it responsibly through Help & Feedback so we can resolve it promptly.',
          'We appreciate every member who helps keep the platform dependable and trustworthy for fellow readers and writers.',
        ],
      },
    ],
  },
  {
    id: 'enforcement',
    icon: Scale,
    title: '4. Moderation, Availability, and Updates',
    summary: 'How rules are applied fairly, how service updates work, and how these terms evolve.',
    items: [
      {
        number: '4.1',
        heading: 'Fair Review and Moderation Actions',
        paragraphs: [
          'When content or behavior is reported, our moderation team reviews the context carefully before taking action. Depending on the seriousness of the issue, actions may include a friendly reminder, removing a post or chapter, temporarily pausing messaging, or suspending an account.',
          'Whenever possible, we explain the reason for a moderation decision so members understand what went wrong and how to avoid similar issues in the future.',
          'If you believe a decision was made in error, you are welcome to submit a calm, factual appeal through Help & Feedback for a second look.',
        ],
      },
      {
        number: '4.2',
        heading: 'Service Reliability and Backups',
        paragraphs: [
          'We work continuously to keep DVHIDEOUT fast, stable, and enjoyable across phones, tablets, and desktop browsers. Occasionally, brief maintenance or feature updates may occur while we improve reading tools, offline support, or security.',
          'Although we take strong care to protect your stories and drafts, we always encourage authors to keep a personal backup copy of their most important long-form manuscripts on their own computer or cloud drive as well.',
          'Optional third-party services—such as email delivery or external links you click from a profile—follow their own availability schedules and privacy standards.',
        ],
      },
      {
        number: '4.3',
        heading: 'Changes to These Rules and Terms',
        paragraphs: [
          'As DVHIDEOUT grows with new reading modes, Library tools, and writing capabilities, we may update these Rules & Terms to keep them accurate, clear, and fair for everyone.',
          'Every updated edition is clearly labeled with its version and update date at the top of this page. Continuing to use DVHIDEOUT after an update means you agree to follow the revised guidelines.',
          'If you have suggestions on how to make our community rules clearer or fairer, we invite you to share your feedback anytime through Help & Feedback.',
        ],
      },
    ],
  },
];

export default function TermsPage() {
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
          <FileText className="h-4 w-4" />
          Rules &amp; Terms
        </div>
        <h1 className="text-2xl sm:text-4xl font-headline font-bold text-foreground">
          Community Guidelines &amp; Terms of Service
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground leading-relaxed max-w-2xl">
          These guidelines explain the rights you keep as a reader or author, the respect we expect across our community, and how we keep DVHIDEOUT safe, original, and enjoyable for everyone.
        </p>
        <p className="text-xs font-medium text-muted-foreground/80">
          Effective Version: {APP_VERSION_LABEL} • Last Updated: December 2026
        </p>
      </header>

      <div className="space-y-6">
        {TERMS_SECTIONS.map((section) => {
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
          Need clarification or want to report a concern? Open Help &amp; Feedback in Settings.
        </p>
        <p className="text-[11px] text-muted-foreground/60 font-medium">
          DVHIDEOUT • {APP_VERSION_LABEL}
        </p>
      </footer>
    </div>
  );
}
