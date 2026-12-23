'use client';

import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { BookOpen, ArrowRight, Users, FileText, Network } from 'lucide-react';
import type { StoryCompendiumData } from '@/types';

interface StoryCompendiumProps {
  storyId: string;
  initialNotes?: string;
  compendium?: StoryCompendiumData;
}

export default function StoryCompendium({ storyId, compendium }: StoryCompendiumProps) {
  const charCount = compendium?.characters?.length ?? 0;
  const noteCount = compendium?.notes?.filter((n) => !n.isArchived).length ?? 0;
  const nodeCount = compendium?.structure?.nodes?.length ?? 0;

  return (
    <Card className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
      <CardHeader className="pb-3 border-b border-border/50 bg-muted/20">
        <CardTitle className="flex items-center gap-2 text-base font-headline text-foreground">
          <BookOpen className="h-4 w-4 text-primary" /> Story Compendium
        </CardTitle>
        <CardDescription className="text-xs">
          Manage character profiles, rich notebooks, and relationship trees in a dedicated studio.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-muted/35 border border-border/40 px-2 py-2.5">
            <Users className="h-3.5 w-3.5 mx-auto mb-1 text-primary" />
            <p className="text-sm font-black tabular-nums leading-none">{charCount}</p>
            <p className="text-[10px] font-medium text-muted-foreground mt-1">Characters</p>
          </div>
          <div className="rounded-2xl bg-muted/35 border border-border/40 px-2 py-2.5">
            <FileText className="h-3.5 w-3.5 mx-auto mb-1 text-primary" />
            <p className="text-sm font-black tabular-nums leading-none">{noteCount}</p>
            <p className="text-[10px] font-medium text-muted-foreground mt-1">Notes</p>
          </div>
          <div className="rounded-2xl bg-muted/35 border border-border/40 px-2 py-2.5">
            <Network className="h-3.5 w-3.5 mx-auto mb-1 text-primary" />
            <p className="text-sm font-black tabular-nums leading-none">{nodeCount}</p>
            <p className="text-[10px] font-medium text-muted-foreground mt-1">Nodes</p>
          </div>
        </div>

        <Button
          asChild
          className="w-full h-11 rounded-2xl font-bold text-sm shadow-md shadow-primary/15 gap-2"
        >
          <Link href={`/write/compendium?storyId=${encodeURIComponent(storyId)}`}>
            <span>Edit Characters Info</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
