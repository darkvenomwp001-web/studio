'use server';
/**
 * @fileOverview An AI agent for searching songs using the iTunes Search API (Free, Real-time).
 *
 * - searchSongs - A function that returns a list of songs based on a query.
 * - SearchSongsInput - The input type for the function.
 * - SearchSongsOutput - The return type for the function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';
import { searchItunesSongs } from '@/lib/music-search';

const SongSchema = z.object({
    id: z.string().describe('The track ID.'),
    title: z.string().describe('The title of the song.'),
    artist: z.string().describe('The name of the artist.'),
    cover: z.string().describe('The URL of the album cover art.'),
    previewUrl: z.string().optional().describe('URL to a 30s audio preview.'),
    source: z.enum(['spotify', 'itunes']).default('itunes').describe('Source of the track.'),
    lyrics: z.array(z.object({
        time: z.number(),
        text: z.string(),
    })).describe('An array of time-stamped lyrics.'),
});

export type Song = z.infer<typeof SongSchema>;

const SearchSongsInputSchema = z.object({
  query: z.string().describe('The search term for songs or artists.'),
});
export type SearchSongsInput = z.infer<typeof SearchSongsInputSchema>;

const SearchSongsOutputSchema = z.object({
  songs: z.array(SongSchema).describe('A list of matching songs.'),
});
export type SearchSongsOutput = z.infer<typeof SearchSongsOutputSchema>;

async function performMusicSearch(query: string): Promise<Song[]> {
    if (!query.trim()) {
        return [];
    }
    try {
        const results = await searchItunesSongs(query);
        return results.map((s) => ({ ...s, source: s.source || 'itunes' }));
    } catch (error) {
        console.error("Music Search Service Failure:", error);
        return [];
    }
}

export async function searchSongs(input: SearchSongsInput): Promise<SearchSongsOutput> {
  return searchSongsFlow(input);
}

const searchSongsFlow = ai.defineFlow(
  {
    name: 'searchSongsFlow',
    inputSchema: SearchSongsInputSchema,
    outputSchema: SearchSongsOutputSchema,
  },
  async input => {
    const songs = await performMusicSearch(input.query);
    return { songs };
  }
);
