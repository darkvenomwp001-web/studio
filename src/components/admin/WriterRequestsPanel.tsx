'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { auth, db } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type {
  User as AppUser,
  WriterApplicationConfig,
  WriterApplicationQuestion,
  WriterRequest,
} from '@/types';
import {
  DEFAULT_WRITER_APPLICATION_CONFIG,
  WRITER_APPLICATION_DOC_PATH,
  normalizeWriterApplicationConfig,
} from '@/lib/writer-application';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

type RequestFilter = 'pending' | 'approved' | 'declined' | 'all';

function formatFirestoreError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const msg = (err as { message?: string })?.message || '';
  if (code === 'permission-denied') {
    return 'Permission denied. Make sure you are signed in with the owner UID and updated firestore.rules are deployed to Firebase.';
  }
  if (code === 'not-found') {
    return 'Target record was not found in Firestore. It may have been deleted.';
  }
  if (code === 'failed-precondition') {
    return 'Database index or precondition missing. Check Firebase console details.';
  }
  if (code === 'unavailable') {
    return 'Firestore is temporarily unreachable. Check your connection and try again.';
  }
  return msg || code || 'Unexpected Firestore error.';
}

interface WriterRequestsPanelProps {
  currentAdmin: AppUser;
  externalRequests?: WriterRequest[];
  externalLoading?: boolean;
  externalError?: string | null;
}

export default function WriterRequestsPanel({
  currentAdmin,
  externalRequests,
  externalLoading,
  externalError,
}: WriterRequestsPanelProps) {
  const { loading: authLoading } = useAuth();
  const { toast } = useToast();
  const [internalRequests, setInternalRequests] = useState<WriterRequest[]>([]);
  const [internalLoading, setInternalLoading] = useState(true);
  const [internalError, setInternalError] = useState<string | null>(null);
  const [filter, setFilter] = useState<RequestFilter>('pending');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [formConfig, setFormConfig] = useState<WriterApplicationConfig>(DEFAULT_WRITER_APPLICATION_CONFIG);
  const [savingConfig, setSavingConfig] = useState(false);

  const usingExternal = externalRequests !== undefined;
  const requests = usingExternal ? externalRequests : internalRequests;
  const loading = usingExternal ? Boolean(externalLoading) : internalLoading;
  const requestsError = usingExternal ? externalError ?? null : internalError;

  useEffect(() => {
    const activeDb = db;
    if (authLoading || !activeDb || !auth?.currentUser) {
      if (!authLoading && !usingExternal) setInternalLoading(false);
      return;
    }

    let unsubReqs: (() => void) | undefined;
    if (!usingExternal) {
      const reqQuery = query(collection(activeDb, 'writerRequests'), limit(150));
      unsubReqs = onSnapshot(
        reqQuery,
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() } as WriterRequest));
          rows.sort((a, b) => {
            const tA = a.updatedAt?.toMillis?.() || a.createdAt?.toMillis?.() || 0;
            const tB = b.updatedAt?.toMillis?.() || b.createdAt?.toMillis?.() || 0;
            return tB - tA;
          });
          setInternalRequests(rows);
          setInternalError(null);
          setInternalLoading(false);
        },
        (err) => {
          console.warn('WriterRequests listener error:', err?.code || err?.message);
          setInternalError(formatFirestoreError(err));
          setInternalLoading(false);
        }
      );
    }

    const cfgRef = doc(activeDb, WRITER_APPLICATION_DOC_PATH[0], WRITER_APPLICATION_DOC_PATH[1]);
    const unsubCfg = onSnapshot(
      cfgRef,
      (snap) => {
        if (snap.exists()) {
          setFormConfig(normalizeWriterApplicationConfig(snap.data() as Partial<WriterApplicationConfig>));
        } else {
          setFormConfig(DEFAULT_WRITER_APPLICATION_CONFIG);
        }
      },
      (err) => {
        console.warn('WriterApplicationConfig listener error:', err?.code || err?.message);
        setFormConfig(DEFAULT_WRITER_APPLICATION_CONFIG);
      }
    );

    return () => {
      if (unsubReqs) unsubReqs();
      unsubCfg();
    };
  }, [authLoading, currentAdmin?.id, usingExternal]);

  const counts = useMemo(
    () => ({
      pending: requests.filter((r) => r.status === 'pending').length,
      approved: requests.filter((r) => r.status === 'approved').length,
      declined: requests.filter((r) => r.status === 'declined').length,
      all: requests.length,
    }),
    [requests]
  );

  const visibleRequests = useMemo(() => {
    if (filter === 'all') return requests;
    return requests.filter((r) => r.status === filter);
  }, [requests, filter]);

  const handleDecision = async (req: WriterRequest, decision: 'approved' | 'declined' | 'revoke') => {
    const activeDb = db;
    const activeAuthUser = auth?.currentUser;
    if (!activeDb || !activeAuthUser) {
      toast({
        title: 'Authentication required',
        description: 'Please refresh and sign in as the owner account before reviewing requests.',
        variant: 'destructive',
      });
      return;
    }

    const targetUserId = (req.userId || req.id || '').trim();
    if (!targetUserId) {
      toast({
        title: 'Invalid request',
        description: 'This application is missing an applicant user ID.',
        variant: 'destructive',
      });
      return;
    }

    setProcessingId(req.id);
    const feedback = (notesById[req.id] ?? req.adminNote ?? '').trim().slice(0, 420);
    const actorId = activeAuthUser.uid;
    const isApprove = decision === 'approved';

    try {
      const reqRef = doc(activeDb, 'writerRequests', req.id);
      const userRef = doc(activeDb, 'users', targetUserId);

      // 1. Update writerRequests record first.
      await updateDoc(reqRef, {
        status: isApprove ? 'approved' : 'declined',
        adminNote: feedback,
        reviewedBy: actorId,
        reviewedByUsername: currentAdmin.username || 'arnv',
        reviewedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // 2. Update applicant role & writerStatus on their user profile.
      let userUpdateWarning: string | null = null;
      try {
        await updateDoc(userRef, {
          role: isApprove ? 'writer' : 'reader',
          writerStatus: isApprove ? 'approved' : 'declined',
          ...(isApprove ? { writerApprovedAt: serverTimestamp() } : {}),
          updatedAt: serverTimestamp(),
        });
      } catch (userErr: unknown) {
        const uCode = (userErr as { code?: string })?.code;
        if (uCode === 'not-found') {
          userUpdateWarning = 'Decision saved, but the user profile document no longer exists.';
        } else {
          throw userErr;
        }
      }

      // 3. Send applicant notification best-effort, clamped <= 480 chars to respect firestore.rules (<= 500).
      const rawMessage = isApprove
        ? 'Congratulations! Your Writer application was approved. You can now publish stories.'
        : decision === 'revoke'
          ? 'Your Writer publishing access has been switched back to Reader.'
          : feedback
            ? `Your Writer request was declined: ${feedback}`
            : 'Your Writer request was declined. Your account remains as a Reader.';
      const safeMessage = rawMessage.slice(0, 480);

      await addDoc(collection(activeDb, 'notifications'), {
        userId: targetUserId,
        type: 'user_update',
        message: safeMessage,
        link: isApprove ? '/write' : `/profile/${targetUserId}?tab=works`,
        isRead: false,
        timestamp: serverTimestamp(),
        actor: {
          id: actorId,
          username: currentAdmin.username || 'arnv',
          displayName: currentAdmin.displayName || currentAdmin.username || 'ARNV',
          avatarUrl: currentAdmin.avatarUrl || '',
        },
      }).catch((notifErr) => {
        console.warn('Writer decision notification failed (non-fatal):', notifErr?.code || notifErr?.message);
      });

      toast({
        title:
          decision === 'approved'
            ? `Approved @${req.username} as Writer`
            : decision === 'revoke'
              ? `Reverted @${req.username} to Reader`
              : `Declined @${req.username}'s request`,
        description: userUpdateWarning || (isApprove ? 'They can now access the Writer studio and publish stories.' : undefined),
        variant: userUpdateWarning ? 'destructive' : 'default',
      });
    } catch (error) {
      console.error('Failed to process writer request:', error);
      toast({
        title: 'Could not update applicant status',
        description: formatFirestoreError(error),
        variant: 'destructive',
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleAddQuestion = () => {
    const newQ: WriterApplicationQuestion = {
      id: `q-${Date.now()}`,
      label: 'New application question',
      placeholder: 'Enter guidance placeholder...',
      type: 'long_text',
      required: true,
    };
    setFormConfig((prev) => ({ ...prev, questions: [...prev.questions, newQ] }));
  };

  const handleUpdateQuestion = (id: string, patch: Partial<WriterApplicationQuestion>) => {
    setFormConfig((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)),
    }));
  };

  const handleRemoveQuestion = (id: string) => {
    setFormConfig((prev) => {
      if (prev.questions.length <= 1) return prev;
      return { ...prev, questions: prev.questions.filter((q) => q.id !== id) };
    });
  };

  const handleSaveFormConfig = async () => {
    const activeDb = db;
    if (!activeDb || !auth?.currentUser) {
      toast({
        title: 'Authentication required',
        description: 'Sign in as the owner account before saving form settings.',
        variant: 'destructive',
      });
      return;
    }
    setSavingConfig(true);
    try {
      const normalized = normalizeWriterApplicationConfig(formConfig);
      await setDoc(doc(activeDb, WRITER_APPLICATION_DOC_PATH[0], WRITER_APPLICATION_DOC_PATH[1]), {
        ...normalized,
        updatedAt: serverTimestamp(),
        updatedBy: currentAdmin.username || 'arnv',
      });
      toast({ title: 'Writer Application form updated live across all profiles' });
    } catch (err) {
      console.error('Failed to save writer form config:', err);
      toast({
        title: 'Failed to save form settings',
        description: formatFirestoreError(err),
        variant: 'destructive',
      });
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-12 items-start">
      {/* Left Column: Applicant Review Queue */}
      <div className="lg:col-span-7 space-y-3">
        <div className="rounded-xl border border-border/50 bg-card/70 backdrop-blur-md p-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-foreground">Applicant Submissions</span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: 'pending', label: `Pending (${counts.pending})` },
                { key: 'approved', label: `Approved (${counts.approved})` },
                { key: 'declined', label: `Declined (${counts.declined})` },
                { key: 'all', label: `All (${counts.all})` },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={cn(
                  'px-2.5 py-1 rounded-md text-xs font-medium border transition-colors tabular-nums',
                  filter === item.key
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background/60 text-muted-foreground border-border/50 hover:text-foreground'
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          {requestsError && (
            <div className="rounded-xl border border-destructive/35 bg-destructive/10 p-3 flex items-start gap-2 text-xs text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{requestsError}</span>
            </div>
          )}
          {loading ? (
            <div className="rounded-xl border border-border/50 bg-card/65 p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading requests...
            </div>
          ) : visibleRequests.length === 0 ? (
            <div className="rounded-xl border border-border/50 bg-card/65 p-8 text-center text-xs text-muted-foreground">
              {requestsError ? 'Fix the permission or connection error above to view applications.' : 'No writer applications in this queue.'}
            </div>
          ) : (
            visibleRequests.map((req) => {
              const isExpanded = expandedId === req.id;
              const isBusy = processingId === req.id;
              const noteVal = notesById[req.id] ?? req.adminNote ?? '';

              return (
                <div
                  key={req.id}
                  className="rounded-xl border border-border/50 bg-card/70 backdrop-blur-md p-3.5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar className="h-9 w-9 border border-border/40 shrink-0">
                        <AvatarImage src={req.avatarUrl} alt={req.username} />
                        <AvatarFallback className="text-xs font-bold bg-primary/10 text-primary">
                          {(req.penName || req.username || '?').slice(0, 1).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            href={`/profile/${req.userId}`}
                            className="text-sm font-semibold text-foreground hover:text-primary truncate"
                          >
                            {req.penName}
                          </Link>
                          <span className="text-xs text-muted-foreground">@{req.username}</span>
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded border',
                              req.status === 'pending' && 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
                              req.status === 'approved' && 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
                              req.status === 'declined' && 'bg-destructive/10 text-destructive border-destructive/25'
                            )}
                          >
                            {req.status === 'pending' && <Clock className="h-3 w-3" />}
                            {req.status === 'approved' && <CheckCircle2 className="h-3 w-3" />}
                            {req.status === 'declined' && <XCircle className="h-3 w-3" />}
                            <span className="capitalize">{req.status}</span>
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {req.primaryGenres?.join(', ') || 'General'} · {req.experienceLevel}
                        </p>
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setExpandedId(isExpanded ? null : req.id)}
                      className="h-8 rounded-lg text-xs gap-1"
                    >
                      <Eye className="h-3.5 w-3.5" /> {isExpanded ? 'Hide Answers' : 'Review Answers'}
                    </Button>
                  </div>

                  {isExpanded && (
                    <div className="space-y-3 pt-2 border-t border-border/30 text-xs">
                      <div className="rounded-lg bg-muted/30 p-3 space-y-1">
                        <span className="font-semibold text-foreground block">Planned Story Concept</span>
                        <p className="text-foreground/90 whitespace-pre-line leading-relaxed">{req.storyPitch}</p>
                      </div>

                      {req.answers?.map((ans, idx) => (
                        <div key={ans.questionId || idx} className="rounded-lg bg-muted/20 p-3 space-y-1 border border-border/30">
                          <span className="font-semibold text-muted-foreground block">{ans.questionLabel}</span>
                          <p className="text-foreground whitespace-pre-line leading-relaxed">{ans.answer || '—'}</p>
                        </div>
                      ))}

                      {req.sampleExcerpt && (
                        <div className="rounded-lg bg-muted/20 p-3 space-y-1 border border-border/30">
                          <span className="font-semibold text-muted-foreground block">Writing Sample Excerpt</span>
                          <p className="text-foreground whitespace-pre-line leading-relaxed">{req.sampleExcerpt}</p>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <Label htmlFor={`note-${req.id}`} className="text-xs font-semibold">
                          Owner Feedback / Decision Note
                        </Label>
                        <Textarea
                          id={`note-${req.id}`}
                          value={noteVal}
                          onChange={(e) => setNotesById((prev) => ({ ...prev, [req.id]: e.target.value }))}
                          placeholder="Optional feedback shown to applicant (especially helpful when declining)..."
                          rows={2}
                          maxLength={600}
                          className="rounded-lg text-xs resize-none"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {req.status === 'approved' ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleDecision(req, 'revoke')}
                            className="h-8 rounded-lg text-xs gap-1 text-destructive"
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Revert to Reader
                          </Button>
                        ) : (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => handleDecision(req, 'declined')}
                              className="h-8 rounded-lg text-xs gap-1 text-destructive hover:bg-destructive/10 hover:text-destructive"
                            >
                              <XCircle className="h-3.5 w-3.5" /> Decline (Keep Reader)
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => handleDecision(req, 'approved')}
                              className="h-8 rounded-lg text-xs gap-1"
                            >
                              {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                              Approve as Writer
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right Column: Live Owner-Managed Form Builder */}
      <div className="lg:col-span-5 rounded-xl border border-border/50 bg-card/70 backdrop-blur-md p-4 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/30">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary" />
            <div>
              <h3 className="text-sm font-headline font-bold">Profile Form Manager</h3>
              <p className="text-[11px] text-muted-foreground">Owner controls questions & eligibility</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium">{formConfig.isOpen ? 'Open' : 'Paused'}</span>
            <Switch
              checked={formConfig.isOpen}
              onCheckedChange={(checked) => setFormConfig((prev) => ({ ...prev, isOpen: checked }))}
              aria-label="Toggle writer applications open"
            />
          </div>
        </div>

        <div className="space-y-3 text-xs">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Form Heading</Label>
            <Input
              value={formConfig.heading}
              onChange={(e) => setFormConfig((prev) => ({ ...prev, heading: e.target.value }))}
              className="h-9 rounded-lg text-xs"
              maxLength={100}
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Form Description</Label>
            <Textarea
              value={formConfig.description}
              onChange={(e) => setFormConfig((prev) => ({ ...prev, description: e.target.value }))}
              rows={2}
              className="rounded-lg text-xs resize-none"
              maxLength={400}
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Guidelines</Label>
            <Textarea
              value={formConfig.guidelines}
              onChange={(e) => setFormConfig((prev) => ({ ...prev, guidelines: e.target.value }))}
              rows={3}
              className="rounded-lg text-xs resize-none"
              maxLength={800}
            />
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-border/40 bg-muted/20 p-2.5">
            <div>
              <span className="font-semibold block">Require Sample Excerpt</span>
              <span className="text-[11px] text-muted-foreground">Ask readers for a writing preview</span>
            </div>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={0}
                max={500}
                value={formConfig.minSampleWords}
                onChange={(e) =>
                  setFormConfig((prev) => ({ ...prev, minSampleWords: Number(e.target.value) || 0 }))
                }
                disabled={!formConfig.requireSample}
                className="w-16 h-8 rounded-lg text-xs tabular-nums"
                title="Minimum word count"
              />
              <Switch
                checked={formConfig.requireSample}
                onCheckedChange={(checked) => setFormConfig((prev) => ({ ...prev, requireSample: checked }))}
              />
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold">Application Questions ({formConfig.questions.length})</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddQuestion}
                className="h-7 px-2 rounded-lg text-[11px] gap-1"
              >
                <Plus className="h-3 w-3" /> Add Question
              </Button>
            </div>

            <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
              {formConfig.questions.map((q, index) => (
                <div key={q.id} className="rounded-lg border border-border/40 bg-background/50 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-muted-foreground">Question {index + 1}</span>
                    <div className="flex items-center gap-1.5">
                      <Select
                        value={q.type}
                        onValueChange={(val) =>
                          handleUpdateQuestion(q.id, { type: val === 'short_text' ? 'short_text' : 'long_text' })
                        }
                      >
                        <SelectTrigger className="h-7 w-[95px] rounded text-[11px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="short_text">Short text</SelectItem>
                          <SelectItem value="long_text">Paragraph</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={formConfig.questions.length <= 1}
                        onClick={() => handleRemoveQuestion(q.id)}
                        className="h-7 w-7 text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  <Input
                    value={q.label}
                    onChange={(e) => handleUpdateQuestion(q.id, { label: e.target.value })}
                    placeholder="Question prompt..."
                    className="h-8 rounded text-xs"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <Input
                      value={q.placeholder}
                      onChange={(e) => handleUpdateQuestion(q.id, { placeholder: e.target.value })}
                      placeholder="Placeholder helper..."
                      className="h-7 rounded text-[11px]"
                    />
                    <label className="flex items-center gap-1 text-[11px] shrink-0">
                      <Switch
                        checked={q.required}
                        onCheckedChange={(checked) => handleUpdateQuestion(q.id, { required: checked })}
                      />
                      Req
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <Button
            type="button"
            onClick={handleSaveFormConfig}
            disabled={savingConfig}
            className="w-full min-h-[40px] rounded-xl text-xs font-semibold gap-1.5"
          >
            {savingConfig ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Form Configuration
          </Button>
        </div>
      </div>
    </div>
  );
}
