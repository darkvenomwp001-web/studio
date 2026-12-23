'use client';

import { useMemo } from 'react';
import {
  User,
  Sparkles,
  Heart,
  ThumbsDown,
  Quote,
  Lightbulb,
  Users,
  EyeOff,
  Calendar,
  Briefcase,
  Ruler,
  Weight,
  Shield,
  AlertTriangle,
  Fingerprint,
  ArrowUpRight,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import type { CompendiumCharacter } from '@/types';
import { DEFAULT_VISIBLE_FIELDS } from '@/lib/compendium';

interface CharacterProfileViewProps {
  character: CompendiumCharacter;
  allCharacters?: CompendiumCharacter[];
  onSelectCharacter?: (characterId: string) => void;
  isAuthorPreview?: boolean;
  compact?: boolean;
}

export default function CharacterProfileView({
  character,
  allCharacters = [],
  onSelectCharacter,
  isAuthorPreview = false,
  compact = false,
}: CharacterProfileViewProps) {
  const vis = useMemo(
    () => ({ ...DEFAULT_VISIBLE_FIELDS, ...(character.visibleFields || {}) }),
    [character.visibleFields]
  );

  const statItems = useMemo(() => {
    const items: Array<{ label: string; value: string; icon: React.ReactNode }> = [];
    if (character.age?.trim()) items.push({ label: 'Age', value: character.age.trim(), icon: <User className="h-3.5 w-3.5" /> });
    if (character.gender?.trim()) items.push({ label: 'Gender', value: character.gender.trim(), icon: <Fingerprint className="h-3.5 w-3.5" /> });
    if (character.height?.trim()) items.push({ label: 'Height', value: character.height.trim(), icon: <Ruler className="h-3.5 w-3.5" /> });
    if (character.weight?.trim()) items.push({ label: 'Weight', value: character.weight.trim(), icon: <Weight className="h-3.5 w-3.5" /> });
    if (character.birthday?.trim()) items.push({ label: 'Birthday', value: character.birthday.trim(), icon: <Calendar className="h-3.5 w-3.5" /> });
    if (character.occupation?.trim()) items.push({ label: 'Occupation', value: character.occupation.trim(), icon: <Briefcase className="h-3.5 w-3.5" /> });
    if (character.status?.trim()) items.push({ label: 'Status', value: character.status.trim(), icon: <Shield className="h-3.5 w-3.5" /> });
    return items;
  }, [character]);

  const hiddenSectionLabels = useMemo(() => {
    const hidden: string[] = [];
    if (!vis.aliases && character.aliases?.trim()) hidden.push('Aliases');
    if (!vis.basicStats && statItems.length > 0) hidden.push('Identity Stats');
    if (!vis.role && character.roles?.length > 0) hidden.push('Roles');
    if (!vis.bio && (character.shortBio?.trim() || character.background?.trim())) hidden.push('Biography');
    if (!vis.personality && character.personality?.trim()) hidden.push('Personality');
    if (!vis.likesDislikes && (character.likes?.trim() || character.dislikes?.trim() || character.fearsWeaknesses?.trim() || character.signatureHabits?.trim())) {
      hidden.push('Preferences');
    }
    if (!vis.relationships && character.relationships?.length > 0) hidden.push('Relationships');
    if (!vis.quotes && character.quotes?.trim()) hidden.push('Quotes');
    if (!vis.trivia && character.trivia?.trim()) hidden.push('Trivia');
    if (!vis.customFields && character.customFields?.some((f) => f.label.trim() && f.value.trim())) hidden.push('Custom Fields');
    return hidden;
  }, [vis, character, statItems]);

  const quoteLines = useMemo(() => {
    if (!character.quotes?.trim()) return [];
    return character.quotes
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
  }, [character.quotes]);

  const triviaLines = useMemo(() => {
    if (!character.trivia?.trim()) return [];
    return character.trivia
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
  }, [character.trivia]);

  const findTargetCharacter = (targetId?: string, targetName?: string) => {
    if (targetId) {
      const byId = allCharacters.find((c) => c.id === targetId && (isAuthorPreview || c.isPublishedToReaders));
      if (byId) return byId;
    }
    if (targetName) {
      const normalized = targetName.trim().toLowerCase();
      return allCharacters.find(
        (c) => c.name.trim().toLowerCase() === normalized && (isAuthorPreview || c.isPublishedToReaders)
      );
    }
    return undefined;
  };

  return (
    <div className={cn('space-y-6', compact && 'space-y-4')}>
      {isAuthorPreview && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-primary">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>
              Reader Preview {character.isPublishedToReaders ? '(Visible to readers)' : '(Hidden draft — readers cannot see this character yet)'}
            </span>
          </div>
          {hiddenSectionLabels.length > 0 && (
            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <EyeOff className="h-3.5 w-3.5" />
              Hidden by visibility rules: {hiddenSectionLabels.join(', ')}
            </span>
          )}
        </div>
      )}

      {/* Portrait & Character Identity Hero */}
      <Card className="overflow-hidden rounded-3xl border border-border/70 bg-card shadow-sm">
        <CardContent className={cn('p-5 sm:p-7', compact && 'p-4')}>
          <div className={cn('flex flex-col gap-6', !compact && 'md:flex-row md:items-start')}>
            <div
              className={cn(
                'relative shrink-0 overflow-hidden rounded-2xl border border-border/70 bg-muted/40 shadow-sm mx-auto md:mx-0',
                compact ? 'w-36 aspect-[3/4]' : 'w-44 sm:w-52 aspect-[3/4]'
              )}
            >
              {character.portraitUrl ? (
                <img
                  src={character.portraitUrl}
                  alt={character.name || 'Character portrait'}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted-foreground/60 p-4 text-center">
                  <User className="h-12 w-12" />
                  <span className="text-[11px] font-medium">No Portrait</span>
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-4">
              <div className="space-y-1.5 text-center md:text-left">
                <h2 className={cn('font-headline font-bold tracking-tight text-foreground', compact ? 'text-xl' : 'text-2xl sm:text-3xl')}>
                  {character.name?.trim() || 'Unnamed Character'}
                </h2>
                {vis.aliases && character.aliases?.trim() && (
                  <p className="text-sm text-muted-foreground font-medium">
                    Also known as <span className="text-foreground/90">{character.aliases}</span>
                  </p>
                )}
              </div>

              {vis.role && character.roles && character.roles.length > 0 && (
                <div className="flex flex-wrap items-center justify-center md:justify-start gap-1.5">
                  {character.roles.map((role) => (
                    <Badge
                      key={role}
                      variant="secondary"
                      className="rounded-lg border border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary"
                    >
                      {role}
                    </Badge>
                  ))}
                </div>
              )}

              {vis.basicStats && statItems.length > 0 && (
                <div className={cn('grid gap-2.5 pt-1', compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3')}>
                  {statItems.map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-border/60 bg-muted/25 px-3 py-2"
                    >
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        {item.icon}
                        <span>{item.label}</span>
                      </div>
                      <p className="mt-0.5 text-sm font-semibold text-foreground break-words">
                        {item.value}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {vis.customFields &&
                character.customFields &&
                character.customFields.some((f) => f.label.trim() && f.value.trim()) && (
                  <div className={cn('grid gap-2.5 pt-1', compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3')}>
                    {character.customFields
                      .filter((f) => f.label.trim() && f.value.trim())
                      .map((field) => (
                        <div
                          key={field.id}
                          className="rounded-xl border border-border/60 bg-muted/25 px-3 py-2"
                        >
                          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            {field.label}
                          </p>
                          <p className="mt-0.5 text-sm font-semibold text-foreground break-words">
                            {field.value}
                          </p>
                        </div>
                      ))}
                  </div>
                )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Personality & Background */}
      {((vis.bio && (character.shortBio?.trim() || character.background?.trim())) ||
        (vis.personality && character.personality?.trim())) && (
        <Card className="rounded-3xl border border-border/70 bg-card shadow-sm">
          <CardContent className={cn('p-5 sm:p-7 space-y-5', compact && 'p-4 space-y-4')}>
            <h3 className="text-base font-headline font-bold text-foreground">
              Personality &amp; Background
            </h3>

            {vis.bio && character.shortBio?.trim() && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Short Biography
                </p>
                <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-line">
                  {character.shortBio}
                </p>
              </div>
            )}

            {vis.personality && character.personality?.trim() && (
              <>
                {vis.bio && character.shortBio?.trim() && <Separator className="opacity-50" />}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Personality
                  </p>
                  <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-line">
                    {character.personality}
                  </p>
                </div>
              </>
            )}

            {vis.bio && character.background?.trim() && (
              <>
                <Separator className="opacity-50" />
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Background &amp; Story Arc
                  </p>
                  <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-line">
                    {character.background}
                  </p>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Preferences */}
      {vis.likesDislikes &&
        (character.likes?.trim() ||
          character.dislikes?.trim() ||
          character.fearsWeaknesses?.trim() ||
          character.signatureHabits?.trim()) && (
          <Card className="rounded-3xl border border-border/70 bg-card shadow-sm">
            <CardContent className={cn('p-5 sm:p-7 space-y-4', compact && 'p-4')}>
              <h3 className="text-base font-headline font-bold text-foreground">Preferences &amp; Traits</h3>
              <div className={cn('grid gap-3', compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2')}>
                {character.likes?.trim() && (
                  <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      <Heart className="h-3.5 w-3.5" />
                      <span>Likes</span>
                    </div>
                    <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-line">
                      {character.likes}
                    </p>
                  </div>
                )}

                {character.dislikes?.trim() && (
                  <div className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-4 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                      <ThumbsDown className="h-3.5 w-3.5" />
                      <span>Dislikes</span>
                    </div>
                    <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-line">
                      {character.dislikes}
                    </p>
                  </div>
                )}

                {character.fearsWeaknesses?.trim() && (
                  <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>Fears &amp; Weaknesses</span>
                    </div>
                    <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-line">
                      {character.fearsWeaknesses}
                    </p>
                  </div>
                )}

                {character.signatureHabits?.trim() && (
                  <div className="rounded-2xl border border-border/60 bg-muted/30 p-4 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                      <Sparkles className="h-3.5 w-3.5 text-primary" />
                      <span>Signature Habits</span>
                    </div>
                    <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-line">
                      {character.signatureHabits}
                    </p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

      {/* Relationships */}
      {vis.relationships && character.relationships && character.relationships.length > 0 && (
        <Card className="rounded-3xl border border-border/70 bg-card shadow-sm">
          <CardContent className={cn('p-5 sm:p-7 space-y-4', compact && 'p-4')}>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              <h3 className="text-base font-headline font-bold text-foreground">
                Relationships with Other Characters
              </h3>
            </div>
            <div className={cn('grid gap-3', compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2')}>
              {character.relationships.map((rel) => {
                const linkedChar = findTargetCharacter(rel.targetCharacterId, rel.targetName);
                const canClick = Boolean(linkedChar && onSelectCharacter);
                return (
                  <div
                    key={rel.id}
                    onClick={canClick ? () => onSelectCharacter?.(linkedChar!.id) : undefined}
                    className={cn(
                      'rounded-2xl border border-border/60 bg-muted/25 p-4 space-y-1.5 transition-all',
                      canClick && 'cursor-pointer hover:border-primary/40 hover:bg-primary/5'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {linkedChar?.portraitUrl ? (
                          <img
                            src={linkedChar.portraitUrl}
                            alt={linkedChar.name}
                            className="h-8 w-8 rounded-full object-cover border border-border/60 shrink-0"
                          />
                        ) : (
                          <div className="h-8 w-8 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <User className="h-4 w-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-foreground truncate flex items-center gap-1">
                            <span>{linkedChar?.name || rel.targetName || 'Unknown'}</span>
                            {canClick && <ArrowUpRight className="h-3.5 w-3.5 text-primary shrink-0" />}
                          </p>
                          <p className="text-[11px] font-semibold text-primary">
                            {rel.relationType || 'Connected'}
                          </p>
                        </div>
                      </div>
                    </div>
                    {rel.description?.trim() && (
                      <p className="text-xs leading-relaxed text-muted-foreground pt-1">
                        {rel.description}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Quotes & Trivia */}
      {((vis.quotes && quoteLines.length > 0) || (vis.trivia && triviaLines.length > 0)) && (
        <div className={cn('grid gap-4', compact || !(vis.quotes && quoteLines.length > 0 && vis.trivia && triviaLines.length > 0) ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2')}>
          {vis.quotes && quoteLines.length > 0 && (
            <Card className="rounded-3xl border border-border/70 bg-card shadow-sm">
              <CardContent className={cn('p-5 sm:p-6 space-y-3', compact && 'p-4')}>
                <div className="flex items-center gap-2 text-primary">
                  <Quote className="h-4 w-4" />
                  <h3 className="text-base font-headline font-bold text-foreground">Character Quotes</h3>
                </div>
                <div className="space-y-2.5">
                  {quoteLines.map((q, idx) => (
                    <blockquote
                      key={idx}
                      className="rounded-2xl border-l-2 border-primary bg-muted/30 px-4 py-2.5 text-sm italic text-foreground/90"
                    >
                      &ldquo;{q.replace(/^["“]|["”]$/g, '')}&rdquo;
                    </blockquote>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {vis.trivia && triviaLines.length > 0 && (
            <Card className="rounded-3xl border border-border/70 bg-card shadow-sm">
              <CardContent className={cn('p-5 sm:p-6 space-y-3', compact && 'p-4')}>
                <div className="flex items-center gap-2 text-amber-500">
                  <Lightbulb className="h-4 w-4" />
                  <h3 className="text-base font-headline font-bold text-foreground">Character Trivia</h3>
                </div>
                <ul className="space-y-2">
                  {triviaLines.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm text-foreground/90">
                      <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                      <span className="leading-relaxed">{item}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
