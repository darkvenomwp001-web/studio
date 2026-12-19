import type { Song } from '@/types';

export interface SyncedLyricLine {
  time: number;
  text: string;
}

export interface SyncedLyricsBundle {
  lyrics: SyncedLyricLine[];
  suggestedOffsetSec: number;
  isSynced: boolean;
  youtubeVideoId?: string | null;
  durationSec?: number;
}

export interface ResolvedTrackFallback {
  title?: string;
  artist?: string;
  cover?: string | null;
  previewUrl?: string | null;
  durationSec?: number;
  youtubeVideoId?: string | null;
  suggestedOffsetSec?: number;
  isSynced?: boolean;
  lyrics?: SyncedLyricLine[];
}

const clientLyricsBundleCache = new Map<string, SyncedLyricsBundle>();
const clientTrackResolveCache = new Map<string, ResolvedTrackFallback>();

export function isPlaceholderLyrics(lines?: SyncedLyricLine[] | null): boolean {
  if (!Array.isArray(lines) || lines.length === 0) return true;
  return lines.every(
    (line) =>
      !line?.text?.trim() ||
      line.text.includes('Shared on DVHIDEOUT.') ||
      line.text.startsWith('🎵 Listening to ') ||
      line.text.startsWith('by ')
  );
}

/**
 * Queries the public iTunes Search API directly without requiring Gemini/Genkit or Next.js Server Action hashes.
 */
export async function searchItunesSongs(query: string): Promise<Song[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];

  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanQuery)}&entity=song&limit=20`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Music search failed (${response.status})`);
  }

  const data = await response.json();
  const results = Array.isArray(data?.results) ? data.results : [];

  return results
    .filter((item: any) => item && item.trackId && item.trackName)
    .map((item: any) => {
      const rawArt = typeof item.artworkUrl100 === 'string' ? item.artworkUrl100 : '';
      const cover = rawArt
        ? rawArt.replace(/^http:\/\//i, 'https://').replace('100x100bb', '600x600bb')
        : '';
      const rawPreview = typeof item.previewUrl === 'string' ? item.previewUrl : undefined;
      const previewUrl = rawPreview ? rawPreview.replace(/^http:\/\//i, 'https://') : undefined;
      const durationSec =
        typeof item.trackTimeMillis === 'number' && item.trackTimeMillis > 0
          ? Math.round(item.trackTimeMillis / 1000)
          : undefined;

      return {
        id: String(item.trackId),
        title: String(item.trackName),
        artist: String(item.artistName || 'Unknown Artist'),
        cover,
        previewUrl,
        durationSec,
        source: 'itunes' as const,
        lyrics: [],
      };
    });
}

function stripParentheticals(raw: string): string {
  return raw
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s+-\s+.*$/, '')
    .trim();
}

function cleanMetadataValue(raw: string): string {
  return raw
    .replace(/\s*\((?:feat\.|ft\.|with|from|remastered|deluxe|bonus|explicit|clean|version)[^)]*\)/gi, '')
    .replace(/\s*\[(?:feat\.|ft\.|with|from|remastered|deluxe|explicit|clean)[^\]]*\]/gi, '')
    .replace(/\s+-\s+(?:remastered|single|live|acoustic|radio edit).*$/i, '')
    .trim();
}

function extractPrimaryArtist(raw: string): string {
  const cleaned = cleanMetadataValue(raw);
  const split = cleaned.split(/\s*(?:,|&|feat\.|ft\.|with|×| x )\s*/i);
  return (split[0] || cleaned).trim();
}

function normalizeForMatch(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitArtistTokens(raw: string): string[] {
  return cleanMetadataValue(raw)
    .split(/\s*(?:,|&|feat\.|ft\.|with|×|\/|;)\s*/i)
    .map((part) => normalizeForMatch(part))
    .filter((part) => part.length >= 2);
}

function artistMatches(recordArtist: string | undefined, expectedArtist: string): boolean {
  if (!expectedArtist.trim()) return true;
  if (!recordArtist?.trim()) return false;

  const normRec = normalizeForMatch(recordArtist);
  const normExp = normalizeForMatch(cleanMetadataValue(expectedArtist));
  if (!normRec || !normExp) return false;
  if (normRec === normExp || normRec.includes(normExp) || normExp.includes(normRec)) {
    return true;
  }

  const expectedParts = splitArtistTokens(expectedArtist);
  const recordParts = splitArtistTokens(recordArtist);
  return expectedParts.some((ep) =>
    recordParts.some((rp) => rp === ep || rp.includes(ep) || ep.includes(rp))
  );
}

function titleMatches(recordTitle: string | undefined, expectedTitle: string): boolean {
  if (!recordTitle?.trim() || !expectedTitle.trim()) return false;
  const normRec = normalizeForMatch(stripParentheticals(recordTitle) || recordTitle);
  const normExp = normalizeForMatch(stripParentheticals(expectedTitle) || expectedTitle);
  if (!normRec || !normExp) return false;
  if (normRec === normExp) return true;
  if (normExp.length >= 4 && (normRec.includes(normExp) || normExp.includes(normRec))) {
    return true;
  }
  const expWords = normExp.split(' ').filter((w) => w.length >= 2);
  const recWords = new Set(normRec.split(' '));
  if (expWords.length === 0) return false;
  const matched = expWords.filter((w) => recWords.has(w)).length;
  return matched / expWords.length >= 0.75;
}

function getFetchInit(timeoutMs: number): RequestInit {
  return {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  };
}

export function parseLrcLyrics(lrc: string): SyncedLyricLine[] {
  if (!lrc) return [];
  const lines = lrc.split(/\r?\n/);
  const parsed: SyncedLyricLine[] = [];
  const timeTagRegex = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const rawLine of lines) {
    const matches = [...rawLine.matchAll(timeTagRegex)];
    if (matches.length === 0) continue;

    const text = rawLine.replace(timeTagRegex, '').trim();
    if (!text) continue;

    for (const match of matches) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fracRaw = match[3] || '0';
      const fracSeconds =
        fracRaw.length === 3 ? Number(fracRaw) / 1000 : Number(fracRaw) / Math.pow(10, fracRaw.length);
      const time = Number((minutes * 60 + seconds + fracSeconds).toFixed(2));
      parsed.push({ time, text });
    }
  }

  return parsed.sort((a, b) => a.time - b.time);
}

export function findChorusStartSec(lines: SyncedLyricLine[]): number | null {
  if (!lines || lines.length < 4) return null;

  const counts = new Map<string, number>();
  for (const line of lines) {
    const key = normalizeForMatch(line.text);
    if (key.length >= 8) {
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const candidate = lines[i];
    if (candidate.time < 20) continue;
    const key = normalizeForMatch(candidate.text);
    if ((counts.get(key) || 0) < 2) continue;

    // Confirm another repeated line follows closely (indicates an actual chorus block)
    const hasBlockPartner = lines.slice(i + 1, i + 5).some((nxt) => {
      const nxtKey = normalizeForMatch(nxt.text);
      return nxt.time - candidate.time <= 18 && (counts.get(nxtKey) || 0) >= 2;
    });

    if (hasBlockPartner) {
      return Number(Math.max(0, candidate.time - 0.35).toFixed(2));
    }
  }

  return null;
}

/**
 * Estimates where a 30s iTunes preview clip starts inside a full synced LRC timeline.
 * Prioritizes the first repeated chorus hook when it sits in the typical preview region,
 * and otherwise aligns to the 28s..55s iTunes preview window.
 */
export function estimatePreviewStartOffset(
  lines: SyncedLyricLine[],
  durationSec?: number
): number {
  if (!lines.length) return 0;
  const maxTime = lines[lines.length - 1].time;
  const totalSec = durationSec && durationSec > 0 ? durationSec : maxTime + 10;

  if (totalSec <= 48 || maxTime <= 42) {
    return 0;
  }

  const chorusStart = findChorusStartSec(lines);
  if (chorusStart !== null && chorusStart >= 24 && chorusStart <= 75) {
    return chorusStart;
  }

  // Look for the onset of a dense vocal phrase inside the standard 28s..55s preview window
  const hookCandidates = lines.filter((l) => l.time >= 28 && l.time <= 55);
  if (hookCandidates.length > 0) {
    let bestLine = hookCandidates[0];
    let bestDensity = -1;
    for (const candidate of hookCandidates) {
      const countIn30s = lines.filter(
        (l) => l.time >= candidate.time && l.time <= candidate.time + 30
      ).length;
      if (countIn30s > bestDensity) {
        bestDensity = countIn30s;
        bestLine = candidate;
      }
    }
    return Number(Math.max(0, bestLine.time - 0.35).toFixed(2));
  }

  if (chorusStart !== null) {
    return chorusStart;
  }

  // Fallback to ~22% into the track snapped to the nearest line
  const fallbackTarget = Math.min(45, Math.max(0, totalSec * 0.22));
  const nearLine = lines.find((l) => l.time >= fallbackTarget);
  return nearLine ? Number(Math.max(0, nearLine.time - 0.35).toFixed(2)) : 0;
}

export function buildLyricsFromPlainText(
  rawText: string,
  trackDurationSec = 28
): SyncedLyricLine[] {
  const cleanLines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        Boolean(line) &&
        !/^\[.*\]$/.test(line) &&
        !/^paroles de la chanson/i.test(line)
    );

  if (cleanLines.length === 0) return [];

  const isFullTrack = trackDurationSec > 45;
  const maxLines = isFullTrack ? Math.min(cleanLines.length, 120) : Math.min(cleanLines.length, 24);
  const sliced = cleanLines.slice(0, maxLines);

  if (isFullTrack) {
    const startSec = 6;
    const usableSpan = Math.max(24, trackDurationSec * 0.86 - startSec);
    const step = Math.max(1.8, Math.min(4.5, usableSpan / Math.max(1, sliced.length)));
    return sliced.map((text, index) => ({
      time: Number((startSec + index * step).toFixed(2)),
      text,
    }));
  }

  const step = Math.max(1.8, Math.min(4.2, trackDurationSec / Math.max(1, Math.min(sliced.length, 10))));

  return sliced.map((text, index) => ({
    time: Number((index * step).toFixed(2)),
    text,
  }));
}

interface LrclibRecord {
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
  trackName?: string;
  artistName?: string;
  duration?: number;
  instrumental?: boolean;
}

const VARIANT_PENALTY_TERMS = [
  'instrumental',
  'karaoke',
  'sped up',
  'slowed',
  'reverb',
  'nightcore',
  'acoustic',
  'live',
  'remix',
  'tribute',
  'cover',
];

function scoreLrclibRecord(
  record: LrclibRecord,
  expectedTitle: string,
  expectedArtist: string,
  durationSec?: number
): number {
  if (!record || record.instrumental) return -9999;
  if (!record.syncedLyrics && !record.plainLyrics) return -9999;
  if (!titleMatches(record.trackName, expectedTitle)) return -9999;
  if (expectedArtist && !artistMatches(record.artistName, expectedArtist)) return -9999;

  let score = 0;

  if (record.syncedLyrics) {
    const parsed = parseLrcLyrics(record.syncedLyrics);
    if (parsed.length >= 4) score += 140;
    else if (parsed.length > 0) score += 60;
  } else if (record.plainLyrics) {
    score += 15;
  }

  const normRecTitle = normalizeForMatch(record.trackName || '');
  const normExpTitle = normalizeForMatch(expectedTitle);
  const normShortExp = normalizeForMatch(stripParentheticals(expectedTitle) || expectedTitle);
  if (normRecTitle === normExpTitle) score += 50;
  else if (normalizeForMatch(stripParentheticals(record.trackName || '')) === normShortExp) score += 35;

  // Penalize unintended versions (remix/sped-up/acoustic/cover) unless explicitly searched
  for (const term of VARIANT_PENALTY_TERMS) {
    if (normRecTitle.includes(term) && !normExpTitle.includes(term)) {
      score -= 80;
    }
  }

  // Strongly prefer matching track duration from iTunes trackTimeMillis
  if (durationSec && durationSec > 0 && typeof record.duration === 'number' && record.duration > 0) {
    const diff = Math.abs(record.duration - durationSec);
    if (diff <= 2) score += 90;
    else if (diff <= 5) score += 65;
    else if (diff <= 10) score += 30;
    else if (diff <= 20) score += 5;
    else score -= Math.min(120, diff);
  }

  return score;
}

function pickBestVerifiedRecord(
  records: LrclibRecord[],
  expectedTitle: string,
  expectedArtist: string,
  durationSec?: number
): LrclibRecord | undefined {
  if (!Array.isArray(records) || records.length === 0) return undefined;

  let bestRecord: LrclibRecord | undefined;
  let bestScore = 0;

  for (const record of records) {
    const s = scoreLrclibRecord(record, expectedTitle, expectedArtist, durationSec);
    if (s > bestScore) {
      bestScore = s;
      bestRecord = record;
    }
  }

  return bestRecord;
}

function bundleFromRecord(
  record: LrclibRecord | null | undefined,
  durationSec?: number
): SyncedLyricsBundle | null {
  if (!record) return null;
  if (record.syncedLyrics) {
    const parsed = parseLrcLyrics(record.syncedLyrics);
    if (parsed.length > 0) {
      return {
        lyrics: parsed,
        suggestedOffsetSec: estimatePreviewStartOffset(parsed, durationSec ?? record.duration),
        isSynced: true,
      };
    }
  }
  if (record.plainLyrics) {
    const plain = buildLyricsFromPlainText(record.plainLyrics);
    if (plain.length > 0) {
      return {
        lyrics: plain,
        suggestedOffsetSec: 0,
        isSynced: false,
      };
    }
  }
  return null;
}

async function queryLrclibSearch(
  params: URLSearchParams,
  expectedTitle: string,
  expectedArtist: string,
  durationSec?: number
): Promise<SyncedLyricsBundle | null> {
  try {
    const searchRes = await fetch(
      `https://lrclib.net/api/search?${params.toString()}`,
      getFetchInit(5500)
    );
    if (!searchRes.ok) return null;
    const records = (await searchRes.json()) as LrclibRecord[];
    const chosen = pickBestVerifiedRecord(records, expectedTitle, expectedArtist, durationSec);
    return bundleFromRecord(chosen, durationSec);
  } catch {
    return null;
  }
}

export async function fetchSyncedLyricsBundleFromLrclib(
  title: string,
  artist: string,
  durationSec?: number
): Promise<SyncedLyricsBundle> {
  const cleanTitle = cleanMetadataValue(title);
  const shortTitle = stripParentheticals(title) || cleanTitle;
  const cleanArtist = cleanMetadataValue(artist);
  const primaryArtist = extractPrimaryArtist(artist);

  if (!cleanTitle && !shortTitle) {
    return { lyrics: [], suggestedOffsetSec: 0, isSynced: false };
  }

  const artistCandidates = Array.from(new Set([cleanArtist, primaryArtist].filter(Boolean)));
  const titleCandidates = Array.from(new Set([cleanTitle, shortTitle].filter(Boolean)));

  // 1. Exact /api/get lookup WITH duration when known (gives exact master track sync!)
  for (const t of titleCandidates) {
    for (const a of artistCandidates) {
      try {
        const exactParams = new URLSearchParams({ track_name: t, artist_name: a });
        if (durationSec && durationSec > 0) {
          exactParams.set('duration', String(Math.round(durationSec)));
        }
        const exactRes = await fetch(
          `https://lrclib.net/api/get?${exactParams.toString()}`,
          getFetchInit(5500)
        );
        if (exactRes.ok) {
          const record = (await exactRes.json()) as LrclibRecord;
          if (scoreLrclibRecord(record, title, artist, durationSec) > 0) {
            const bundle = bundleFromRecord(record, durationSec);
            if (bundle && bundle.lyrics.length > 0) return bundle;
          }
        }
      } catch {
        // Continue to search fallbacks
      }
    }
  }

  // 2. Structured LRCLIB search scored strictly by artist + title + duration
  for (const t of titleCandidates) {
    for (const a of artistCandidates) {
      const bundle = await queryLrclibSearch(
        new URLSearchParams({ track_name: t, artist_name: a }),
        title,
        artist,
        durationSec
      );
      if (bundle && bundle.lyrics.length > 0) return bundle;
    }
  }

  // 3. Free-text LRCLIB search (still strictly verified against artist + title + duration!)
  for (const t of titleCandidates) {
    if (primaryArtist) {
      const bundle = await queryLrclibSearch(
        new URLSearchParams({ q: `${t} ${primaryArtist}` }),
        title,
        artist,
        durationSec
      );
      if (bundle && bundle.lyrics.length > 0) return bundle;
    }
    const titleOnlyBundle = await queryLrclibSearch(
      new URLSearchParams({ q: t }),
      title,
      artist,
      durationSec
    );
    if (titleOnlyBundle && titleOnlyBundle.lyrics.length > 0) return titleOnlyBundle;
  }

  // 4. Plain-text fallback via lyrics.ovh (requires primaryArtist + shortTitle)
  if (primaryArtist && shortTitle) {
    try {
      const ovhRes = await fetch(
        `https://api.lyrics.ovh/v1/${encodeURIComponent(primaryArtist)}/${encodeURIComponent(shortTitle)}`,
        getFetchInit(5000)
      );
      if (ovhRes.ok) {
        const data = (await ovhRes.json()) as { lyrics?: string };
        if (data?.lyrics) {
          const timed = buildLyricsFromPlainText(data.lyrics);
          if (timed.length > 0) {
            return { lyrics: timed, suggestedOffsetSec: 0, isSynced: false };
          }
        }
      }
    } catch {
      // Ignore fallback failures
    }
  }

  return { lyrics: [], suggestedOffsetSec: 0, isSynced: false };
}

export async function fetchSyncedLyricsFromLrclib(
  title: string,
  artist: string,
  durationSec?: number
): Promise<SyncedLyricLine[]> {
  const bundle = await fetchSyncedLyricsBundleFromLrclib(title, artist, durationSec);
  return bundle.lyrics;
}

function parseYouTubeDurationText(raw?: string): number | null {
  if (!raw) return null;
  const parts = raw
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isFinite(n))) {
    return null;
  }
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

const YT_REJECT_TERMS = [
  'instrumental',
  'karaoke',
  'sped up',
  'slowed',
  'reverb',
  'nightcore',
  '8d audio',
  '8d ',
  'acoustic',
  'live',
  'cover',
  'reaction',
  'tutorial',
  'music video',
  'official video',
  'teaser',
  'remix',
];

export async function findOfficialYouTubeAudioVideoId(
  title: string,
  artist: string,
  durationSec?: number
): Promise<{ videoId: string; durationSec?: number } | null> {
  if (typeof window !== 'undefined') return null;

  const cleanTitle = cleanMetadataValue(title);
  const shortTitle = stripParentheticals(title) || cleanTitle;
  const primaryArtist = extractPrimaryArtist(artist);
  if (!shortTitle) return null;

  const query = [shortTitle, primaryArtist, 'official audio'].filter(Boolean).join(' ');

  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!res.ok) return null;

    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!match) return null;

    const data = JSON.parse(match[1]);
    const contents =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
        ?.contents?.[0]?.itemSectionRenderer?.contents || [];

    const normExpTitle = normalizeForMatch(title);
    const candidates: { videoId: string; durationSec?: number; score: number }[] = [];

    for (const item of contents) {
      const v = item?.videoRenderer;
      if (!v?.videoId) continue;
      const vTitle = String(v.title?.runs?.[0]?.text || '');
      const vChannel = String(v.ownerText?.runs?.[0]?.text || '');
      const vDuration = parseYouTubeDurationText(v.lengthText?.simpleText);
      if (!vTitle || !vDuration || vDuration < 30 || vDuration > 900) continue;

      if (!titleMatches(vTitle, shortTitle)) continue;

      let score = 0;
      const normVTitle = normalizeForMatch(vTitle);
      const normVChannel = normalizeForMatch(vChannel);

      // Penalize variants not requested by the user
      for (const term of YT_REJECT_TERMS) {
        if (normVTitle.includes(term) && !normExpTitle.includes(term)) {
          score -= 90;
        }
      }

      if (normVTitle.includes('official audio') || normVTitle.includes('audio')) score += 45;
      if (normVChannel.includes('topic') || artistMatches(vChannel, artist)) score += 45;
      if (normVTitle.includes('lyrics')) score += 10;

      if (durationSec && durationSec > 0) {
        const diff = Math.abs(vDuration - durationSec);
        if (diff <= 2) score += 140;
        else if (diff <= 5) score += 95;
        else if (diff <= 10) score += 40;
        else if (diff > 18) score -= 160;
      } else {
        score += 30;
      }

      if (score > 40) {
        candidates.push({ videoId: String(v.videoId), durationSec: vDuration, score });
      }
      if (candidates.length >= 8) break;
    }

    candidates.sort((a, b) => b.score - a.score);

    for (const cand of candidates.slice(0, 3)) {
      try {
        const oe = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(
            `https://www.youtube.com/watch?v=${cand.videoId}`
          )}&format=json`,
          {
            cache: 'no-store',
            signal: AbortSignal.timeout(3500),
          }
        );
        if (oe.ok) {
          return { videoId: cand.videoId, durationSec: cand.durationSec };
        }
      } catch {
        // Try next candidate
      }
    }
  } catch {
    // Non-fatal fallback to 30s iTunes preview
  }

  return null;
}

export async function getLyricsBundleForTrack(
  title: string,
  artist: string,
  durationSec?: number
): Promise<SyncedLyricsBundle> {
  const cleanTitle = title.trim();
  const cleanArtist = artist.trim();
  if (!cleanTitle) return { lyrics: [], suggestedOffsetSec: 0, isSynced: false };

  const cacheKey = `${cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}::${durationSec || 0}`;
  const cached = clientLyricsBundleCache.get(cacheKey);
  if (cached) return cached;

  try {
    const params = new URLSearchParams({ mode: 'lyrics', title: cleanTitle, v: '3' });
    if (cleanArtist) params.set('artist', cleanArtist);
    if (durationSec && durationSec > 0) params.set('duration', String(Math.round(durationSec)));

    const res = await fetch(`/api/music/search?${params.toString()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        lyrics?: SyncedLyricLine[];
        suggestedOffsetSec?: number;
        isSynced?: boolean;
        youtubeVideoId?: string | null;
        track?: ResolvedTrackFallback | null;
      };
      if (Array.isArray(data.lyrics)) {
        const bundle: SyncedLyricsBundle = {
          lyrics: data.lyrics,
          suggestedOffsetSec:
            typeof data.suggestedOffsetSec === 'number'
              ? data.suggestedOffsetSec
              : estimatePreviewStartOffset(data.lyrics, durationSec),
          isSynced: Boolean(data.isSynced),
          youtubeVideoId: data.youtubeVideoId ?? data.track?.youtubeVideoId ?? null,
          durationSec: data.track?.durationSec ?? durationSec,
        };
        clientLyricsBundleCache.set(cacheKey, bundle);
        return bundle;
      }
    }
  } catch {
    // Fallback directly in browser if route is unavailable
  }

  try {
    const direct = await fetchSyncedLyricsBundleFromLrclib(cleanTitle, cleanArtist, durationSec);
    clientLyricsBundleCache.set(cacheKey, direct);
    return direct;
  } catch {
    return { lyrics: [], suggestedOffsetSec: 0, isSynced: false };
  }
}

export async function getLyricsForTrack(
  title: string,
  artist: string,
  durationSec?: number
): Promise<SyncedLyricLine[]> {
  const bundle = await getLyricsBundleForTrack(title, artist, durationSec);
  return bundle.lyrics;
}

export async function resolveTrackMetadataAndPreview(params: {
  trackUrl?: string | null;
  title?: string | null;
  artist?: string | null;
  durationSec?: number;
}): Promise<ResolvedTrackFallback | null> {
  const cleanUrl = (params.trackUrl || '').trim();
  const cleanTitle = (params.title || '').trim();
  const cleanArtist = (params.artist || '').trim();
  if (!cleanUrl && !cleanTitle) return null;

  const cacheKey = `${cleanUrl}::${cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}::${params.durationSec || 0}`;
  const cached = clientTrackResolveCache.get(cacheKey);
  if (cached) return cached;

  try {
    const sp = new URLSearchParams({ mode: 'lyrics', v: '3' });
    if (cleanUrl) sp.set('url', cleanUrl);
    if (cleanTitle) sp.set('title', cleanTitle);
    if (cleanArtist) sp.set('artist', cleanArtist);
    if (params.durationSec && params.durationSec > 0) {
      sp.set('duration', String(Math.round(params.durationSec)));
    }

    const res = await fetch(`/api/music/search?${sp.toString()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        lyrics?: SyncedLyricLine[];
        suggestedOffsetSec?: number;
        isSynced?: boolean;
        youtubeVideoId?: string | null;
        track?: ResolvedTrackFallback | null;
      };
      const resolved: ResolvedTrackFallback = {
        ...(data.track || {}),
        youtubeVideoId: data.youtubeVideoId ?? data.track?.youtubeVideoId ?? null,
        suggestedOffsetSec:
          typeof data.suggestedOffsetSec === 'number' ? data.suggestedOffsetSec : 0,
        isSynced: Boolean(data.isSynced),
        lyrics: Array.isArray(data.lyrics) ? data.lyrics : [],
      };
      clientTrackResolveCache.set(cacheKey, resolved);
      return resolved;
    }
  } catch {
    // Ignore transient resolution errors
  }

  return null;
}
