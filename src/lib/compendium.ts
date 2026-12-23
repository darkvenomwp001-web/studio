import type {
  CharacterVisibleFieldKey,
  CompendiumCharacter,
  CompendiumNote,
  CompendiumNoteFolder,
  StoryCompendiumData,
  StoryStructureData,
  StructureConnection,
  StructureGroup,
  StructureNode,
  StructurePhotoNoteCard,
} from '@/types';

export const COMPENDIUM_ROLE_PRESETS = [
  'Main Lead',
  'Second Lead',
  'Love Interest',
  'Antagonist',
  'Supporting',
  'Mentor',
  'Anti-Hero',
  'Comic Relief',
  'Deuteragonist',
  'Cameo',
];

export const RELATIONSHIP_TYPE_PRESETS = [
  { id: 'lovers', label: 'Lovers / Romance', color: '#ec4899' },
  { id: 'family', label: 'Family / Bloodline', color: '#f59e0b' },
  { id: 'rivals', label: 'Rivals / Enemies', color: '#ef4444' },
  { id: 'allies', label: 'Allies / Best Friends', color: '#10b981' },
  { id: 'mentor', label: 'Mentor & Protégé', color: '#8b5cf6' },
  { id: 'secret', label: 'Secret Connection', color: '#6366f1' },
  { id: 'neutral', label: 'Acquaintance', color: '#64748b' },
];

export const STRUCTURE_GROUP_COLORS = [
  '#8b5cf6',
  '#ec4899',
  '#f59e0b',
  '#10b981',
  '#3b82f6',
  '#ef4444',
  '#14b8a6',
];

export const DEFAULT_VISIBLE_FIELDS: Record<CharacterVisibleFieldKey, boolean> = {
  aliases: true,
  basicStats: true,
  role: true,
  bio: true,
  personality: true,
  likesDislikes: true,
  relationships: true,
  trivia: true,
  quotes: true,
  customFields: true,
};

export function createCompendiumId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

export function createDefaultNoteFolders(): CompendiumNoteFolder[] {
  const now = new Date().toISOString();
  return [
    { id: 'folder_general', name: 'General Story Ideas', isSystem: true, order: 0, createdAt: now },
    { id: 'folder_characters', name: 'Character Development', isSystem: true, order: 1, createdAt: now },
    { id: 'folder_romance', name: 'Romance Scenes', isSystem: true, order: 2, createdAt: now },
    { id: 'folder_plot', name: 'Plot Twists and Ideas', isSystem: true, order: 3, createdAt: now },
    { id: 'folder_archive', name: 'Deleted / Archived Notes', isSystem: true, isArchive: true, order: 99, createdAt: now },
  ];
}

export function createEmptyCharacter(order = 0): CompendiumCharacter {
  const now = new Date().toISOString();
  return {
    id: createCompendiumId('char'),
    name: '',
    aliases: '',
    portraitUrl: '',
    age: '',
    gender: '',
    height: '',
    weight: '',
    birthday: '',
    occupation: '',
    status: 'Alive',
    customFields: [],
    shortBio: '',
    personality: '',
    background: '',
    quotes: '',
    trivia: '',
    likes: '',
    dislikes: '',
    fearsWeaknesses: '',
    signatureHabits: '',
    roles: ['Main Lead'],
    roleNotes: '',
    relationships: [],
    isPublishedToReaders: true,
    visibleFields: { ...DEFAULT_VISIBLE_FIELDS },
    order,
    createdAt: now,
    updatedAt: now,
  };
}

export function createEmptyNote(folderId = 'folder_general', order = 0, title = 'Untitled Note', contentHtml = '<p></p>'): CompendiumNote {
  const now = new Date().toISOString();
  return {
    id: createCompendiumId('note'),
    folderId: folderId === 'folder_archive' ? 'folder_general' : folderId,
    title,
    contentHtml,
    pinned: false,
    isArchived: false,
    order,
    createdAt: now,
    updatedAt: now,
  };
}

export function createEmptyStructureNode(
  partial: Partial<StructureNode> & { x?: number; y?: number } = {}
): StructureNode {
  return {
    id: createCompendiumId('node'),
    characterId: partial.characterId,
    name: partial.name || 'New Character',
    subtitle: partial.subtitle || '',
    roleBadge: partial.roleBadge || '',
    portraitUrl: partial.portraitUrl || '',
    x: typeof partial.x === 'number' ? partial.x : 180,
    y: typeof partial.y === 'number' ? partial.y : 140,
    groupId: partial.groupId,
    notes: partial.notes || '',
    images: Array.isArray(partial.images) ? partial.images : [],
    color: partial.color || '#8b5cf6',
  };
}

export function createEmptyStructureGroup(name: string, order = 0, isFamilyTree = false): StructureGroup {
  return {
    id: createCompendiumId('grp'),
    name,
    description: '',
    color: STRUCTURE_GROUP_COLORS[order % STRUCTURE_GROUP_COLORS.length],
    isCollapsed: false,
    isFamilyTree,
    order,
  };
}

export function createEmptyConnection(
  sourceNodeId: string,
  targetNodeId: string,
  type = 'lovers'
): StructureConnection {
  const preset = RELATIONSHIP_TYPE_PRESETS.find((r) => r.id === type) || RELATIONSHIP_TYPE_PRESETS[0];
  return {
    id: createCompendiumId('conn'),
    sourceNodeId,
    targetNodeId,
    type: preset.id,
    customLabel: preset.label,
    description: '',
    color: preset.color,
    lineStyle: preset.id === 'secret' ? 'dashed' : 'solid',
  };
}

export function createEmptyPhotoNoteCard(
  partial: Partial<StructurePhotoNoteCard> = {}
): StructurePhotoNoteCard {
  return {
    id: createCompendiumId('pcard'),
    targetNodeId: partial.targetNodeId,
    title: partial.title || 'Visual Note',
    imageUrl: partial.imageUrl || '',
    note: partial.note || '',
    x: typeof partial.x === 'number' ? partial.x : 220,
    y: typeof partial.y === 'number' ? partial.y : 220,
    createdAt: new Date().toISOString(),
  };
}

function escapeHtmlParagraphs(raw: string): string {
  const escaped = raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return escaped
    .split(/\n{2,}/)
    .map((block) => `<p>${block.replace(/\n/g, '<br />')}</p>`)
    .join('') || '<p></p>';
}

export function normalizeStoryCompendium(
  raw?: Partial<StoryCompendiumData> | null,
  legacyNotesText?: string
): StoryCompendiumData {
  const defaultFolders = createDefaultNoteFolders();
  const existingFolders = Array.isArray(raw?.folders) && raw.folders.length > 0 ? raw.folders : [];

  const folderMap = new Map<string, CompendiumNoteFolder>();
  defaultFolders.forEach((f) => folderMap.set(f.id, f));
  existingFolders.forEach((f) => {
    if (f && f.id) {
      folderMap.set(f.id, {
        ...f,
        order: typeof f.order === 'number' ? f.order : 10,
      });
    }
  });

  const folders = Array.from(folderMap.values()).sort((a, b) => a.order - b.order);

  const characters: CompendiumCharacter[] = Array.isArray(raw?.characters)
    ? raw.characters.map((ch, idx) => ({
        ...createEmptyCharacter(idx),
        ...ch,
        customFields: Array.isArray(ch.customFields) ? ch.customFields : [],
        roles: Array.isArray(ch.roles) ? ch.roles : [],
        relationships: Array.isArray(ch.relationships) ? ch.relationships : [],
        visibleFields: { ...DEFAULT_VISIBLE_FIELDS, ...(ch.visibleFields || {}) },
        isPublishedToReaders: ch.isPublishedToReaders !== false,
        order: typeof ch.order === 'number' ? ch.order : idx,
      }))
    : [];

  let notes: CompendiumNote[] = Array.isArray(raw?.notes)
    ? raw.notes.map((n, idx) => ({
        ...createEmptyNote(n.folderId || 'folder_general', idx),
        ...n,
        order: typeof n.order === 'number' ? n.order : idx,
      }))
    : [];

  let legacyNotesImported = Boolean(raw?.legacyNotesImported);
  if (!legacyNotesImported && legacyNotesText && legacyNotesText.trim().length > 0) {
    const alreadyImported = notes.some((n) => n.id === 'note_legacy_import');
    if (!alreadyImported) {
      notes = [
        {
          id: 'note_legacy_import',
          folderId: 'folder_general',
          title: 'Imported Story Notes',
          contentHtml: escapeHtmlParagraphs(legacyNotesText.trim()),
          pinned: false,
          isArchived: false,
          order: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        ...notes,
      ];
    }
    legacyNotesImported = true;
  }

  const rawStructure = (raw?.structure || {}) as Partial<StoryStructureData>;
  const structure: StoryStructureData = {
    nodes: Array.isArray(rawStructure.nodes)
      ? rawStructure.nodes.map((node) => ({
          ...createEmptyStructureNode(),
          ...node,
          images: Array.isArray(node.images) ? node.images : [],
        }))
      : [],
    connections: Array.isArray(rawStructure.connections) ? rawStructure.connections : [],
    groups: Array.isArray(rawStructure.groups) ? rawStructure.groups : [],
    photoNotes: Array.isArray(rawStructure.photoNotes) ? rawStructure.photoNotes : [],
    zoom: typeof rawStructure.zoom === 'number' ? rawStructure.zoom : 1,
    panX: typeof rawStructure.panX === 'number' ? rawStructure.panX : 0,
    panY: typeof rawStructure.panY === 'number' ? rawStructure.panY : 0,
  };

  return {
    characters,
    folders,
    notes,
    structure,
    legacyNotesImported,
    updatedAt: raw?.updatedAt || new Date().toISOString(),
  };
}

/**
 * Strips `undefined` recursively so Firestore updateDoc never rejects optional fields.
 */
export function sanitizeForFirestore<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = sanitizeForFirestore(v);
      }
    }
    return out as T;
  }
  return value;
}
