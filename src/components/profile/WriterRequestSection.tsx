'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { auth, db } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  Feather,
  Loader2,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type {
  User as AppUser,
  WriterApplicationConfig,
  WriterRequest,
  WriterRequestAnswer,
} from '@/types';
import {
  DEFAULT_WRITER_APPLICATION_CONFIG,
  WRITER_APPLICATION_DOC_PATH,
  WRITER_EXPERIENCE_OPTIONS,
  WRITER_GENRE_OPTIONS,
  normalizeWriterApplicationConfig,
} from '@/lib/writer-application';
import { OWNER_UIDS, canWriteStories, isBannedUser } from '@/lib/ownership';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

interface WriterRequestSectionProps {
  profileUser: AppUser;
  isOwnProfile: boolean;
}

export default function WriterRequestSection({ profileUser, isOwnProfile }: WriterRequestSectionProps) {
  const { loading: authLoading } = useAuth();
  const { toast } = useToast();
  const [config, setConfig] = useState<WriterApplicationConfig>(DEFAULT_WRITER_APPLICATION_CONFIG);
  const [existingRequest, setExistingRequest] = useState<WriterRequest | null>(null);
  const [loadingRequest, setLoadingRequest] = useState(true);
  const [isEditingForm, setIsEditingForm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [penName, setPenName] = useState(profileUser.displayName || profileUser.username || '');
  const [selectedGenres, setSelectedGenres] = useState<string[]>(['Fantasy']);
  const [experienceLevel, setExperienceLevel] = useState<string>(WRITER_EXPERIENCE_OPTIONS[0]);
  const [storyPitch, setStoryPitch] = useState('');
  const [sampleExcerpt, setSampleExcerpt] = useState('');
  const [answersMap, setAnswersMap] = useState<Record<string, string>>({});

  const isWriter = canWriteStories(profileUser);
  const isBanned = isBannedUser(profileUser);

  useEffect(() => {
    const activeDb = db;
    if (!isOwnProfile || !activeDb || authLoading) {
      if (!isOwnProfile || !activeDb) setLoadingRequest(false);
      return;
    }

    const configRef = doc(activeDb, WRITER_APPLICATION_DOC_PATH[0], WRITER_APPLICATION_DOC_PATH[1]);
    const unsubConfig = onSnapshot(
      configRef,
      (snap) => {
        if (snap.exists()) {
          setConfig(normalizeWriterApplicationConfig(snap.data() as Partial<WriterApplicationConfig>));
        } else {
          setConfig(DEFAULT_WRITER_APPLICATION_CONFIG);
        }
      },
      () => {
        setConfig(DEFAULT_WRITER_APPLICATION_CONFIG);
      }
    );

    if (!auth?.currentUser || auth.currentUser.uid !== profileUser.id) {
      setLoadingRequest(false);
      return () => {
        unsubConfig();
      };
    }

    const reqRef = doc(activeDb, 'writerRequests', profileUser.id);
    const unsubReq = onSnapshot(
      reqRef,
      (snap) => {
        if (snap.exists()) {
          const data = { id: snap.id, ...snap.data() } as WriterRequest;
          setExistingRequest(data);
          setPenName(data.penName || profileUser.displayName || profileUser.username || '');
          if (Array.isArray(data.primaryGenres) && data.primaryGenres.length > 0) {
            setSelectedGenres(data.primaryGenres);
          }
          if (data.experienceLevel) {
            setExperienceLevel(data.experienceLevel);
          }
          setStoryPitch(data.storyPitch || '');
          setSampleExcerpt(data.sampleExcerpt || '');
          if (Array.isArray(data.answers)) {
            const mapped: Record<string, string> = {};
            data.answers.forEach((a) => {
              if (a.questionId) mapped[a.questionId] = a.answer || '';
            });
            setAnswersMap(mapped);
          }
        } else {
          setExistingRequest(null);
        }
        setLoadingRequest(false);
      },
      () => {
        setLoadingRequest(false);
      }
    );

    return () => {
      unsubConfig();
      unsubReq();
    };
  }, [isOwnProfile, profileUser.id, authLoading]);

  const sampleWordCount = useMemo(() => {
    const trimmed = sampleExcerpt.trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).filter(Boolean).length;
  }, [sampleExcerpt]);

  if (!isOwnProfile) {
    return null;
  }

  if (isBanned) {
    return (
      <Card className="rounded-2xl border-destructive/30 bg-destructive/5 shadow-sm">
        <CardHeader className="p-5">
          <div className="flex items-center gap-3 text-destructive">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <div>
              <CardTitle className="text-base font-headline font-bold">Publishing Restricted</CardTitle>
              <CardDescription className="text-xs text-destructive/80">
                Your account is currently suspended from submitting writer applications or publishing stories.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
      </Card>
    );
  }

  if (isWriter) {
    return null;
  }

  const toggleGenre = (genre: string) => {
    setSelectedGenres((prev) => {
      if (prev.includes(genre)) {
        return prev.length > 1 ? prev.filter((g) => g !== genre) : prev;
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), genre];
      }
      return [...prev, genre];
    });
  };

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault();
    const activeDb = db;
    if (!activeDb) return;

    if (!config.isOpen) {
      toast({
        title: 'Applications Paused',
        description: 'The owner has temporarily paused new writer applications.',
        variant: 'destructive',
      });
      return;
    }

    if (!penName.trim() || storyPitch.trim().length < 20) {
      toast({
        title: 'Complete required details',
        description: 'Provide a pen name and a story concept (at least 20 characters).',
        variant: 'destructive',
      });
      return;
    }

    if (config.requireSample && sampleWordCount < config.minSampleWords) {
      toast({
        title: 'Writing sample too short',
        description: `Please include at least ${config.minSampleWords} words in your sample excerpt.`,
        variant: 'destructive',
      });
      return;
    }

    for (const q of config.questions) {
      const answer = (answersMap[q.id] || '').trim();
      if (q.required && !answer) {
        toast({
          title: 'Missing answer',
          description: `Please answer: "${q.label}"`,
          variant: 'destructive',
        });
        return;
      }
    }

    if (!auth?.currentUser || auth.currentUser.uid !== profileUser.id) {
      toast({
        title: 'Sign in required',
        description: 'Please refresh and sign back into your account to submit your request.',
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const formattedAnswers: WriterRequestAnswer[] = config.questions.map((q) => ({
        questionId: q.id,
        questionLabel: q.label,
        answer: (answersMap[q.id] || '').trim().slice(0, 2000),
      }));

      const payload = {
        userId: auth.currentUser.uid,
        username: profileUser.username,
        displayName: profileUser.displayName || profileUser.username,
        avatarUrl: profileUser.avatarUrl || '',
        penName: penName.trim().slice(0, 80),
        primaryGenres: selectedGenres.slice(0, 3),
        experienceLevel,
        storyPitch: storyPitch.trim().slice(0, 1500),
        sampleExcerpt: sampleExcerpt.trim().slice(0, 4000),
        answers: formattedAnswers,
        status: 'pending' as const,
        adminNote: '',
        createdAt: existingRequest?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(activeDb, 'writerRequests', auth.currentUser.uid), payload);
      await updateDoc(doc(activeDb, 'users', auth.currentUser.uid), {
        writerStatus: 'pending',
        updatedAt: serverTimestamp(),
      }).catch(() => {});

      const ownerPrimaryId = OWNER_UIDS[0];
      await addDoc(collection(activeDb, 'notifications'), {
        userId: ownerPrimaryId,
        type: 'user_update',
        message: `@${profileUser.username} submitted a Writer Access application for review.`.slice(0, 480),
        link: '/admin?tab=requests',
        isRead: false,
        timestamp: serverTimestamp(),
        actor: {
          id: auth.currentUser.uid,
          username: profileUser.username,
          displayName: profileUser.displayName || profileUser.username,
          avatarUrl: profileUser.avatarUrl || '',
        },
      }).catch(() => {});

      setIsEditingForm(false);
      toast({
        title: 'Application submitted',
        description: 'Your writer request has been sent to the platform owner for review.',
      });
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code || '';
      const msg = (error as { message?: string })?.message || '';
      console.error('Writer request submission failed:', code, msg);
      toast({
        title: 'Submission failed',
        description:
          code === 'permission-denied'
            ? 'Permission denied. The updated firestore.rules may need to be deployed to Firebase.'
            : msg || 'Could not submit your writer application. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loadingRequest) {
    return (
      <Card className="rounded-2xl border-border/40 bg-card/50">
        <CardContent className="p-6 flex items-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" /> Checking Writer status...
        </CardContent>
      </Card>
    );
  }

  const showForm = !existingRequest || isEditingForm;

  return (
    <Card className="rounded-2xl border-border/50 bg-card/65 backdrop-blur-xl shadow-lg overflow-hidden">
      <CardHeader className="p-5 sm:p-6 border-b border-border/20 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <Feather className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-lg font-headline font-bold">{config.heading}</CardTitle>
            </div>
          </div>

          {existingRequest && (
            <span
              className={cn(
                'inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg border',
                existingRequest.status === 'pending' &&
                  'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
                existingRequest.status === 'declined' &&
                  'bg-destructive/10 text-destructive border-destructive/25',
                existingRequest.status === 'approved' &&
                  'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
              )}
            >
              {existingRequest.status === 'pending' && <Clock className="h-3.5 w-3.5" />}
              {existingRequest.status === 'declined' && <XCircle className="h-3.5 w-3.5" />}
              {existingRequest.status === 'approved' && <CheckCircle2 className="h-3.5 w-3.5" />}
              {existingRequest.status === 'pending'
                ? 'Pending Owner Review'
                : existingRequest.status === 'declined'
                  ? 'Request Declined'
                  : 'Approved'}
            </span>
          )}
        </div>

        <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">{config.description}</p>
      </CardHeader>

      <CardContent className="p-5 sm:p-6 space-y-5">
        {existingRequest && !isEditingForm && (
          <div className="space-y-4">
            {existingRequest.status === 'pending' && (
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 space-y-1.5">
                <p className="text-sm font-semibold text-foreground">Application under review</p>
                <p className="text-xs text-muted-foreground">
                  While waiting, you have full Reader access across DVHIDEOUT. You will be notified as soon as @arnv reviews your answers.
                </p>
              </div>
            )}

            {existingRequest.status === 'declined' && (
              <div className="rounded-xl border border-destructive/25 bg-destructive/5 p-4 space-y-2">
                <p className="text-sm font-semibold text-destructive">Application was declined</p>
                {existingRequest.adminNote ? (
                  <p className="text-xs text-foreground/90 whitespace-pre-line">
                    Owner feedback: {existingRequest.adminNote}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Your account remains a Reader account. You can update your story pitch and sample below to reapply.
                  </p>
                )}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 text-xs bg-muted/25 rounded-xl p-4 border border-border/30">
              <div>
                <span className="text-muted-foreground block">Pen Name</span>
                <span className="font-semibold text-foreground">{existingRequest.penName}</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Primary Genres</span>
                <span className="font-semibold text-foreground">
                  {existingRequest.primaryGenres?.join(', ') || 'General'}
                </span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-muted-foreground block mb-0.5">Story Concept</span>
                <p className="text-foreground/90 whitespace-pre-line">{existingRequest.storyPitch}</p>
              </div>
            </div>

            {config.isOpen && (
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsEditingForm(true)}
                  className="min-h-[44px] rounded-xl font-semibold"
                >
                  {existingRequest.status === 'declined' ? 'Revise & Reapply' : 'Edit Application Answers'}
                </Button>
              </div>
            )}
          </div>
        )}

        {showForm && (
          <>
            {!config.isOpen ? (
              <div className="rounded-xl border border-border/50 bg-muted/30 p-5 text-center space-y-1.5">
                <p className="text-sm font-semibold text-foreground">Writer Applications Are Currently Paused</p>
                <p className="text-xs text-muted-foreground">
                  You currently have a Reader account. Check back later when the owner reopens writer submissions.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmitRequest} className="space-y-5">
                {config.guidelines.trim() && (
                  <div className="rounded-xl border border-border/40 bg-muted/25 p-3.5 text-xs text-muted-foreground whitespace-pre-line leading-relaxed">
                    <span className="block font-semibold text-foreground mb-1">Submission Guidelines</span>
                    {config.guidelines}
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="writer-pen-name" className="text-xs font-semibold">
                      Author / Pen Name *
                    </Label>
                    <Input
                      id="writer-pen-name"
                      value={penName}
                      onChange={(e) => setPenName(e.target.value)}
                      placeholder="How readers will know you"
                      maxLength={80}
                      required
                      className="min-h-[44px] rounded-xl"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="writer-exp" className="text-xs font-semibold">
                      Writing Experience *
                    </Label>
                    <Select value={experienceLevel} onValueChange={setExperienceLevel}>
                      <SelectTrigger id="writer-exp" className="min-h-[44px] rounded-xl">
                        <SelectValue placeholder="Select experience level" />
                      </SelectTrigger>
                      <SelectContent>
                        {WRITER_EXPERIENCE_OPTIONS.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {opt}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Primary Genres (Select up to 3) *</Label>
                  <div className="flex flex-wrap gap-2">
                    {WRITER_GENRE_OPTIONS.map((genre) => {
                      const active = selectedGenres.includes(genre);
                      return (
                        <button
                          key={genre}
                          type="button"
                          onClick={() => toggleGenre(genre)}
                          className={cn(
                            'min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors',
                            active
                              ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                              : 'bg-background/60 text-muted-foreground border-border/60 hover:text-foreground'
                          )}
                        >
                          {genre}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="writer-pitch" className="text-xs font-semibold">
                    Planned Story Concept & Synopsis *
                  </Label>
                  <Textarea
                    id="writer-pitch"
                    value={storyPitch}
                    onChange={(e) => setStoryPitch(e.target.value)}
                    placeholder="Summarize the first story you want to publish on DVHIDEOUT..."
                    rows={3}
                    maxLength={1500}
                    required
                    className="rounded-xl resize-y"
                  />
                </div>

                {config.questions.map((question) => (
                  <div key={question.id} className="space-y-1.5">
                    <Label htmlFor={`q-${question.id}`} className="text-xs font-semibold">
                      {question.label} {question.required && '*'}
                    </Label>
                    {question.type === 'short_text' ? (
                      <Input
                        id={`q-${question.id}`}
                        value={answersMap[question.id] || ''}
                        onChange={(e) =>
                          setAnswersMap((prev) => ({ ...prev, [question.id]: e.target.value }))
                        }
                        placeholder={question.placeholder}
                        required={question.required}
                        maxLength={500}
                        className="min-h-[44px] rounded-xl"
                      />
                    ) : (
                      <Textarea
                        id={`q-${question.id}`}
                        value={answersMap[question.id] || ''}
                        onChange={(e) =>
                          setAnswersMap((prev) => ({ ...prev, [question.id]: e.target.value }))
                        }
                        placeholder={question.placeholder}
                        required={question.required}
                        rows={3}
                        maxLength={2000}
                        className="rounded-xl resize-y"
                      />
                    )}
                  </div>
                ))}

                {config.requireSample && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="writer-sample" className="text-xs font-semibold">
                        {config.samplePrompt} *
                      </Label>
                      <span
                        className={cn(
                          'text-[11px] font-medium tabular-nums',
                          sampleWordCount >= config.minSampleWords
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-muted-foreground'
                        )}
                      >
                        {sampleWordCount}/{config.minSampleWords} words min
                      </span>
                    </div>
                    <Textarea
                      id="writer-sample"
                      value={sampleExcerpt}
                      onChange={(e) => setSampleExcerpt(e.target.value)}
                      placeholder="Write or paste a brief excerpt demonstrating your style..."
                      rows={4}
                      maxLength={4000}
                      required
                      className="rounded-xl resize-y"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  {existingRequest && isEditingForm && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setIsEditingForm(false)}
                      disabled={isSubmitting}
                      className="min-h-[44px] rounded-xl"
                    >
                      Cancel
                    </Button>
                  )}
                  <Button
                    type="submit"
                    disabled={isSubmitting}
                    className="min-h-[44px] rounded-xl px-6 font-semibold"
                  >
                    {isSubmitting ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="mr-2 h-4 w-4" />
                    )}
                    {existingRequest ? 'Update Writer Request' : 'Submit Writer Application'}
                  </Button>
                </div>
              </form>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
