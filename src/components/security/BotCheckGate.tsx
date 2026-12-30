'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ArrowRight, CheckCircle2, ChevronDown, Loader2, RotateCcw, ShieldCheck } from 'lucide-react';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { cn } from '@/lib/utils';

const CRAWLER_UA_PATTERN =
  /bot|crawler|spider|slurp|facebookexternalhit|twitterbot|discordbot|slackbot|telegrambot|whatsapp|pinterest|linkedinbot|preview/i;

export const BOT_CHECK_STORAGE_KEY = 'dv_pow_token';
const BOT_CHECK_EVENT = 'dv-bot-check-verified';

interface StoredPowPass {
  token: string;
  expiresAt: number;
}

function isValidStoredTokenFormat(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 4) return false;
  const [issuedRaw, expiresRaw, tag, sig] = parts;
  return (
    /^\d+$/.test(issuedRaw) &&
    /^\d+$/.test(expiresRaw) &&
    /^[a-f0-9]{12}$/i.test(tag) &&
    /^[a-f0-9]{64}$/i.test(sig)
  );
}

export function readStoredBotPass(): StoredPowPass | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(BOT_CHECK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPowPass>;
    if (
      typeof parsed?.token === 'string' &&
      typeof parsed?.expiresAt === 'number' &&
      Number.isFinite(parsed.expiresAt) &&
      parsed.expiresAt > Date.now() + 15_000 &&
      isValidStoredTokenFormat(parsed.token)
    ) {
      return { token: parsed.token, expiresAt: parsed.expiresAt };
    }
    window.localStorage.removeItem(BOT_CHECK_STORAGE_KEY);
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function saveStoredBotPass(token: string | undefined, expiresAt: number | undefined): void {
  if (typeof window === 'undefined' || !token || !expiresAt) return;
  if (!isValidStoredTokenFormat(token) || expiresAt <= Date.now()) return;
  try {
    window.localStorage.setItem(
      BOT_CHECK_STORAGE_KEY,
      JSON.stringify({ token, expiresAt })
    );
    window.dispatchEvent(
      new CustomEvent(BOT_CHECK_EVENT, { detail: { token, expiresAt } })
    );
  } catch {
    // Ignore quota/storage errors
  }
}

export function clearStoredBotPass(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(BOT_CHECK_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

interface PowChallenge {
  nonce: string;
  difficulty: number;
  expiresAt: number;
  signature: string;
  alreadyVerified?: boolean;
  token?: string;
}

export interface VerifiedProof {
  hash: string;
  nonce: string;
  solution: string;
  difficulty: number;
  verifiedAt: number;
  expiresAt: number;
  elapsedMs: number;
}

type GatePhase = 'checking' | 'calculating' | 'verifying' | 'verified' | 'passed' | 'error';

function formatHashRate(hashesPerSec: number): string {
  if (!Number.isFinite(hashesPerSec) || hashesPerSec <= 0) return '0.000kH/s';
  if (hashesPerSec >= 1_000_000) return `${(hashesPerSec / 1_000_000).toFixed(2)}MH/s`;
  return `${(hashesPerSec / 1000).toFixed(3)}kH/s`;
}

// Fast RFC 6234 pure-JS SHA-256 (synchronous, works in all browsers/WebViews/HTTP & blobs)
const SHA256_JS_SOURCE = `
function sha256Hex(ascii) {
  function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }
  var mathPow = Math.pow;
  var maxWord = mathPow(2, 32);
  var lengthProperty = 'length';
  var i, j;
  var result = '';
  var words = [];
  var asciiBitLength = ascii[lengthProperty] * 8;
  var hash = sha256Hex.h = sha256Hex.h || [];
  var k = sha256Hex.k = sha256Hex.k || [];
  var primeCounter = k[lengthProperty];
  var isComposite = {};
  for (var candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  var h = hash.slice(0);
  ascii += '\\x80';
  while (ascii[lengthProperty] % 64 - 56) ascii += '\\x00';
  for (i = 0; i < ascii[lengthProperty]; i++) {
    j = ascii.charCodeAt(i);
    words[i >> 2] |= j << ((3 - i) % 4) * 8;
  }
  words[words[lengthProperty]] = (asciiBitLength / maxWord) | 0;
  words[words[lengthProperty]] = asciiBitLength;
  for (j = 0; j < words[lengthProperty];) {
    var w = words.slice(j, j += 16);
    var oldHash = h.slice(0);
    for (i = 0; i < 64; i++) {
      var w15 = w[i - 15], w2 = w[i - 2];
      var a = h[0], e = h[4];
      var temp1 = h[7]
        + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
        + ((e & h[5]) ^ ((~e) & h[6]))
        + k[i]
        + (w[i] = (i < 16) ? w[i] : (
          w[i - 16]
          + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
          + w[i - 7]
          + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
        ) | 0);
      var temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
        + ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]));
      h = [(temp1 + temp2) | 0].concat(h);
      h[4] = (h[4] + temp1) | 0;
      h.length = 8;
    }
    for (i = 0; i < 8; i++) h[i] = (h[i] + oldHash[i]) | 0;
  }
  for (i = 0; i < 8; i++) {
    for (j = 3; j + 1; j--) {
      var b = (h[i] >> (j * 8)) & 255;
      result += ((b < 16) ? '0' : '') + b.toString(16);
    }
  }
  return result;
}
`;

// Pre-computed round constants for blazing fast main-thread fallback
const SHA_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256AsciiHex(ascii: string): string {
  const rotr = (v: number, n: number) => (v >>> n) | (v << (32 - n));
  const words: number[] = [];
  const bitLen = ascii.length * 8;
  let padded = ascii + '\x80';
  while ((padded.length % 64) - 56 !== 0) padded += '\x00';
  for (let i = 0; i < padded.length; i++) {
    words[i >> 2] = (words[i >> 2] || 0) | (padded.charCodeAt(i) << (((3 - i) % 4) * 8));
  }
  words[words.length] = Math.floor(bitLen / 0x100000000);
  words[words.length] = bitLen | 0;

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let j = 0; j < words.length; j += 16) {
    for (let i = 0; i < 16; i++) w[i] = words[j + i] || 0;
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA_K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0;
      d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => (v >>> 0).toString(16).padStart(8, '0'))
    .join('');
}

const WORKER_SCRIPT = `${SHA256_JS_SOURCE}
self.onmessage = (event) => {
  const { nonce, difficulty } = event.data;
  const target = '0'.repeat(difficulty);
  const start = performance.now();
  let solution = 0;
  let lastReport = start;

  while (true) {
    for (let i = 0; i < 500; i++) {
      const hex = sha256Hex(nonce + ':' + solution);
      if (hex.startsWith(target)) {
        const elapsedMs = Math.max(Math.round(performance.now() - start), 1);
        self.postMessage({
          done: true,
          solution: String(solution),
          hashes: solution + 1,
          speed: (solution + 1) / (elapsedMs / 1000),
          elapsedMs,
        });
        return;
      }
      solution++;
    }
    const now = performance.now();
    if (now - lastReport >= 100) {
      const elapsedMs = Math.max(Math.round(now - start), 1);
      self.postMessage({
        done: false,
        hashes: solution,
        speed: solution / (elapsedMs / 1000),
        elapsedMs,
      });
      lastReport = now;
    }
  }
};
`;

async function solveOnMainThread(
  nonce: string,
  difficulty: number,
  signal: { cancelled: boolean },
  onProgress: (hashes: number, speed: number, elapsedMs: number) => void
): Promise<{ solution: string; hashes: number; elapsedMs: number } | null> {
  const target = '0'.repeat(difficulty);
  const start = performance.now();
  let lastReport = start;
  let solution = 0;

  while (!signal.cancelled) {
    for (let i = 0; i < 350; i++) {
      const hex = sha256AsciiHex(`${nonce}:${solution}`);
      if (hex.startsWith(target)) {
        const elapsedMs = Math.max(Math.round(performance.now() - start), 1);
        onProgress(solution + 1, (solution + 1) / (elapsedMs / 1000), elapsedMs);
        return { solution: String(solution), hashes: solution + 1, elapsedMs };
      }
      solution++;
    }
    const now = performance.now();
    if (now - lastReport >= 100) {
      const elapsedMs = Math.max(Math.round(now - start), 1);
      onProgress(solution, solution / (elapsedMs / 1000), elapsedMs);
      lastReport = now;
    }
    await new Promise((r) => setTimeout(r, 0));
  }
  return null;
}

interface BotCheckGateProps {
  children?: React.ReactNode;
  standalone?: boolean;
  onVerified?: (proof: VerifiedProof | null, expiresAt: number) => void;
}

export default function BotCheckGate({
  children,
  standalone = false,
  onVerified,
}: BotCheckGateProps) {
  const pathname = usePathname();
  const isOnline = useOnlineStatus();
  const [phase, setPhase] = useState<GatePhase>('checking');
  const [difficulty, setDifficulty] = useState(4);
  const [hashRate, setHashRate] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [progress, setProgress] = useState(8);
  const [showWhy, setShowWhy] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [proof, setProof] = useState<VerifiedProof | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const cancelRef = useRef<{ cancelled: boolean }>({ cancelled: false });
  const hasPassedRef = useRef(false);
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  // Hold callback in a ref so parent re-renders never terminate an active Web Worker
  const onVerifiedRef = useRef(onVerified);
  onVerifiedRef.current = onVerified;

  const cleanupWorker = useCallback(() => {
    cancelRef.current.cancelled = true;
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }, []);

  const runChallenge = useCallback(async () => {
    if (!standalone && typeof navigator !== 'undefined' && navigator.onLine === false) {
      cleanupWorker();
      setErrorMessage(null);
      setPhase('passed');
      return;
    }

    cleanupWorker();
    const runSignal = { cancelled: false };
    cancelRef.current = runSignal;

    setErrorMessage(null);
    setProof(null);
    setHashRate(0);
    setAttempts(0);
    setElapsedMs(0);
    setProgress(12);
    setPhase('calculating');

    try {
      const localPass = !standalone ? readStoredBotPass() : null;
      const challengeRes = await fetch('/api/bot-check/challenge', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: localPass ? { 'X-DV-Pow-Token': localPass.token } : undefined,
      });
      if (runSignal.cancelled) return;

      if (!challengeRes.ok) {
        const data = await challengeRes.json().catch(() => ({}));
        throw new Error(data?.error || 'Could not start security check.');
      }

      const challenge = (await challengeRes.json()) as PowChallenge;
      if (challenge.alreadyVerified && !standalone) {
        saveStoredBotPass(challenge.token, challenge.expiresAt);
        hasPassedRef.current = true;
        setProgress(100);
        setPhase('passed');
        onVerifiedRef.current?.(null, challenge.expiresAt);
        return;
      }

      setDifficulty(challenge.difficulty);
      setProgress(20);

      const expectedAvgHashes = Math.pow(16, challenge.difficulty);
      let solved: { solution: string; hashes: number; elapsedMs: number } | null = null;

      if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
        solved = await new Promise<{ solution: string; hashes: number; elapsedMs: number } | null>(
          (resolve, reject) => {
            try {
              const blob = new Blob([WORKER_SCRIPT], { type: 'application/javascript' });
              const url = URL.createObjectURL(blob);
              const worker = new Worker(url);
              workerRef.current = worker;

              worker.onmessage = (event) => {
                if (runSignal.cancelled) {
                  worker.terminate();
                  URL.revokeObjectURL(url);
                  resolve(null);
                  return;
                }
                const msg = event.data as {
                  done: boolean;
                  solution?: string;
                  hashes: number;
                  speed: number;
                  elapsedMs: number;
                };
                setHashRate(msg.speed);
                setAttempts(msg.hashes);
                setElapsedMs(msg.elapsedMs);
                if (msg.done && typeof msg.solution === 'string') {
                  setProgress(90);
                  worker.terminate();
                  workerRef.current = null;
                  URL.revokeObjectURL(url);
                  resolve({
                    solution: msg.solution,
                    hashes: msg.hashes,
                    elapsedMs: msg.elapsedMs,
                  });
                } else {
                  const ratio = msg.hashes / (expectedAvgHashes * 1.4);
                  setProgress(Math.min(86, Math.round(20 + ratio * 66)));
                }
              };

              worker.onerror = () => {
                worker.terminate();
                workerRef.current = null;
                URL.revokeObjectURL(url);
                reject(new Error('worker_failed'));
              };

              worker.postMessage({
                nonce: challenge.nonce,
                difficulty: challenge.difficulty,
              });
            } catch {
              reject(new Error('worker_failed'));
            }
          }
        ).catch(async () => {
          return solveOnMainThread(
            challenge.nonce,
            challenge.difficulty,
            runSignal,
            (hashes, speed, ms) => {
              setHashRate(speed);
              setAttempts(hashes);
              setElapsedMs(ms);
              const ratio = hashes / (expectedAvgHashes * 1.4);
              setProgress(Math.min(86, Math.round(20 + ratio * 66)));
            }
          );
        });
      } else {
        solved = await solveOnMainThread(
          challenge.nonce,
          challenge.difficulty,
          runSignal,
          (hashes, speed, ms) => {
            setHashRate(speed);
            setAttempts(hashes);
            setElapsedMs(ms);
            const ratio = hashes / (expectedAvgHashes * 1.4);
            setProgress(Math.min(86, Math.round(20 + ratio * 66)));
          }
        );
      }

      if (runSignal.cancelled || !solved) return;

      setPhase('verifying');
      setProgress(95);

      const verifyRes = await fetch('/api/bot-check/verify', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
        },
        body: JSON.stringify({
          nonce: challenge.nonce,
          difficulty: challenge.difficulty,
          expiresAt: challenge.expiresAt,
          signature: challenge.signature,
          solution: solved.solution,
        }),
      });
      if (runSignal.cancelled) return;

      const verifyData = (await verifyRes.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        expiresAt?: number;
        verifiedAt?: number;
        hash?: string;
        nonce?: string;
        solution?: string;
        difficulty?: number;
        error?: string;
      };

      if (!verifyRes.ok || !verifyData.ok) {
        throw new Error(verifyData.error || 'Server rejected verification proof.');
      }

      const resolvedExpiresAt = verifyData.expiresAt || Date.now() + 24 * 60 * 60 * 1000;
      saveStoredBotPass(verifyData.token, resolvedExpiresAt);

      const verifiedProof: VerifiedProof = {
        hash: verifyData.hash || '',
        nonce: verifyData.nonce || challenge.nonce,
        solution: verifyData.solution || solved.solution,
        difficulty: verifyData.difficulty || challenge.difficulty,
        verifiedAt: verifyData.verifiedAt || Date.now(),
        expiresAt: resolvedExpiresAt,
        elapsedMs: solved.elapsedMs,
      };

      setProof(verifiedProof);
      setProgress(100);
      setPhase('verified');
      onVerifiedRef.current?.(verifiedProof, verifiedProof.expiresAt);
    } catch (err) {
      if (runSignal.cancelled) return;
      if (!standalone && typeof navigator !== 'undefined' && navigator.onLine === false) {
        setErrorMessage(null);
        setPhase('passed');
        return;
      }
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to complete verification right now.'
      );
      setPhase('error');
    }
  }, [cleanupWorker, standalone]);

  useEffect(() => {
    const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (!standalone && (!isOnline || browserOffline)) {
      cleanupWorker();
      setErrorMessage(null);
      setPhase('passed');
      return;
    }

    if (!standalone && pathnameRef.current === '/bot-check') {
      hasPassedRef.current = true;
      setPhase('passed');
      return;
    }

    if (
      !standalone &&
      typeof navigator !== 'undefined' &&
      CRAWLER_UA_PATTERN.test(navigator.userAgent)
    ) {
      hasPassedRef.current = true;
      setPhase('passed');
      return;
    }

    if (!standalone && hasPassedRef.current) {
      setPhase('passed');
      return;
    }

    let cancelled = false;
    const localPass = !standalone ? readStoredBotPass() : null;

    // Fast path for verified returning users: keep UI visible immediately without flashing
    if (localPass && !standalone) {
      setPhase('passed');
      onVerifiedRef.current?.(null, localPass.expiresAt);
    }

    fetch('/api/bot-check/status', {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: localPass ? { 'X-DV-Pow-Token': localPass.token } : undefined,
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`status_${res.status}`);
        }
        return (await res.json()) as {
          verified?: boolean;
          expiresAt?: number;
          token?: string;
        };
      })
      .then((data) => {
        if (cancelled) return;
        if (!standalone && typeof navigator !== 'undefined' && navigator.onLine === false) {
          setPhase('passed');
          return;
        }
        if (data?.verified && !standalone) {
          saveStoredBotPass(data.token || localPass?.token, data.expiresAt || localPass?.expiresAt);
          hasPassedRef.current = true;
          setPhase('passed');
          onVerifiedRef.current?.(null, data.expiresAt || localPass?.expiresAt || 0);
        } else if (data?.verified && standalone) {
          saveStoredBotPass(data.token, data.expiresAt);
          runChallenge();
        } else {
          // Server confirmed pass is missing, invalid, or expired
          if (!standalone) {
            clearStoredBotPass();
            hasPassedRef.current = false;
          }
          runChallenge();
        }
      })
      .catch(() => {
        if (cancelled) return;
        if (!standalone && typeof navigator !== 'undefined' && navigator.onLine === false) {
          setPhase('passed');
          return;
        }
        // On transient network error, never interrupt a user who already holds an unexpired pass
        if (localPass && !standalone) {
          hasPassedRef.current = true;
          return;
        }
        runChallenge();
      });

    return () => {
      cancelled = true;
      cleanupWorker();
    };
  }, [runChallenge, cleanupWorker, standalone, isOnline]);

  // Sync verification completion across multiple open tabs
  useEffect(() => {
    if (standalone || typeof window === 'undefined') return;
    const handleVerifiedBroadcast = () => {
      const stored = readStoredBotPass();
      if (stored) {
        cleanupWorker();
        hasPassedRef.current = true;
        setPhase('passed');
        onVerifiedRef.current?.(null, stored.expiresAt);
      }
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === BOT_CHECK_STORAGE_KEY && e.newValue) {
        handleVerifiedBroadcast();
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener(BOT_CHECK_EVENT, handleVerifiedBroadcast);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(BOT_CHECK_EVENT, handleVerifiedBroadcast);
    };
  }, [standalone, cleanupWorker]);

  const showGateOverlay =
    standalone ||
    (isOnline &&
      pathname !== '/bot-check' &&
      (phase === 'calculating' ||
        phase === 'verifying' ||
        phase === 'verified' ||
        phase === 'error'));

  const isReady = phase === 'verified';
  const statusLabel =
    phase === 'checking'
      ? 'Checking server pass...'
      : phase === 'calculating'
      ? 'Calculating...'
      : phase === 'verifying'
      ? 'Verifying proof with server...'
      : phase === 'verified'
      ? 'Server verified!'
      : 'Check paused';

  const gatePanel = (
    <div
      className={cn(
        'w-full flex items-center justify-center bg-[#0d1117] px-4 py-8 text-slate-100',
        standalone ? 'rounded-3xl' : 'fixed inset-0 z-[9999] min-h-screen overflow-y-auto'
      )}
    >
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-slate-700/60 bg-[#1a2029] shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
        <div className="h-1.5 w-full bg-slate-800">
          <div
            className={cn(
              'h-full transition-all duration-200 ease-out',
              phase === 'error' ? 'bg-rose-500' : isReady ? 'bg-emerald-400' : 'bg-[#2f81f7]'
            )}
            style={{ width: `${Math.max(4, Math.min(100, progress))}%` }}
          />
        </div>

        <div className="px-6 py-8 sm:px-8 sm:py-9 flex flex-col items-center text-center">
          <div
            className={cn(
              'mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border transition-colors',
              phase === 'error'
                ? 'border-rose-500/30 bg-rose-500/15 text-rose-400'
                : isReady
                ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-400'
                : 'border-[#2f81f7]/25 bg-[#1f334d] text-[#3b82f6]'
            )}
          >
            {isReady ? (
              <CheckCircle2 className="h-8 w-8" />
            ) : (
              <ShieldCheck className="h-8 w-8" />
            )}
          </div>

          <h1 className="font-headline text-2xl sm:text-[26px] font-bold tracking-tight text-white">
            Making sure you&apos;re not a bot!
          </h1>

          <p
            className={cn(
              'mt-3 text-base font-medium',
              phase === 'error'
                ? 'text-rose-400'
                : isReady
                ? 'text-emerald-400'
                : 'text-slate-300'
            )}
          >
            {statusLabel}
          </p>

          <p className="mt-2 text-sm tabular-nums text-slate-400">
            Difficulty: {difficulty}, Speed: {formatHashRate(hashRate)}
          </p>

          {attempts > 0 && (
            <p className="mt-1 text-xs tabular-nums text-slate-500">
              Attempts: {attempts.toLocaleString()} · Time: {(elapsedMs / 1000).toFixed(2)}s
            </p>
          )}

          {proof && (
            <div className="mt-4 w-full rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-left font-mono text-[11px] text-emerald-200/95 space-y-1 break-all">
              <div className="flex items-center justify-between gap-2 text-emerald-300 font-semibold font-sans text-xs">
                <span>Live SHA-256 Proof Verified</span>
                <span>24h Pass</span>
              </div>
              <p>
                <span className="text-emerald-400/80">Hash:</span> {proof.hash.slice(0, 28)}…
              </p>
              <p>
                <span className="text-emerald-400/80">Solution:</span> #{proof.solution} ({proof.elapsedMs}ms)
              </p>
            </div>
          )}

          {errorMessage && (
            <p className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
              {errorMessage}
            </p>
          )}

          {phase === 'error' ? (
            <button
              type="button"
              onClick={runChallenge}
              className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2f81f7] px-5 text-base font-semibold text-white shadow-lg shadow-[#2f81f7]/25 transition-all hover:bg-[#3b8cf8] active:scale-[0.98]"
            >
              <RotateCcw className="h-4 w-4" />
              Try again
            </button>
          ) : standalone && isReady ? (
            <button
              type="button"
              onClick={runChallenge}
              className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2f81f7] px-5 text-base font-semibold text-white shadow-lg shadow-[#2f81f7]/30 transition-all hover:bg-[#3b8cf8] active:scale-[0.98]"
            >
              <RotateCcw className="h-4 w-4" />
              Run another live check
            </button>
          ) : (
            <button
              type="button"
              disabled={!isReady}
              onClick={() => {
                hasPassedRef.current = true;
                setPhase('passed');
              }}
              className={cn(
                'mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold text-white transition-all',
                isReady
                  ? 'bg-[#2f81f7] shadow-lg shadow-[#2f81f7]/30 hover:bg-[#3b8cf8] active:scale-[0.98] cursor-pointer'
                  : 'bg-[#2f81f7]/65 cursor-wait opacity-95'
              )}
            >
              {isReady ? (
                <>
                  <span>Continue to DVHIDEOUT</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              ) : (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Please wait for a moment...</span>
                </>
              )}
            </button>
          )}

          <div className="my-7 h-px w-full bg-slate-700/60" />

          <button
            type="button"
            onClick={() => setShowWhy((v) => !v)}
            aria-expanded={showWhy}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/70 bg-slate-800/80 px-4 py-1.5 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-700/80"
          >
            <span>Why am I seeing this?</span>
            <ChevronDown
              className={cn('h-4 w-4 transition-transform duration-200', showWhy && 'rotate-180')}
            />
          </button>

          {showWhy && (
            <div className="mt-5 space-y-3.5 text-left text-sm leading-relaxed text-slate-300/90">
              <p>
                We run this quick security check to keep spam bots and automated traffic off{' '}
                <span className="font-semibold text-white">DVHIDEOUT</span>—so stories, highlights,
                feeds, and messaging stay fast and available for real readers and writers.
              </p>
              <p>
                There are no picture puzzles to click. Your browser quietly completes a brief
                background check in a couple of seconds, our server confirms the result, and you
                receive a <span className="font-semibold text-white">24-hour pass</span> so you
                won&apos;t see this on every page.
              </p>
              <p className="text-slate-400">
                <span className="font-medium text-slate-300">Trouble passing?</span> Make sure
                JavaScript and cookies are allowed for this site (strict privacy blockers can pause
                the check), then refresh or tap Try again.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (standalone) {
    return gatePanel;
  }

  return (
    <>
      {children}
      {showGateOverlay && gatePanel}
    </>
  );
}
