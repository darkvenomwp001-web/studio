'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Header from '@/components/layout/Header';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ArrowLeft, BookOpen, Loader2, User, Users, Edit } from 'lucide-react';
import { db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { useAuth } from '@/hooks/useAuth';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { getOfflineStory } from '@/lib/offline-db';
import { normalizeStoryCompendium } from '@/lib/compendium';
import { cn } from '@/lib/utils';
import type { Story } from '@/types';
import CharacterProfileView from '@/components/compendium/CharacterProfileView';

export default function CharactersPageClient({ storyId }: { storyId: string }) {
  const { user } = useAuth();
  const isOnline = useOnlineStatus();
  const isOffline = !isOnline;

  const [story, setStory] = useState<Story | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);

  useEffect(() => {
    if (!storyId) {
      setIsLoading(false);
      return;
    }

    if (isOffline) {
      getOfflineStory(storyId)
        .then((offline) => {
          if (offline) setStory(offline);
          setIsLoading(false);
        })
        .catch(() => setIsLoading(false));
      return;
    }

    const unsub = onSnapshot(
      doc(db, 'stories', storyId),
      (snap) => {
        if (snap.exists()) {
          setStory({ id: snap.id, ...snap.data() } as Story);
        }
        setIsLoading(false);
      },
      async () => {
        const offline = await getOfflineStory(storyId);
        if (offline) setStory(offline);
        setIsLoading(false);
      }
    );

    return () => unsub();
  }, [storyId, isOffline]);

  const publishedCharacters = useMemo(() => {
    if (!story?.compendium) return [];
    const normalized = normalizeStoryCompendium(story.compendium, story.notes);
    return normalized.characters.filter((c) => c.isPublishedToReaders !== false);
  }, [story]);

  const activeCharacter = useMemo(() => {
    if (publishedCharacters.length === 0) return null;
    return (
      publishedCharacters.find((c) => c.id === selectedCharacterId) || publishedCharacters[0]
    );
  }, [publishedCharacters, selectedCharacterId]);

  const firstPublishedChapter = useMemo(() => {
    return (story?.chapters || [])
      .filter((ch) => ch.status === 'Published')
      .sort((a, b) => a.order - b.order)[0];
  }, [story]);

  const isAuthor =
    Boolean(user) &&
    Boolean(story) &&
    (story?.author?.id === user?.id || Boolean(story?.collaboratorIds?.includes(user?.id || '')));

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  if (!story) {
    return (
      <div className="min-h-screen bg-background pb-24">
        <Header />
        <main className="container mx-auto max-w-3xl px-4 py-16 text-center space-y-4">
          <Users className="h-12 w-12 mx-auto text-muted-foreground/40" />
          <h1 className="text-2xl font-headline font-bold">Story Not Found</h1>
          <Button asChild className="rounded-2xl font-bold">
            <Link href="/browse">Browse Stories</Link>
          </Button>
        </main>
        <BottomNavigationBar />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground pb-28 md:pb-12">
      <Header />
      <main className="container mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Button asChild variant="ghost" size="icon" className="h-10 w-10 rounded-full shrink-0">
              <Link href={`/stories/${story.id}`} title="Back to Story Details">
                <ArrowLeft className="h-5 w-5" />
              </Link>
            </Button>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-primary">
                Character Profiles
              </p>
              <h1 className="font-headline text-xl sm:text-2xl font-bold truncate">
                {story.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {firstPublishedChapter && (
              <Button asChild variant="outline" size="sm" className="rounded-xl font-bold gap-1.5">
                <Link href={`/stories/${story.id}/read/${firstPublishedChapter.id}`}>
                  <BookOpen className="h-4 w-4" /> Read Story
                </Link>
              </Button>
            )}
            {isAuthor && (
              <Button asChild size="sm" className="rounded-xl font-bold gap-1.5">
                <Link href={`/write/compendium?storyId=${encodeURIComponent(story.id)}`}>
                  <Edit className="h-4 w-4" /> Edit Characters
                </Link>
              </Button>
            )}
          </div>
        </div>

        {publishedCharacters.length === 0 ? (
          <Card className="rounded-3xl border border-dashed border-border p-12 text-center space-y-4">
            <Users className="h-12 w-12 mx-auto text-muted-foreground/40" />
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="font-headline text-xl font-bold">No Character Profiles Published Yet</h2>
              <p className="text-sm text-muted-foreground">
                The author hasn&apos;t published any character dossiers for readers yet.
              </p>
            </div>
            <Button asChild variant="outline" className="rounded-2xl font-bold">
              <Link href={`/stories/${story.id}`}>Back to Story Overview</Link>
            </Button>
          </Card>
        ) : (
          <div className="space-y-6 lg:space-y-0 lg:grid lg:grid-cols-[240px_1fr] lg:gap-8 lg:items-start">
            <div className="flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-visible pb-2 lg:pb-0 no-scrollbar lg:sticky lg:top-24">
              {publishedCharacters.map((ch) => {
                const isSelected = activeCharacter?.id === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setSelectedCharacterId(ch.id)}
                    className={cn(
                      'flex items-center gap-2.5 rounded-2xl border p-2 pr-4 lg:w-full shrink-0 transition-all text-left',
                      isSelected
                        ? 'border-primary bg-primary/10 shadow-sm'
                        : 'border-border/70 bg-card hover:bg-muted/50'
                    )}
                  >
                    <div className="h-10 w-10 rounded-xl overflow-hidden bg-muted border border-border/50 shrink-0 flex items-center justify-center">
                      {ch.portraitUrl ? (
                        <img src={ch.portraitUrl} alt={ch.name} className="h-full w-full object-cover" />
                      ) : (
                        <User className="h-4 w-4 text-muted-foreground" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className={cn('text-xs font-bold truncate max-w-[140px] lg:max-w-none', isSelected ? 'text-primary' : 'text-foreground')}>
                        {ch.name || 'Unnamed'}
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate max-w-[140px] lg:max-w-none">
                        {ch.roles?.[0] || 'Character'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {activeCharacter && (
              <div className="min-w-0">
                <CharacterProfileView
                  character={activeCharacter}
                  allCharacters={publishedCharacters}
                  onSelectCharacter={(id) => setSelectedCharacterId(id)}
                />
              </div>
            )}
          </div>
        )}
      </main>
      <BottomNavigationBar />
    </div>
  );
}
