import { NextRequest, NextResponse } from 'next/server';
import { searchItunesSongs } from '@/lib/music-search';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get('q') || '';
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
