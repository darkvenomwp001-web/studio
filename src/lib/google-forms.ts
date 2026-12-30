'use client';

import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';
import workspaceFirebaseConfig from '../../firebase-applet-config.json';
import { firebaseConfig as primaryFirebaseConfig } from '@/lib/firebase';
import type { WriterApplicationConfig } from '@/types';

export const GOOGLE_FORMS_SCOPES = [
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/forms.responses.readonly',
] as const;

const APPLET_WORKSPACE_APP_NAME = 'google-forms-workspace';
const PRIMARY_WORKSPACE_APP_NAME = 'google-forms-primary-workspace';

// In-memory cache only — never store OAuth access tokens in localStorage or sessionStorage.
let cachedAccessToken: string | null = null;
let cachedAccountEmail: string | null = null;
let workspaceAuthInstance: Auth | null = null;
let authWatcherInitialized = false;

function isAiStudioOrLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  const appletHostPrefix = (workspaceFirebaseConfig.projectId || '').toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app') ||
    host.endsWith('.aistudio.google.com') ||
    (Boolean(appletHostPrefix) &&
      (host === `${appletHostPrefix}.firebaseapp.com` ||
        host === `${appletHostPrefix}.web.app`))
  );
}

function resolveWorkspaceTarget(): {
  appName: string;
  config: typeof primaryFirebaseConfig | typeof workspaceFirebaseConfig;
  projectId: string;
} {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  if (!hostname || isAiStudioOrLocalHost(hostname)) {
    return {
      appName: APPLET_WORKSPACE_APP_NAME,
      config: workspaceFirebaseConfig,
      projectId: workspaceFirebaseConfig.projectId || 'gen-lang-client-0161793201',
    };
  }

  // On custom domains (e.g. darvenom.eu.cc), use an isolated secondary Firebase app
  // bound to the primary project (darvenom-official) so the domain is authorized and
  // DVHIDEOUT's main @arnv session is never replaced or signed out.
  return {
    appName: PRIMARY_WORKSPACE_APP_NAME,
    config: primaryFirebaseConfig,
    projectId: primaryFirebaseConfig.projectId || 'darvenom-official',
  };
}

function getWorkspaceAuth(): Auth {
  if (workspaceAuthInstance) return workspaceAuthInstance;

  const target = resolveWorkspaceTarget();
  const existingApp = getApps().find((a) => a.name === target.appName);
  const workspaceApp: FirebaseApp =
    existingApp || initializeApp(target.config, target.appName);

  workspaceAuthInstance = getAuth(workspaceApp);

  if (!authWatcherInitialized && typeof window !== 'undefined') {
    authWatcherInitialized = true;
    onAuthStateChanged(workspaceAuthInstance, (workspaceUser) => {
      if (!workspaceUser) {
        cachedAccessToken = null;
        cachedAccountEmail = null;
      }
    });
  }

  return workspaceAuthInstance;
}

export function getGoogleFormsAccessToken(): string | null {
  return cachedAccessToken;
}

export function getGoogleFormsAccountEmail(): string | null {
  return cachedAccountEmail;
}

export function clearGoogleFormsAccessToken(): void {
  cachedAccessToken = null;
  cachedAccountEmail = null;
}

export function subscribeGoogleFormsAccount(
  callback: (email: string | null) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const workspaceAuth = getWorkspaceAuth();
  return onAuthStateChanged(workspaceAuth, (workspaceUser) => {
    if (workspaceUser) {
      cachedAccountEmail = workspaceUser.email || null;
      callback(cachedAccountEmail);
    } else {
      cachedAccessToken = null;
      cachedAccountEmail = null;
      callback(null);
    }
  });
}

export async function disconnectGoogleForms(): Promise<void> {
  clearGoogleFormsAccessToken();
  try {
    if (workspaceAuthInstance) {
      await signOut(workspaceAuthInstance);
    }
  } catch {
    // ignore workspace sign-out errors
  }
}

export async function connectGoogleForms(
  loginHint?: string | null
): Promise<{ accessToken: string; email: string | null }> {
  const target = resolveWorkspaceTarget();
  const workspaceAuth = getWorkspaceAuth();
  const provider = new GoogleAuthProvider();
  GOOGLE_FORMS_SCOPES.forEach((scope) => provider.addScope(scope));
  if (loginHint && loginHint.includes('@')) {
    provider.setCustomParameters({
      login_hint: loginHint,
      include_granted_scopes: 'true',
    });
  } else {
    provider.setCustomParameters({
      prompt: 'select_account',
      include_granted_scopes: 'true',
    });
  }

  try {
    const result = await signInWithPopup(workspaceAuth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google did not return a Forms access token. Please allow pop-ups and try again.');
    }

    cachedAccessToken = credential.accessToken;
    cachedAccountEmail = result.user.email || null;
    return { accessToken: cachedAccessToken, email: cachedAccountEmail };
  } catch (err: any) {
    const code = err?.code || '';
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    if (code === 'auth/popup-blocked') {
      throw new Error('Browser blocked the Google sign-in pop-up. Allow pop-ups for this site and try again.');
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Google sign-in pop-up was closed before completing authorization.');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        `Domain "${host}" is not listed under Authorized Domains in Firebase project "${target.projectId}". Add "${host}" in Firebase Console -> Authentication -> Settings -> Authorized domains.`
      );
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error(`Google Sign-In is not enabled in Firebase project "${target.projectId}".`);
    }
    throw new Error(err?.message || `Google authorization failed (${code || 'unknown'}).`);
  }
}

export interface CreatedGoogleFormResult {
  formId: string;
  responderUri: string;
  editUrl: string;
  title: string;
}

export async function createWriterApplicationGoogleForm(
  accessToken: string,
  config: WriterApplicationConfig
): Promise<CreatedGoogleFormResult> {
  const res = await fetch('/api/google-forms', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      action: 'create',
      config: {
        heading: config.heading,
        description: config.description,
        guidelines: config.guidelines,
        requireSample: config.requireSample,
        samplePrompt: config.samplePrompt,
        minSampleWords: config.minSampleWords,
        questions: config.questions,
      },
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data?.error || `Google Forms request failed (${res.status}).`) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }

  return data as CreatedGoogleFormResult;
}

export interface ParsedGoogleFormAnswer {
  questionId: string;
  questionTitle: string;
  value: string;
}

export interface ParsedGoogleFormResponse {
  responseId: string;
  createTime: string;
  lastSubmittedTime: string;
  respondentEmail?: string;
  answers: ParsedGoogleFormAnswer[];
}

export interface FetchGoogleFormResponsesResult {
  formId: string;
  title: string;
  responderUri: string;
  responses: ParsedGoogleFormResponse[];
}

export async function fetchGoogleFormResponses(
  accessToken: string,
  formId: string
): Promise<FetchGoogleFormResponsesResult> {
  const safeFormId = encodeURIComponent(formId.trim());
  const res = await fetch(`/api/google-forms?formId=${safeFormId}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data?.error || `Could not load Google Form responses (${res.status}).`) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }

  return data as FetchGoogleFormResponsesResult;
}
