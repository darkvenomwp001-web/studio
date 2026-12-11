import type { Song } from '@/types';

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

      return {
        id: String(item.trackId),
        title: String(item.trackName),
        artist: String(item.artistName || 'Unknown Artist'),
        cover,
        previewUrl,
        source: 'itunes' as const,
        lyrics: [
          { time: 5, text: `🎵 Listening to ${item.trackName}` },
          { time: 10, text: `by ${item.artistName || 'Unknown Artist'}` },
          { time: 15, text: 'Shared on DVHIDEOUT.' },
        ],
      };
    });
}
