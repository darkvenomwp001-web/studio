'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, RotateCcw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import BotCheckGate, {
  clearStoredBotPass,
  readStoredBotPass,
  saveStoredBotPass,
  type VerifiedProof,
} from '@/components/security/BotCheckGate';

export default function BotCheckPage() {
  const [serverVerified, setServerVerified] = useState<boolean | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [apiProbe, setApiProbe] = useState<{ status: number; message: string } | null>(null);
  const [lastProof, setLastProof] = useState<VerifiedProof | null>(null);
  const [runKey, setRunKey] = useState(0);
  const [showRunner, setShowRunner] = useState(false);

  const refreshStatus = useCallback(async () => {
    try {
      const localPass = readStoredBotPass();
      const res = await fetch('/api/bot-check/status', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: localPass ? { 'X-DV-Pow-Token': localPass.token } : undefined,
      });
      const data = await res.json();
      setServerVerified(Boolean(data?.verified));
      setExpiresAt(data?.expiresAt || null);
      if (data?.verified && data?.token && data?.expiresAt) {
        saveStoredBotPass(data.token, data.expiresAt);
      }
    } catch {
      setServerVerified(false);
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const handleVerified = useCallback((proof: VerifiedProof | null, exp: number) => {
    if (proof) setLastProof(proof);
    setServerVerified(true);
    setExpiresAt(exp);
  }, []);

  const handleTestApi = async () => {
    setApiProbe(null);
    try {
      const localPass = readStoredBotPass();
      const res = await fetch('/api/music/search?q=test', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: localPass ? { 'X-DV-Pow-Token': localPass.token } : undefined,
      });
      const data = await res.json().catch(() => ({}));
      setApiProbe({
        status: res.status,
        message: res.ok
          ? 'Allowed by server (valid Bot Check pass detected).'
          : data?.error || 'Blocked by server.',
      });
    } catch {
      setApiProbe({ status: 0, message: 'Network error testing endpoint.' });
    }
  };

  const handleResetAndRun = async () => {
    setApiProbe(null);
    setLastProof(null);
    clearStoredBotPass();
    await fetch('/api/bot-check/reset', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'fetch' },
    }).catch(() => {});
    setServerVerified(false);
    setExpiresAt(null);
    setShowRunner(true);
    setRunKey((k) => k + 1);
  };

  return (
    <main className="min-h-screen w-full bg-[#0d1117] text-slate-100 px-4 py-8">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link href="/">
            <Button variant="ghost" size="sm" className="text-slate-300 hover:text-white gap-2">
              <ArrowLeft className="h-4 w-4" />
              Back to App
            </Button>
          </Link>
        </div>

        <div className="rounded-3xl border border-slate-700/60 bg-[#1a2029] p-6 space-y-4">
          <div className="flex items-center gap-3">
            {serverVerified ? (
              <ShieldCheck className="h-7 w-7 text-emerald-400" />
            ) : (
              <ShieldAlert className="h-7 w-7 text-amber-400" />
            )}
            <div>
              <h1 className="font-headline text-xl font-bold text-white">
                Real-Time Proof-of-Work Security Check
              </h1>
              <p className="text-sm text-slate-400">
                Server status:{' '}
                {serverVerified === null
                  ? 'Checking...'
                  : serverVerified
                  ? `Verified until ${expiresAt ? new Date(expiresAt).toLocaleString() : '24h'}`
                  : 'Not verified'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <Button
              type="button"
              onClick={handleResetAndRun}
              className="bg-[#2f81f7] hover:bg-[#3b8cf8] text-white gap-2"
            >
              <RotateCcw className="h-4 w-4" />
              Reset &amp; Run Live Check
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleTestApi}
              className="border-slate-600 bg-slate-800/70 text-slate-100 hover:bg-slate-700"
            >
              Test Protected API
            </Button>
          </div>

          {apiProbe && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                apiProbe.status === 200
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
              }`}
            >
              <span className="font-semibold">HTTP {apiProbe.status}:</span> {apiProbe.message}
            </div>
          )}

          {lastProof && (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-xs font-mono text-emerald-100 space-y-1 break-all">
              <div className="flex items-center gap-1.5 font-sans font-semibold text-emerald-300 text-sm">
                <CheckCircle2 className="h-4 w-4" />
                Last Server-Confirmed Proof
              </div>
              <p>Hash: {lastProof.hash}</p>
              <p>Nonce: {lastProof.nonce}</p>
              <p>Solution: #{lastProof.solution} · Difficulty: {lastProof.difficulty} · {lastProof.elapsedMs}ms</p>
            </div>
          )}
        </div>

        {(showRunner || serverVerified === false) && (
          <BotCheckGate
            key={runKey}
            standalone
            onVerified={handleVerified}
          />
        )}
      </div>
    </main>
  );
}
