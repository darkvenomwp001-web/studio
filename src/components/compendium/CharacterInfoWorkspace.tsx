'use client';

import { useState, useRef } from 'react';
import {
  Plus,
  User,
  UploadCloud,
  Trash2,
  Eye,
  Edit3,
  Copy,
  MoreHorizontal,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Link2,
  Sparkles,
  Loader2,
  Check,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { useToast } from '@/hooks/use-toast';
import {
  COMPENDIUM_ROLE_PRESETS,
  DEFAULT_VISIBLE_FIELDS,
  RELATIONSHIP_TYPE_PRESETS,
  createCompendiumId,
  createEmptyCharacter,
} from '@/lib/compendium';
import type {
  CharacterVisibleFieldKey,
  CompendiumCharacter,
} from '@/types';
import CharacterProfileView from '@/components/compendium/CharacterProfileView';

interface CharacterInfoWorkspaceProps {
  characters: CompendiumCharacter[];
  selectedCharacterId: string | null;
  onSelectCharacter: (id: string) => void;
  onChangeCharacters: (next: CompendiumCharacter[]) => void;
  isSidebarOpen: boolean;
}

const VISIBILITY_CONTROLS: Array<{ key: CharacterVisibleFieldKey; label: string; hint: string }> = [
  { key: 'aliases', label: 'Aliases & Nicknames', hint: 'Alternate names shown under title' },
  { key: 'basicStats', label: 'Identity Stats', hint: 'Age, gender, height, weight, birthday, occupation' },
  { key: 'role', label: 'Assigned Roles', hint: 'Role tags like Main Lead or Love Interest' },
  { key: 'bio', label: 'Short Bio & Background', hint: 'Reader biography and origin story' },
  { key: 'personality', label: 'Personality', hint: 'Temperament and character traits' },
  { key: 'likesDislikes', label: 'Preferences & Habits', hint: 'Likes, dislikes, fears, signature habits' },
  { key: 'relationships', label: 'Relationships', hint: 'Connections with other characters' },
  { key: 'quotes', label: 'Character Quotes', hint: 'Memorable dialogue lines' },
  { key: 'trivia', label: 'Published Trivia', hint: 'Fun facts for readers' },
  { key: 'customFields', label: 'Custom Identity Fields', hint: 'Author-added extra fields' },
];

export default function CharacterInfoWorkspace({
  characters,
  selectedCharacterId,
  onSelectCharacter,
  onChangeCharacters,
  isSidebarOpen,
}: CharacterInfoWorkspaceProps) {
  const { toast } = useToast();
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [isUploadingPortrait, setIsUploadingPortrait] = useState(false);
  const [customRoleInput, setCustomRoleInput] = useState('');
  const [draggedCharId, setDraggedCharId] = useState<string | null>(null);
  const portraitInputRef = useRef<HTMLInputElement | null>(null);

  const activeChar =
    characters.find((c) => c.id === selectedCharacterId) || characters[0] || null;

  const updateActiveCharacter = (updater: (prev: CompendiumCharacter) => CompendiumCharacter) => {
    if (!activeChar) return;
    const now = new Date().toISOString();
    onChangeCharacters(
      characters.map((ch) =>
        ch.id === activeChar.id ? { ...updater(ch), updatedAt: now } : ch
      )
    );
  };

  const handleAddCharacter = () => {
    const newChar = createEmptyCharacter(characters.length);
    newChar.name = `Character ${characters.length + 1}`;
    onChangeCharacters([...characters, newChar]);
    onSelectCharacter(newChar.id);
    setIsPreviewMode(false);
  };

  const handleDuplicateCharacter = (char: CompendiumCharacter) => {
    const dup: CompendiumCharacter = {
      ...JSON.parse(JSON.stringify(char)),
      id: createCompendiumId('char'),
      name: `${char.name || 'Character'} (Copy)`,
      order: characters.length,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    onChangeCharacters([...characters, dup]);
    onSelectCharacter(dup.id);
    toast({ title: 'Character Duplicated' });
  };

  const handleDeleteCharacter = (charId: string) => {
    const remaining = characters
      .filter((c) => c.id !== charId)
      .map((c, idx) => ({ ...c, order: idx }));
    onChangeCharacters(remaining);
    if (activeChar?.id === charId) {
      onSelectCharacter(remaining[0]?.id || '');
    }
    toast({ title: 'Character Deleted' });
  };

  const moveCharacter = (charId: string, direction: -1 | 1) => {
    const idx = characters.findIndex((c) => c.id === charId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= characters.length) return;
    const next = [...characters];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    onChangeCharacters(next.map((c, i) => ({ ...c, order: i })));
  };

  const handleDropReorder = (targetId: string) => {
    if (!draggedCharId || draggedCharId === targetId) return;
    const fromIdx = characters.findIndex((c) => c.id === draggedCharId);
    const toIdx = characters.findIndex((c) => c.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...characters];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onChangeCharacters(next.map((c, i) => ({ ...c, order: i })));
    setDraggedCharId(null);
  };

  const handlePortraitUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeChar) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Please choose an image file', variant: 'destructive' });
      return;
    }
    setIsUploadingPortrait(true);
    try {
      const url = await uploadToCloudinary(file, 'image');
      updateActiveCharacter((c) => ({ ...c, portraitUrl: url }));
      toast({ title: 'Portrait uploaded' });
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err?.message || 'Try another image.', variant: 'destructive' });
    } finally {
      setIsUploadingPortrait(false);
    }
  };

  const toggleRole = (role: string) => {
    if (!activeChar) return;
    const exists = activeChar.roles.includes(role);
    updateActiveCharacter((c) => ({
      ...c,
      roles: exists ? c.roles.filter((r) => r !== role) : [...c.roles, role],
    }));
  };

  const addCustomRole = () => {
    const clean = customRoleInput.trim();
    if (!clean || !activeChar) return;
    if (!activeChar.roles.includes(clean)) {
      updateActiveCharacter((c) => ({ ...c, roles: [...c.roles, clean] }));
    }
    setCustomRoleInput('');
  };

  const addCustomField = () => {
    if (!activeChar) return;
    updateActiveCharacter((c) => ({
      ...c,
      customFields: [
        ...c.customFields,
        { id: createCompendiumId('cf'), label: '', value: '' },
      ],
    }));
  };

  const addRelationship = () => {
    if (!activeChar) return;
    const otherChar = characters.find((c) => c.id !== activeChar.id);
    updateActiveCharacter((c) => ({
      ...c,
      relationships: [
        ...c.relationships,
        {
          id: createCompendiumId('rel'),
          targetCharacterId: otherChar?.id,
          targetName: otherChar?.name || '',
          relationType: RELATIONSHIP_TYPE_PRESETS[0].label,
          description: '',
        },
      ],
    }));
  };

  const allAvailableRoles = Array.from(
    new Set([...COMPENDIUM_ROLE_PRESETS, ...(activeChar?.roles || [])])
  );

  return (
    <div className="flex flex-col lg:flex-row gap-5 min-h-[calc(100vh-11rem)]">
      {/* Cast Roster Sidebar */}
      {isSidebarOpen && (
        <aside className="w-full lg:w-72 shrink-0">
          <Card className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden lg:sticky lg:top-24">
            <CardHeader className="p-4 border-b border-border/50 bg-muted/20">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm font-headline font-bold">Characters</CardTitle>
                  <CardDescription className="text-[11px]">
                    {characters.length} {characters.length === 1 ? 'profile' : 'profiles'}
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  onClick={handleAddCharacter}
                  className="h-8 rounded-xl px-3 text-xs font-bold gap-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-2.5 space-y-1.5 max-h-[60vh] lg:max-h-[calc(100vh-16rem)] overflow-y-auto">
              {characters.length === 0 ? (
                <div className="py-8 px-3 text-center space-y-3">
                  <User className="h-8 w-8 mx-auto text-muted-foreground/40" />
                  <p className="text-xs text-muted-foreground">
                    Create your first character sheet to build reader profiles.
                  </p>
                  <Button size="sm" variant="outline" onClick={handleAddCharacter} className="rounded-xl text-xs">
                    <Plus className="h-3.5 w-3.5 mr-1" /> Add Character
                  </Button>
                </div>
              ) : (
                characters.map((ch, index) => {
                  const isSelected = activeChar?.id === ch.id;
                  return (
                    <div
                      key={ch.id}
                      draggable
                      onDragStart={() => setDraggedCharId(ch.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDropReorder(ch.id)}
                      onClick={() => onSelectCharacter(ch.id)}
                      className={cn(
                        'group flex items-center gap-2.5 rounded-2xl p-2 cursor-pointer border transition-all',
                        isSelected
                          ? 'border-primary/40 bg-primary/10 shadow-sm'
                          : 'border-transparent hover:bg-muted/50'
                      )}
                    >
                      <GripVertical className="h-3.5 w-3.5 text-muted-foreground/40 shrink-0 hidden sm:block" />
                      <div className="h-10 w-10 rounded-xl overflow-hidden bg-muted shrink-0 border border-border/50 flex items-center justify-center">
                        {ch.portraitUrl ? (
                          <img src={ch.portraitUrl} alt={ch.name} className="h-full w-full object-cover" />
                        ) : (
                          <User className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={cn('text-xs font-bold truncate', isSelected ? 'text-primary' : 'text-foreground')}>
                          {ch.name?.trim() || 'Unnamed Character'}
                        </p>
                        <p className="text-[10px] text-muted-foreground truncate">
                          {ch.roles?.[0] || (ch.isPublishedToReaders ? 'Published' : 'Draft')}
                        </p>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 rounded-lg opacity-70 hover:opacity-100 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <MoreHorizontal className="h-3.5 w-3.5" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44 rounded-xl">
                          <DropdownMenuItem onClick={() => handleDuplicateCharacter(ch)}>
                            <Copy className="h-3.5 w-3.5 mr-2" /> Duplicate
                          </DropdownMenuItem>
                          <DropdownMenuItem disabled={index === 0} onClick={() => moveCharacter(ch.id, -1)}>
                            <ArrowUp className="h-3.5 w-3.5 mr-2" /> Move Up
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={index === characters.length - 1}
                            onClick={() => moveCharacter(ch.id, 1)}
                          >
                            <ArrowDown className="h-3.5 w-3.5 mr-2" /> Move Down
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onClick={() => handleDeleteCharacter(ch.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 mr-2" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </aside>
      )}

      {/* Main Character Form / Preview */}
      <div className="flex-1 min-w-0 space-y-5 pb-24">
        {!activeChar ? (
          <Card className="rounded-3xl border border-dashed border-border p-10 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <User className="h-7 w-7" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="font-headline text-xl font-bold">No Character Selected</h3>
              <p className="text-sm text-muted-foreground">
                Build detailed character dossiers with portraits, personality, preferences, relationships, and multi-role tags — then publish them cleanly to readers.
              </p>
            </div>
            <Button onClick={handleAddCharacter} className="rounded-2xl font-bold gap-2">
              <Plus className="h-4 w-4" /> Create First Character
            </Button>
          </Card>
        ) : (
          <>
            {/* Top Mode Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card px-4 py-3 shadow-sm">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-10 w-10 rounded-xl overflow-hidden bg-muted border border-border/60 shrink-0 flex items-center justify-center">
                  {activeChar.portraitUrl ? (
                    <img src={activeChar.portraitUrl} alt={activeChar.name} className="h-full w-full object-cover" />
                  ) : (
                    <User className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">
                    {activeChar.name?.trim() || 'Unnamed Character'}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {activeChar.isPublishedToReaders ? 'Visible on Reader Character Profiles' : 'Private Author Draft'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-muted/30 px-3 py-1.5">
                  <Label htmlFor="publish-char-switch" className="text-xs font-semibold cursor-pointer">
                    Publish to Readers
                  </Label>
                  <Switch
                    id="publish-char-switch"
                    checked={activeChar.isPublishedToReaders}
                    onCheckedChange={(checked) =>
                      updateActiveCharacter((c) => ({ ...c, isPublishedToReaders: checked }))
                    }
                  />
                </div>

                <Button
                  variant={isPreviewMode ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setIsPreviewMode(!isPreviewMode)}
                  className="h-9 rounded-xl font-bold gap-1.5"
                >
                  {isPreviewMode ? (
                    <>
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Back to Edit</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      <span>Preview</span>
                    </>
                  )}
                </Button>
              </div>
            </div>

            {isPreviewMode ? (
              <CharacterProfileView
                character={activeChar}
                allCharacters={characters}
                onSelectCharacter={(id) => onSelectCharacter(id)}
                isAuthorPreview
              />
            ) : (
              <div className="space-y-5">
                {/* 1. Character Identity + Portrait */}
                <Card className="rounded-3xl border border-border/70 bg-card shadow-sm">
                  <CardHeader className="pb-3 border-b border-border/50 bg-muted/20">
                    <CardTitle className="font-headline text-lg">Character Identity</CardTitle>
                    <CardDescription className="text-xs">
                      Portrait, names, physical details, and custom character attributes.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-5 sm:p-6 space-y-6">
                    <div className="flex flex-col sm:flex-row gap-5 items-start">
                      <div className="w-36 sm:w-40 shrink-0 space-y-2.5 mx-auto sm:mx-0">
                        <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl border-2 border-dashed border-border bg-muted/30 flex items-center justify-center">
                          {activeChar.portraitUrl ? (
                            <img
                              src={activeChar.portraitUrl}
                              alt={activeChar.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="text-center p-3 text-muted-foreground space-y-1">
                              <User className="h-8 w-8 mx-auto opacity-50" />
                              <p className="text-[11px] font-medium">Character Portrait</p>
                            </div>
                          )}
                          {isUploadingPortrait && (
                            <div className="absolute inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center">
                              <Loader2 className="h-6 w-6 animate-spin text-primary" />
                            </div>
                          )}
                        </div>
                        <input
                          ref={portraitInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handlePortraitUpload}
                        />
                        <div className="flex gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => portraitInputRef.current?.click()}
                            disabled={isUploadingPortrait}
                            className="flex-1 h-8 rounded-xl text-xs font-semibold"
                          >
                            <UploadCloud className="h-3.5 w-3.5 mr-1.5" />
                            Upload
                          </Button>
                          {activeChar.portraitUrl && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => updateActiveCharacter((c) => ({ ...c, portraitUrl: '' }))}
                              className="h-8 w-8 rounded-xl text-destructive"
                              title="Remove portrait"
                            >
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5 sm:col-span-2">
                          <Label className="text-xs font-bold">Full Name</Label>
                          <Input
                            value={activeChar.name}
                            onChange={(e) =>
                              updateActiveCharacter((c) => ({ ...c, name: e.target.value }))
                            }
                            placeholder="e.g. Elena Vance"
                            className="rounded-xl"
                          />
                        </div>
                        <div className="space-y-1.5 sm:col-span-2">
                          <Label className="text-xs font-bold">Aliases / Nicknames</Label>
                          <Input
                            value={activeChar.aliases}
                            onChange={(e) =>
                              updateActiveCharacter((c) => ({ ...c, aliases: e.target.value }))
                            }
                            placeholder="e.g. The Silver Fox, El, Agent 09"
                            className="rounded-xl"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-bold">Age</Label>
                          <Input
                            value={activeChar.age}
                            onChange={(e) =>
                              updateActiveCharacter((c) => ({ ...c, age: e.target.value }))
                            }
                            placeholder="e.g. 24"
                            className="rounded-xl"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-bold">Gender / Pronouns</Label>
                          <Input
                            value={activeChar.gender}
                            onChange={(e) =>
                              updateActiveCharacter((c) => ({ ...c, gender: e.target.value }))
                            }
                            placeholder="e.g. Female (she/her)"
                            className="rounded-xl"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-bold">Height</Label>
                          <Input
                            value={activeChar.height}
                            onChange={(e) =>
                              updateActiveCharacter((c) => ({ ...c, height: e.target.value }))
                            }
                            placeholder="e.g. 5'7&quot; (170 cm)"
                            className="rounded-xl"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-bold">Weight</Label>
                          <Input
                            value={activeChar.weight}
                            onChange={(e) =>
                              updateActiveCharacter((c) => ({ ...c, weight: e.target.value }))
                            }
                            placeholder="e.g. 58 kg (128 lbs)"
                            className="rounded-xl"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-bold">Birthday</Label>
                          <Input
                            value={activeChar.birthday}
                            onChange={(e) =>
                              updateActiveCharacter((c) => ({ ...c, birthday: e.target.value }))
                            }
                            placeholder="e.g. October 14"
                            className="rounded-xl"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-bold">Occupation / Affiliation</Label>
                          <Input
                            value={activeChar.occupation}
                            onChange={(e) =>
                              updateActiveCharacter((c) => ({ ...c, occupation: e.target.value }))
                            }
                            placeholder="e.g. Royal Archivist, Syndicate Heir"
                            className="rounded-xl"
                          />
                        </div>
                        <div className="space-y-1.5 sm:col-span-2">
                          <Label className="text-xs font-bold">Current Story Status</Label>
                          <Input
                            value={activeChar.status}
                            onChange={(e) =>
                              updateActiveCharacter((c) => ({ ...c, status: e.target.value }))
                            }
                            placeholder="e.g. Alive, Missing, Awakened"
                            className="rounded-xl"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Dynamic Custom Identity Fields */}
                    <div className="space-y-3 pt-2 border-t border-border/50">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-bold text-foreground">Custom Identity Info Fields</p>
                          <p className="text-[11px] text-muted-foreground">
                            Add any extra attributes your story needs (Zodiac, Magic Affinity, Blood Type, Weapon, etc.).
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={addCustomField}
                          className="h-8 rounded-xl text-xs font-bold gap-1"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add Field
                        </Button>
                      </div>

                      {activeChar.customFields.length > 0 && (
                        <div className="space-y-2">
                          {activeChar.customFields.map((field) => (
                            <div key={field.id} className="flex flex-col sm:flex-row gap-2">
                              <Input
                                value={field.label}
                                onChange={(e) =>
                                  updateActiveCharacter((c) => ({
                                    ...c,
                                    customFields: c.customFields.map((cf) =>
                                      cf.id === field.id ? { ...cf, label: e.target.value } : cf
                                    ),
                                  }))
                                }
                                placeholder="Field Label (e.g. Elemental Affinity)"
                                className="sm:w-1/3 rounded-xl"
                              />
                              <Input
                                value={field.value}
                                onChange={(e) =>
                                  updateActiveCharacter((c) => ({
                                    ...c,
                                    customFields: c.customFields.map((cf) =>
                                      cf.id === field.id ? { ...cf, value: e.target.value } : cf
                                    ),
                                  }))
                                }
                                placeholder="Value (e.g. Shadow Flame)"
                                className="flex-1 rounded-xl"
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() =>
                                  updateActiveCharacter((c) => ({
                                    ...c,
                                    customFields: c.customFields.filter((cf) => cf.id !== field.id),
                                  }))
                                }
                                className="rounded-xl text-destructive shrink-0"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* 2. Personality and Background */}
                <Card className="rounded-3xl border border-border/70 bg-card shadow-sm">
                  <CardHeader className="pb-3 border-b border-border/50 bg-muted/20">
                    <CardTitle className="font-headline text-lg">Personality &amp; Background</CardTitle>
                    <CardDescription className="text-xs">
                      Reader biography, inner nature, backstory, quotes, and fun trivia.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-5 sm:p-6 space-y-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Short Biography</Label>
                      <Textarea
                        value={activeChar.shortBio}
                        onChange={(e) =>
                          updateActiveCharacter((c) => ({ ...c, shortBio: e.target.value }))
                        }
                        placeholder="A spoiler-safe introduction readers see first..."
                        className="min-h-[90px] rounded-2xl"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Personality</Label>
                      <Textarea
                        value={activeChar.personality}
                        onChange={(e) =>
                          updateActiveCharacter((c) => ({ ...c, personality: e.target.value }))
                        }
                        placeholder="How they think, speak, react under pressure, and treat others..."
                        className="min-h-[95px] rounded-2xl"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Background &amp; History</Label>
                      <Textarea
                        value={activeChar.background}
                        onChange={(e) =>
                          updateActiveCharacter((c) => ({ ...c, background: e.target.value }))
                        }
                        placeholder="Upbringing, defining past events, hidden scars..."
                        className="min-h-[100px] rounded-2xl"
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-bold">Character Quotes (one per line)</Label>
                        <Textarea
                          value={activeChar.quotes}
                          onChange={(e) =>
                            updateActiveCharacter((c) => ({ ...c, quotes: e.target.value }))
                          }
                          placeholder="&quot;Even crowns rust when the blood dries.&quot;"
                          className="min-h-[90px] rounded-2xl"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-bold">Published Character Trivia (one per line)</Label>
                        <Textarea
                          value={activeChar.trivia}
                          onChange={(e) =>
                            updateActiveCharacter((c) => ({ ...c, trivia: e.target.value }))
                          }
                          placeholder="Always wears an antique silver ring on the left thumb."
                          className="min-h-[90px] rounded-2xl"
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* 3. Preferences & Relationships */}
                <Card className="rounded-3xl border border-border/70 bg-card shadow-sm">
                  <CardHeader className="pb-3 border-b border-border/50 bg-muted/20">
                    <CardTitle className="font-headline text-lg">Preferences &amp; Relationships</CardTitle>
                    <CardDescription className="text-xs">
                      Likes, dislikes, vulnerabilities, habits, and connections to other characters.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-5 sm:p-6 space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-bold">Likes</Label>
                        <Textarea
                          value={activeChar.likes}
                          onChange={(e) =>
                            updateActiveCharacter((c) => ({ ...c, likes: e.target.value }))
                          }
                          placeholder="Bitter espresso, midnight rain, old jazz records..."
                          className="min-h-[85px] rounded-2xl"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-bold">Dislikes</Label>
                        <Textarea
                          value={activeChar.dislikes}
                          onChange={(e) =>
                            updateActiveCharacter((c) => ({ ...c, dislikes: e.target.value }))
                          }
                          placeholder="Broken promises, crowded ballrooms, deceit..."
                          className="min-h-[85px] rounded-2xl"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-bold">Fears &amp; Weaknesses</Label>
                        <Textarea
                          value={activeChar.fearsWeaknesses}
                          onChange={(e) =>
                            updateActiveCharacter((c) => ({ ...c, fearsWeaknesses: e.target.value }))
                          }
                          placeholder="Claustrophobia, trusting too easily..."
                          className="min-h-[80px] rounded-2xl"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-bold">Signature Habits</Label>
                        <Textarea
                          value={activeChar.signatureHabits}
                          onChange={(e) =>
                            updateActiveCharacter((c) => ({ ...c, signatureHabits: e.target.value }))
                          }
                          placeholder="Taps collarbone when lying, hums softly before fights..."
                          className="min-h-[80px] rounded-2xl"
                        />
                      </div>
                    </div>

                    <div className="space-y-3 pt-2 border-t border-border/50">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Link2 className="h-4 w-4 text-primary" />
                          <span className="text-xs font-bold">Relationships with Other Characters</span>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={addRelationship}
                          className="h-8 rounded-xl text-xs font-bold gap-1"
                        >
                          <Plus className="h-3.5 w-3.5" /> Add Connection
                        </Button>
                      </div>

                      {activeChar.relationships.map((rel) => (
                        <div
                          key={rel.id}
                          className="rounded-2xl border border-border/60 bg-muted/20 p-3.5 space-y-3"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <Select
                              value={rel.targetCharacterId || 'custom'}
                              onValueChange={(val) => {
                                const found = characters.find((c) => c.id === val);
                                updateActiveCharacter((c) => ({
                                  ...c,
                                  relationships: c.relationships.map((r) =>
                                    r.id === rel.id
                                      ? {
                                          ...r,
                                          targetCharacterId: val === 'custom' ? undefined : val,
                                          targetName: found ? found.name : r.targetName,
                                        }
                                      : r
                                  ),
                                }));
                              }}
                            >
                              <SelectTrigger className="rounded-xl h-9 text-xs">
                                <SelectValue placeholder="Choose character" />
                              </SelectTrigger>
                              <SelectContent>
                                {characters
                                  .filter((c) => c.id !== activeChar.id)
                                  .map((c) => (
                                    <SelectItem key={c.id} value={c.id}>
                                      {c.name || 'Unnamed Character'}
                                    </SelectItem>
                                  ))}
                                <SelectItem value="custom">Custom Name...</SelectItem>
                              </SelectContent>
                            </Select>

                            <Input
                              value={rel.targetName}
                              onChange={(e) =>
                                updateActiveCharacter((c) => ({
                                  ...c,
                                  relationships: c.relationships.map((r) =>
                                    r.id === rel.id ? { ...r, targetName: e.target.value } : r
                                  ),
                                }))
                              }
                              placeholder="Target Character Name"
                              className="rounded-xl h-9 text-xs"
                            />

                            <div className="flex gap-2">
                              <Input
                                value={rel.relationType}
                                onChange={(e) =>
                                  updateActiveCharacter((c) => ({
                                    ...c,
                                    relationships: c.relationships.map((r) =>
                                      r.id === rel.id ? { ...r, relationType: e.target.value } : r
                                    ),
                                  }))
                                }
                                placeholder="Relationship (e.g. Childhood Rival)"
                                className="rounded-xl h-9 text-xs flex-1"
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() =>
                                  updateActiveCharacter((c) => ({
                                    ...c,
                                    relationships: c.relationships.filter((r) => r.id !== rel.id),
                                  }))
                                }
                                className="h-9 w-9 rounded-xl text-destructive shrink-0"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                          <Input
                            value={rel.description}
                            onChange={(e) =>
                              updateActiveCharacter((c) => ({
                                ...c,
                                relationships: c.relationships.map((r) =>
                                  r.id === rel.id ? { ...r, description: e.target.value } : r
                                ),
                              }))
                            }
                            placeholder="Short description of their bond or tension..."
                            className="rounded-xl h-9 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {/* 4. Main Roles */}
                <Card className="rounded-3xl border border-border/70 bg-card shadow-sm">
                  <CardHeader className="pb-3 border-b border-border/50 bg-muted/20">
                    <CardTitle className="font-headline text-lg">Main Roles</CardTitle>
                    <CardDescription className="text-xs">
                      Assign one or multiple role tags (e.g. Main Lead + Love Interest) and keep private role notes.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap gap-2">
                      {allAvailableRoles.map((role) => {
                        const selected = activeChar.roles.includes(role);
                        return (
                          <button
                            key={role}
                            type="button"
                            onClick={() => toggleRole(role)}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all',
                              selected
                                ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                                : 'border-border/70 bg-muted/30 text-foreground hover:bg-muted/60'
                            )}
                          >
                            {selected && <Check className="h-3 w-3" />}
                            <span>{role}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex gap-2 max-w-sm">
                      <Input
                        value={customRoleInput}
                        onChange={(e) => setCustomRoleInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addCustomRole();
                          }
                        }}
                        placeholder="Add custom role tag..."
                        className="rounded-xl h-9 text-xs"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={addCustomRole}
                        className="h-9 rounded-xl text-xs font-bold"
                      >
                        Add Role
                      </Button>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">
                        Author Role Notes (Private — never shown on Reader Character Profile)
                      </Label>
                      <Textarea
                        value={activeChar.roleNotes}
                        onChange={(e) =>
                          updateActiveCharacter((c) => ({ ...c, roleNotes: e.target.value }))
                        }
                        placeholder="Arc milestones, subplot purpose, twist timing for this character's role..."
                        className="min-h-[85px] rounded-2xl"
                      />
                    </div>
                  </CardContent>
                </Card>

                {/* 5. Reader Visibility Controls */}
                <Card className="rounded-3xl border border-border/70 bg-card shadow-sm">
                  <CardHeader className="pb-3 border-b border-border/50 bg-muted/20">
                    <CardTitle className="font-headline text-lg flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-primary" />
                      Reader Profile Visibility Controls
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Choose exactly which fields appear to readers on the Character Profiles page.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-5 sm:p-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {VISIBILITY_CONTROLS.map((ctrl) => {
                        const checked =
                          activeChar.visibleFields?.[ctrl.key] ?? DEFAULT_VISIBLE_FIELDS[ctrl.key];
                        return (
                          <div
                            key={ctrl.key}
                            className="flex items-center justify-between gap-3 rounded-2xl border border-border/60 bg-muted/20 px-4 py-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-foreground">{ctrl.label}</p>
                              <p className="text-[11px] text-muted-foreground">{ctrl.hint}</p>
                            </div>
                            <Switch
                              checked={checked}
                              onCheckedChange={(val) =>
                                updateActiveCharacter((c) => ({
                                  ...c,
                                  visibleFields: {
                                    ...DEFAULT_VISIBLE_FIELDS,
                                    ...(c.visibleFields || {}),
                                    [ctrl.key]: val,
                                  },
                                }))
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
