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
  extractGoogleFormId,
  isValidGoogleFormUrl,
  normalizeWriterApplicationConfig,
  stripUndefinedFields,
  toResponderGoogleFormUrl,
} from '@/lib/writer-application';
import {
  clearGoogleFormsAccessToken,
  connectGoogleForms,
  createWriterApplicationGoogleForm,
  disconnectGoogleForms,
  fetchGoogleFormResponses,
  getGoogleFormsAccessToken,
  getGoogleFormsAccountEmail,
  subscribeGoogleFormsAccount,
  type ParsedGoogleFormResponse,
} from '@/lib/google-forms';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  FilePlus2,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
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
    return 'Permission denied. Make sure you are signed in with the owner account and updated firestore.rules are deployed to Firebase.';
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

function GoogleSignInButton({
  onClick,
  loading,
  label = 'Sign in with Google',
}: {
  onClick: () => void;
  loading?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="inline-flex items-center justify-center gap-2.5 h-10 px-4 rounded-lg border border-border bg-white text-[#1f1f1f] hover:bg-neutral-50 transition-colors text-xs font-medium shadow-sm disabled:opacity-60 w-full"
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin text-neutral-600" />
      ) : (
        <svg viewBox="0 0 48 48" className="h-4 w-4 shrink-0" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
      )}
      <span>{label}</span>
    </button>
  );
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
  const [showQuestionsEditor, setShowQuestionsEditor] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Google Forms OAuth & live response state (access token held in memory only)
  const [formsToken, setFormsToken] = useState<string | null>(() => getGoogleFormsAccessToken());
  const [formsAccountEmail, setFormsAccountEmail] = useState<string | null>(() => getGoogleFormsAccountEmail());
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [googleConnectError, setGoogleConnectError] = useState<string | null>(null);
  const [creatingForm, setCreatingForm] = useState(false);
  const [confirmCreateOpen, setConfirmCreateOpen] = useState(false);
  const [loadingResponses, setLoadingResponses] = useState(false);
  const [formResponses, setFormResponses] = useState<ParsedGoogleFormResponse[]>([]);
  const [hasLoadedResponses, setHasLoadedResponses] = useState(false);
  const [responsesError, setResponsesError] = useState<string | null>(null);

  const usingExternal = externalRequests !== undefined;
  const requests = usingExternal ? externalRequests : internalRequests;
  const loading = usingExternal ? Boolean(externalLoading) : internalLoading;
  const requestsError = usingExternal ? externalError ?? null : internalError;

  // Restore the signed-in Google account email across page refreshes
  // (the raw OAuth access token remains strictly in memory for security).
  useEffect(() => {
    const unsub = subscribeGoogleFormsAccount((email) => {
      setFormsAccountEmail(email);
      if (!email) setFormsToken(null);
    });
    return unsub;
  }, []);

  useEffect(() => {
    const activeDb = db;
    if (!activeDb) {
      if (!usingExternal) setInternalLoading(false);
      return;
    }

    // platformConfig/writerApplication is publicly readable — always subscribe immediately
    // so the linked Google Form stays live right after a page refresh.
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

    if (authLoading || !auth?.currentUser || usingExternal) {
      if (!authLoading && !usingExternal) setInternalLoading(false);
      return () => {
        unsubCfg();
      };
    }

    const reqQuery = query(collection(activeDb, 'writerRequests'), limit(150));
    const unsubReqs = onSnapshot(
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

    return () => {
      unsubReqs();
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

  const handleConnectGoogleForms = async (loginHint?: string | null) => {
    setConnectingGoogle(true);
    setGoogleConnectError(null);
    setResponsesError(null);
    try {
      const { accessToken, email } = await connectGoogleForms(loginHint);
      setFormsToken(accessToken);
      setFormsAccountEmail(email);
      toast({
        title: 'Google Forms connected',
        description: email ? `Connected as ${email}` : 'Ready to create your form and read responses.',
      });
    } catch (err: any) {
      const msg =
        err?.message || 'Sign-in was cancelled or blocked. Please allow pop-ups and try again.';
      setGoogleConnectError(msg);
      toast({
        title: 'Could not connect Google Forms',
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handleCreateGoogleForm = async () => {
    const activeDb = db;
    const token = formsToken || getGoogleFormsAccessToken();
    if (!token) {
      toast({
        title: 'Connect Google Forms first',
        description: 'Click Sign in with Google to grant permission to create the form.',
        variant: 'destructive',
      });
      return;
    }
    if (!activeDb || !auth?.currentUser) {
      toast({
        title: 'Authentication required',
        description: 'Sign in as the owner account before saving the Google Form.',
        variant: 'destructive',
      });
      return;
    }

    setConfirmCreateOpen(false);
    setCreatingForm(true);
    setResponsesError(null);
    try {
      const created = await createWriterApplicationGoogleForm(token, formConfig);
      const nextConfig: WriterApplicationConfig = normalizeWriterApplicationConfig({
        ...formConfig,
        submissionMode: 'google_form',
        googleFormId: created.formId,
        googleFormUrl: created.responderUri,
        googleFormEditUrl: created.editUrl,
        googleFormTitle: created.title,
        googleFormCreatedAt: new Date().toISOString(),
      });

      setFormConfig(nextConfig);
      await setDoc(doc(activeDb, WRITER_APPLICATION_DOC_PATH[0], WRITER_APPLICATION_DOC_PATH[1]), {
        ...stripUndefinedFields(nextConfig),
        updatedAt: serverTimestamp(),
        updatedBy: currentAdmin.username || 'arnv',
      });

      toast({
        title: 'Google Form created & linked live',
        description: 'All reader profiles now direct applicants to your new Google Form.',
      });
    } catch (err: any) {
      if (err?.status === 401) {
        clearGoogleFormsAccessToken();
        setFormsToken(null);
        setFormsAccountEmail(null);
      }
      toast({
        title: 'Failed to create Google Form',
        description: err?.message || 'Check that Google Forms API access is enabled and try again.',
        variant: 'destructive',
      });
    } finally {
      setCreatingForm(false);
    }
  };

  const handleLoadResponses = async () => {
    const token = formsToken || getGoogleFormsAccessToken();
    if (!token) {
      toast({
        title: 'Connect Google Forms first',
        description: 'Sign in with Google to read submitted responses.',
        variant: 'destructive',
      });
      return;
    }

    const activeFormId = (formConfig.googleFormId || extractGoogleFormId(formConfig.googleFormEditUrl) || '').trim();
    if (!activeFormId) {
      toast({
        title: 'No linked Google Form ID',
        description: 'Create the form here or paste the Google Form edit URL first.',
        variant: 'destructive',
      });
      return;
    }

    setLoadingResponses(true);
    setResponsesError(null);
    try {
      const data = await fetchGoogleFormResponses(token, activeFormId);
      setFormResponses(data.responses || []);
      setHasLoadedResponses(true);
    } catch (err: any) {
      if (err?.status === 401) {
        clearGoogleFormsAccessToken();
        setFormsToken(null);
        setFormsAccountEmail(null);
        setResponsesError('Your Google session expired. Sign in with Google again to load responses.');
      } else {
        setResponsesError(err?.message || 'Could not load responses from Google Forms.');
      }
    } finally {
      setLoadingResponses(false);
    }
  };

  const handleCopyFormLink = async () => {
    if (!formConfig.googleFormUrl) return;
    try {
      await navigator.clipboard.writeText(formConfig.googleFormUrl);
      setCopiedUrl(true);
      toast({ title: 'Google Form link copied' });
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      toast({ title: 'Could not copy link', variant: 'destructive' });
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

    if (formConfig.googleFormUrl && !isValidGoogleFormUrl(formConfig.googleFormUrl)) {
      toast({
        title: 'Invalid Google Form URL',
        description: 'Enter a valid https://docs.google.com/forms/... or https://forms.gle/... link.',
        variant: 'destructive',
      });
      return;
    }

    setSavingConfig(true);
    try {
      const normalized = normalizeWriterApplicationConfig(formConfig);
      setFormConfig(normalized);
      await setDoc(doc(activeDb, WRITER_APPLICATION_DOC_PATH[0], WRITER_APPLICATION_DOC_PATH[1]), {
        ...stripUndefinedFields(normalized),
        updatedAt: serverTimestamp(),
        updatedBy: currentAdmin.username || 'arnv',
      });
      toast({ title: 'Writer Application settings updated live across all profiles' });
    } catch (err) {
      console.error('Failed to save writer form config:', err);
      toast({
        title: 'Failed to save settings',
        description: formatFirestoreError(err),
        variant: 'destructive',
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const activeFormId = (formConfig.googleFormId || extractGoogleFormId(formConfig.googleFormEditUrl) || '').trim();
  const validResponderUrl = toResponderGoogleFormUrl(formConfig.googleFormUrl);
  const validEditUrl = isValidGoogleFormUrl(formConfig.googleFormEditUrl) ? formConfig.googleFormEditUrl!.trim() : '';

  return (
    <div className="grid gap-4 lg:grid-cols-12 items-start">
      {/* Left Column: Applicant Review Queue + Live Google Form Responses */}
      <div className="lg:col-span-7 space-y-4">
        <div className="rounded-xl border border-border/50 bg-card/70 backdrop-blur-md p-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-foreground">Applicant Queue</span>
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
                          {req.source === 'google_form' && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border border-primary/25 bg-primary/10 text-primary">
                              Google Form
                            </span>
                          )}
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
                          {req.source === 'google_form'
                            ? 'Submitted via Google Forms — verify answers below'
                            : `${req.primaryGenres?.join(', ') || 'General'} · ${req.experienceLevel}`}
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
                      <Eye className="h-3.5 w-3.5" /> {isExpanded ? 'Hide' : 'Review'}
                    </Button>
                  </div>

                  {isExpanded && (
                    <div className="space-y-3 pt-2 border-t border-border/30 text-xs">
                      <div className="rounded-lg bg-muted/30 p-3 space-y-1">
                        <span className="font-semibold text-foreground block">
                          {req.source === 'google_form' ? 'Submission Note' : 'Planned Story Concept'}
                        </span>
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

        {/* Live Google Form Responses Viewer */}
        <div className="rounded-xl border border-border/50 bg-card/70 backdrop-blur-md p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/30">
            <div>
              <h4 className="text-xs font-bold text-foreground">Google Form Responses</h4>
              <p className="text-[11px] text-muted-foreground">Live submissions fetched directly from Google Forms</p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loadingResponses || !formsToken || !activeFormId}
              onClick={handleLoadResponses}
              className="h-8 rounded-lg text-xs gap-1.5"
            >
              {loadingResponses ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {hasLoadedResponses ? 'Refresh Responses' : 'Load Responses'}
            </Button>
          </div>

          {responsesError && (
            <div className="rounded-lg border border-destructive/35 bg-destructive/10 p-2.5 flex items-start gap-2 text-xs text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{responsesError}</span>
            </div>
          )}

          {!formsToken ? (
            <p className="text-xs text-muted-foreground py-3 text-center">
              Connect Google Forms in the panel on the right to view submitted responses here.
            </p>
          ) : !activeFormId ? (
            <p className="text-xs text-muted-foreground py-3 text-center">
              Create your Google Form or paste its edit URL to start loading responses.
            </p>
          ) : loadingResponses ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading live responses from Google Forms...
            </div>
          ) : !hasLoadedResponses ? (
            <p className="text-xs text-muted-foreground py-3 text-center">
              Click <strong>Load Responses</strong> to inspect real submissions from your Google Form.
            </p>
          ) : formResponses.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4 text-center">
              No responses submitted to this Google Form yet.
            </p>
          ) : (
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {formResponses.map((resp) => (
                <div
                  key={resp.responseId}
                  className="rounded-lg border border-border/40 bg-background/60 p-3 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-border/25">
                    <span className="font-semibold text-foreground">
                      {resp.respondentEmail || 'Google Form Applicant'}
                    </span>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {resp.lastSubmittedTime ? new Date(resp.lastSubmittedTime).toLocaleString() : ''}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {resp.answers.map((ans) => (
                      <div key={`${resp.responseId}-${ans.questionId}`}>
                        <span className="text-[11px] font-semibold text-muted-foreground block">{ans.questionTitle}</span>
                        <p className="text-foreground whitespace-pre-line">{ans.value || '—'}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Google Forms Application Manager */}
      <div className="lg:col-span-5 rounded-xl border border-border/50 bg-card/70 backdrop-blur-md p-4 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/30">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary" />
            <div>
              <h3 className="text-sm font-headline font-bold">Google Forms Manager</h3>
              <p className="text-[11px] text-muted-foreground">Create & link your writer request Google Form</p>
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
          {/* Mode Selector */}
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Profile Application Mode</Label>
            <Select
              value={formConfig.submissionMode || 'google_form'}
              onValueChange={(val) =>
                setFormConfig((prev) => ({
                  ...prev,
                  submissionMode: val === 'in_app' ? 'in_app' : 'google_form',
                }))
              }
            >
              <SelectTrigger className="h-9 rounded-lg text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="google_form">Google Forms (recommended)</SelectItem>
                <SelectItem value="in_app">In-Profile Form (legacy)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Google Workspace Connect & One-Click Form Generator */}
          <div className="rounded-lg border border-border/40 bg-muted/20 p-3 space-y-2.5">
            {formsToken ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Connected{formsAccountEmail ? `: ${formsAccountEmail}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void disconnectGoogleForms();
                      setFormsToken(null);
                      setFormsAccountEmail(null);
                    }}
                    className="text-[11px] text-muted-foreground hover:text-foreground underline"
                  >
                    Disconnect
                  </button>
                </div>
                <Button
                  type="button"
                  onClick={() => setConfirmCreateOpen(true)}
                  disabled={creatingForm}
                  className="w-full h-9 rounded-lg text-xs font-semibold gap-1.5"
                >
                  {creatingForm ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FilePlus2 className="h-3.5 w-3.5" />
                  )}
                  {validResponderUrl ? 'Create New Google Form' : 'Create Google Form Now'}
                </Button>
              </div>
            ) : formsAccountEmail ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-foreground truncate">
                    Linked: <strong>{formsAccountEmail}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void disconnectGoogleForms();
                      setFormsToken(null);
                      setFormsAccountEmail(null);
                    }}
                    className="text-[11px] text-muted-foreground hover:text-foreground underline shrink-0"
                  >
                    Switch Account
                  </button>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  For security, Google requires a quick 1-click reconnect after refreshing to load live responses or create a new form. Your linked applicant form stays active on all profiles.
                </p>
                <GoogleSignInButton
                  onClick={() => handleConnectGoogleForms(formsAccountEmail)}
                  loading={connectingGoogle}
                  label="Reconnect Google Forms"
                />
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Connect Google Forms to automatically generate the writer application form (with all required fields) and read responses here.
                </p>
                <GoogleSignInButton
                  onClick={() => handleConnectGoogleForms()}
                  loading={connectingGoogle}
                  label="Sign in with Google"
                />
              </div>
            )}
            {googleConnectError && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-[11px] text-destructive leading-relaxed flex items-start gap-2">
                <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{googleConnectError}</span>
              </div>
            )}
            {validResponderUrl && (
              <p className="text-[10px] text-muted-foreground pt-1 border-t border-border/30 leading-relaxed">
                Tip: Applicants only receive the view-only responder link. You see Google&apos;s edit pencil because <em>your browser</em> owns the form—open it in an Incognito window to preview what readers see.
              </p>
            )}
          </div>

          {/* Linked Google Form URLs */}
          <div className="space-y-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Applicant Google Form Link</Label>
              <Input
                value={formConfig.googleFormUrl || ''}
                onChange={(e) => setFormConfig((prev) => ({ ...prev, googleFormUrl: e.target.value }))}
                placeholder="https://docs.google.com/forms/d/e/.../viewform"
                className="h-9 rounded-lg text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Google Form Edit Link (for loading responses)</Label>
              <Input
                value={formConfig.googleFormEditUrl || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  const extracted = extractGoogleFormId(val);
                  setFormConfig((prev) => ({
                    ...prev,
                    googleFormEditUrl: val,
                    ...(extracted ? { googleFormId: extracted } : {}),
                  }));
                }}
                placeholder="https://docs.google.com/forms/d/.../edit"
                className="h-9 rounded-lg text-xs"
              />
            </div>

            {(validResponderUrl || validEditUrl) && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {validResponderUrl && (
                  <>
                    <Button asChild type="button" variant="outline" size="sm" className="h-7 rounded-lg text-[11px] gap-1">
                      <a href={validResponderUrl} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-3 w-3" /> Preview Form
                      </a>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleCopyFormLink}
                      className="h-7 rounded-lg text-[11px] gap-1"
                    >
                      {copiedUrl ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                      {copiedUrl ? 'Copied' : 'Copy Link'}
                    </Button>
                  </>
                )}
                {validEditUrl && (
                  <Button asChild type="button" variant="outline" size="sm" className="h-7 rounded-lg text-[11px] gap-1">
                    <a href={validEditUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="h-3 w-3" /> Edit in Google Forms
                    </a>
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Heading</Label>
            <Input
              value={formConfig.heading}
              onChange={(e) => setFormConfig((prev) => ({ ...prev, heading: e.target.value }))}
              className="h-9 rounded-lg text-xs"
              maxLength={100}
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Description</Label>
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

          {/* Collapsible Question Template Editor */}
          <div className="rounded-lg border border-border/40 bg-background/40 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowQuestionsEditor((prev) => !prev)}
              className="w-full px-3 py-2 flex items-center justify-between text-xs font-semibold hover:bg-muted/30 transition-colors"
            >
              <span>Included Form Fields &amp; Questions ({formConfig.questions.length})</span>
              {showQuestionsEditor ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {showQuestionsEditor && (
              <div className="p-3 pt-2 space-y-2.5 border-t border-border/30">
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border/40 bg-muted/20 p-2">
                  <div>
                    <span className="font-semibold block">Require Sample Excerpt</span>
                    <span className="text-[11px] text-muted-foreground">Min words included in Google Form</span>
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
                      className="w-16 h-7 rounded text-xs tabular-nums"
                    />
                    <Switch
                      checked={formConfig.requireSample}
                      onCheckedChange={(checked) => setFormConfig((prev) => ({ ...prev, requireSample: checked }))}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-muted-foreground">Custom Questions</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddQuestion}
                    className="h-7 px-2 rounded-lg text-[11px] gap-1"
                  >
                    <Plus className="h-3 w-3" /> Add
                  </Button>
                </div>

                <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                  {formConfig.questions.map((q, index) => (
                    <div key={q.id} className="rounded-lg border border-border/40 bg-background/60 p-2 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-muted-foreground">Q{index + 1}</span>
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
                          placeholder="Helper text..."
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
            )}
          </div>

          <Button
            type="button"
            onClick={handleSaveFormConfig}
            disabled={savingConfig}
            className="w-full min-h-[40px] rounded-xl text-xs font-semibold gap-1.5"
          >
            {savingConfig ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Application Settings
          </Button>
        </div>
      </div>

      {/* Explicit confirmation before creating a Google Form in the owner's Google account */}
      <AlertDialog open={confirmCreateOpen} onOpenChange={setConfirmCreateOpen}>
        <AlertDialogContent className="rounded-2xl max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Create Writer Application Google Form?</AlertDialogTitle>
            <AlertDialogDescription className="text-xs leading-relaxed">
              This will create a new Google Form in your connected Google account with DVHIDEOUT&apos;s username, account email, pen name, writing experience, primary genres, planned story concept, guidelines, your {formConfig.questions.length} custom question(s){formConfig.requireSample ? ', and writing sample excerpt' : ''}. The new form link will immediately replace the application link on all reader profiles.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleCreateGoogleForm} className="rounded-xl">
              Create Google Form
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
