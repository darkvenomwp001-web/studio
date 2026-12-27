import { NextRequest, NextResponse } from 'next/server';
import {
  fetchSyncedLyricsBundleFromLrclib,
  findOfficialYouTubeAudioVideoId,
  searchItunesSongs,
  type ResolvedTrackFallback,
} from '@/lib/music-search';
import { checkRateLimit, getClientIp, rateLimitResponse } from '@/lib/rate-limit';
import { requireBotCheckPass } from '@/lib/bot-check-server';

export const dynamic = 'force-dynamic';

async function resolveSpotifyOEmbed(spotifyUrl: string): Promise<{
  title?: string;
  artist?: string;
  cover?: string;
} | null> {
  try {
    const parsed = new URL(spotifyUrl);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'open.spotify.com') {
      return null;
    }
    const res = await fetch(
      `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.toString())}`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
        next: { revalidate: 3600 },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      thumbnail_url?: string;
      author_name?: string;
    };
    const rawTitle = (data.title || '').trim();
    const rawAuthor = (data.author_name || '').trim();
    if (!rawTitle && !data.thumbnail_url) return null;
    return {
      title: rawTitle || undefined,
      artist: rawAuthor && rawAuthor.toLowerCase() !== 'spotify' ? rawAuthor : undefined,
      cover: data.thumbnail_url || undefined,
    };
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const botBlock = requireBotCheckPass(request);
  if (botBlock) return botBlock;

  const ip = getClientIp(request);
  const ipLimit = checkRateLimit(`music:search:${ip}`, 45, 60 * 1000);
  if (!ipLimit.allowed) {
    return rateLimitResponse(ipLimit.retryAfterSec);
  }
  const mode = request.nextUrl.searchParams.get('mode');

  if (mode === 'lyrics') {
    let title = (request.nextUrl.searchParams.get('title')?.trim() || '').slice(0, 140);
    let artist = (request.nextUrl.searchParams.get('artist')?.trim() || '').slice(0, 140);
    const trackUrl = (request.nextUrl.searchParams.get('url')?.trim() || '').slice(0, 300);
    const rawDur = Number(request.nextUrl.searchParams.get('duration'));
    let durationSec = Number.isFinite(rawDur) && rawDur > 0 && rawDur <= 3600 ? Math.round(rawDur) : undefined;

    if (!title && !trackUrl) {
      return NextResponse.json(
        { lyrics: [], suggestedOffsetSec: 0, isSynced: false, youtubeVideoId: null, track: null },
        { status: 400 }
      );
    }

    let resolvedTrack: ResolvedTrackFallback | null = null;

    try {
      if (trackUrl) {
        const oembed = await resolveSpotifyOEmbed(trackUrl);
        if (oembed) {
          if (!title && oembed.title) title = oembed.title;
          if (!artist && oembed.artist) artist = oembed.artist;
          resolvedTrack = {
            title: title || oembed.title,
            artist: artist || oembed.artist,
            cover: oembed.cover || null,
          };
        }
      }

      if (title && (!durationSec || trackUrl)) {
        try {
          const queryStr = [title, artist].filter(Boolean).join(' ');
          const matches = await searchItunesSongs(queryStr);
          const best = matches.find((m) => Boolean(m.previewUrl)) || matches[0];
          if (best) {
            if (!durationSec && best.durationSec) {
              durationSec = best.durationSec;
            }
            if (trackUrl) {
              resolvedTrack = {
                title: title || best.title,
                artist: artist || best.artist,
                cover: resolvedTrack?.cover || best.cover || null,
                previewUrl: best.previewUrl || null,
                durationSec: durationSec || best.durationSec,
              };
              if (!artist && best.artist) artist = best.artist;
            }
          }
        } catch {
          // iTunes enrichment optional
        }
      }

      const [bundle, ytMatch] = await Promise.all([
        title
          ? fetchSyncedLyricsBundleFromLrclib(title, artist, durationSec)
          : Promise.resolve({ lyrics: [], suggestedOffsetSec: 0, isSynced: false }),
        title
          ? findOfficialYouTubeAudioVideoId(title, artist, durationSec)
          : Promise.resolve(null),
      ]);

      const youtubeVideoId = ytMatch?.videoId || null;
      if (resolvedTrack) {
        resolvedTrack.youtubeVideoId = youtubeVideoId;
        if (!resolvedTrack.durationSec && ytMatch?.durationSec) {
          resolvedTrack.durationSec = ytMatch.durationSec;
        }
      }

      return NextResponse.json(
        {
          lyrics: bundle.lyrics,
          suggestedOffsetSec: bundle.suggestedOffsetSec,
          isSynced: bundle.isSynced,
          youtubeVideoId,
          track: resolvedTrack,
        },
        {
          headers: {
            'Cache-Control': 'no-store, max-age=0',
          },
        }
      );
    } catch {
      return NextResponse.json(
        { lyrics: [], suggestedOffsetSec: 0, isSynced: false, youtubeVideoId: null, track: resolvedTrack },
        { status: 200 }
      );
    }
  }

  const query = (request.nextUrl.searchParams.get('q') || '').slice(0, 140);
  if (!query.trim()) {
    return NextResponse.json({ songs: [] }, { status: 200 });
  }

  try {
    const songs = await searchItunesSongs(query);
    return NextResponse.json(
      { songs },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      }
    );
  } catch (error) {
    console.error('Music search API failure:', error);
    return NextResponse.json(
      { songs: [], error: 'Unable to search music right now.' },
      { status: 502 }
    );
  }
}
