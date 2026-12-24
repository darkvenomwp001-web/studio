'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  EditorContent,
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
} from '@tiptap/react';
import { Extension, Mark, Node as TiptapNode, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import TiptapUnderline from '@tiptap/extension-underline';
import TiptapHighlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import TextStyle from '@tiptap/extension-text-style';
import CharacterCount from '@tiptap/extension-character-count';
import {
  Folder,
  FolderPlus,
  Archive,
  Plus,
  Search,
  Pin,
  PinOff,
  Trash2,
  RotateCcw,
  MoreHorizontal,
  Copy,
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  List,
  ListOrdered,
  CheckSquare,
  Highlighter,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Quote,
  Table as TableIcon,
  Link2,
  ImagePlus,
  Undo2,
  Redo2,
  Type,
  Palette,
  Loader2,
  FolderInput,
  GripVertical,
  FileText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from '@/components/ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { useToast } from '@/hooks/use-toast';
import { createCompendiumId, createEmptyNote } from '@/lib/compendium';
import type { CompendiumNote, CompendiumNoteFolder } from '@/types';

const FontSizeExtension = Extension.create({
  name: 'fontSize',
  addOptions() {
    return { types: ['textStyle'] };
  },
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => element.style.fontSize || null,
            renderHTML: (attributes) => {
              if (!attributes.fontSize) return {};
              return { style: `font-size: ${attributes.fontSize}` };
            },
          },
        },
      },
    ];
  },
});

const TextColorExtension = Extension.create({
  name: 'textColor',
  addOptions() {
    return { types: ['textStyle'] };
  },
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          color: {
            default: null,
            parseHTML: (element) => element.style.color || null,
            renderHTML: (attributes) => {
              if (!attributes.color) return {};
              return { style: `color: ${attributes.color}` };
            },
          },
        },
      },
    ];
  },
});

const CustomLinkMark = Mark.create({
  name: 'link',
  priority: 1000,
  inclusive: false,
  addAttributes() {
    return {
      href: { default: null },
      target: { default: '_blank' },
      rel: { default: 'noopener noreferrer nofollow' },
    };
  },
  parseHTML() {
    return [{ tag: 'a[href]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['a', mergeAttributes(HTMLAttributes), 0];
  },
});

const CustomImageNode = TiptapNode.create({
  name: 'image',
  group: 'block',
  draggable: true,
  atom: true,
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: '' },
    };
  },
  parseHTML() {
    return [{ tag: 'img[src]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['img', mergeAttributes(HTMLAttributes)];
  },
});

function TaskItemNodeView({ node, updateAttributes }: any) {
  return (
    <NodeViewWrapper
      as="li"
      data-type="taskItem"
      data-checked={node.attrs.checked ? 'true' : 'false'}
      className="flex items-start gap-2.5 my-1"
    >
      <input
        type="checkbox"
        checked={Boolean(node.attrs.checked)}
        onChange={(e) => updateAttributes({ checked: e.target.checked })}
        contentEditable={false}
        className="mt-1.5 h-4 w-4 shrink-0 cursor-pointer accent-primary rounded"
      />
      <NodeViewContent className="flex-1 min-w-0" />
    </NodeViewWrapper>
  );
}

const CustomTaskList = TiptapNode.create({
  name: 'taskList',
  group: 'block list',
  content: 'taskItem+',
  parseHTML() {
    return [{ tag: 'ul[data-type="taskList"]', priority: 51 }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['ul', mergeAttributes(HTMLAttributes, { 'data-type': 'taskList' }), 0];
  },
});

const CustomTaskItem = TiptapNode.create({
  name: 'taskItem',
  content: 'paragraph block*',
  defining: true,
  addAttributes() {
    return {
      checked: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-checked') === 'true',
        renderHTML: (attrs) => ({ 'data-checked': attrs.checked ? 'true' : 'false' }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'li[data-type="taskItem"]', priority: 51 }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['li', mergeAttributes(HTMLAttributes, { 'data-type': 'taskItem' }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(TaskItemNodeView);
  },
});

const CustomTable = TiptapNode.create({
  name: 'table',
  group: 'block',
  content: 'tableRow+',
  isolating: true,
  parseHTML() {
    return [{ tag: 'table' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['table', mergeAttributes(HTMLAttributes), ['tbody', 0]];
  },
});

const CustomTableRow = TiptapNode.create({
  name: 'tableRow',
  content: '(tableCell | tableHeader)+',
  parseHTML() {
    return [{ tag: 'tr' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['tr', mergeAttributes(HTMLAttributes), 0];
  },
});

const CustomTableHeader = TiptapNode.create({
  name: 'tableHeader',
  content: 'block+',
  isolating: true,
  parseHTML() {
    return [{ tag: 'th' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['th', mergeAttributes(HTMLAttributes), 0];
  },
});

const CustomTableCell = TiptapNode.create({
  name: 'tableCell',
  content: 'block+',
  isolating: true,
  parseHTML() {
    return [{ tag: 'td' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['td', mergeAttributes(HTMLAttributes), 0];
  },
});

const TEXT_COLORS = [
  { label: 'Default', value: '' },
  { label: 'Slate', value: '#64748b' },
  { label: 'Crimson', value: '#ef4444' },
  { label: 'Amber', value: '#d97706' },
  { label: 'Emerald', value: '#10b981' },
  { label: 'Blue', value: '#3b82f6' },
  { label: 'Violet', value: '#8b5cf6' },
  { label: 'Rose', value: '#ec4899' },
];

const HIGHLIGHT_SWATCHES = [
  { label: 'Yellow', value: '#fde047' },
  { label: 'Mint', value: '#6ee7b7' },
  { label: 'Pink', value: '#f9a8d4' },
  { label: 'Sky', value: '#93c5fd' },
  { label: 'Lavender', value: '#d8b4fe' },
];

const FONT_SIZES = [
  { label: 'Small', value: '13px' },
  { label: 'Normal', value: '15px' },
  { label: 'Large', value: '18px' },
  { label: 'XL', value: '22px' },
];

interface NotesWorkspaceProps {
  folders: CompendiumNoteFolder[];
  notes: CompendiumNote[];
  selectedFolderId: string;
  selectedNoteId: string | null;
  onSelectFolder: (folderId: string) => void;
  onSelectNote: (noteId: string | null) => void;
  onChangeFoldersAndNotes: (folders: CompendiumNoteFolder[], notes: CompendiumNote[]) => void;
  isSidebarOpen: boolean;
}

export default function NotesWorkspace({
  folders,
  notes,
  selectedFolderId,
  selectedNoteId,
  onSelectFolder,
  onSelectNote,
  onChangeFoldersAndNotes,
  isSidebarOpen,
}: NotesWorkspaceProps) {
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [isAddingFolder, setIsAddingFolder] = useState(false);
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isLinkDialogOpen, setIsLinkDialogOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [isImageUrlDialogOpen, setIsImageUrlDialogOpen] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const isArchiveView = selectedFolderId === 'folder_archive';

  const visibleNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes
      .filter((n) => {
        if (isArchiveView) {
          if (!n.isArchived && n.folderId !== 'folder_archive') return false;
        } else {
          if (n.isArchived || n.folderId === 'folder_archive') return false;
          if (n.folderId !== selectedFolderId) return false;
        }
        if (!q) return true;
        const plain = n.contentHtml.replace(/<[^>]+>/g, ' ').toLowerCase();
        return n.title.toLowerCase().includes(q) || plain.includes(q);
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return a.order - b.order;
      });
  }, [notes, selectedFolderId, isArchiveView, searchQuery]);

  const activeNote =
    notes.find((n) => n.id === selectedNoteId) || visibleNotes[0] || null;

  const activeNoteRef = useRef<CompendiumNote | null>(activeNote);
  const notesRef = useRef<CompendiumNote[]>(notes);
  const foldersRef = useRef<CompendiumNoteFolder[]>(folders);
  const onChangeRef = useRef(onChangeFoldersAndNotes);
  const isSyncingEditorRef = useRef(false);

  activeNoteRef.current = activeNote;
  notesRef.current = notes;
  foldersRef.current = folders;
  onChangeRef.current = onChangeFoldersAndNotes;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
      }),
      TiptapUnderline,
      TiptapHighlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      TextStyle,
      FontSizeExtension,
      TextColorExtension,
      CustomLinkMark,
      CustomImageNode,
      CustomTaskList,
      CustomTaskItem,
      CustomTable,
      CustomTableRow,
      CustomTableHeader,
      CustomTableCell,
      CharacterCount,
    ],
    content: activeNote?.contentHtml || '<p></p>',
    immediatelyRender: false,
    onUpdate: ({ editor: instance }) => {
      if (isSyncingEditorRef.current) return;
      const current = activeNoteRef.current;
      if (!current) return;
      const html = instance.getHTML();
      if (html === current.contentHtml) return;
      const now = new Date().toISOString();
      const updatedNotes = notesRef.current.map((n) =>
        n.id === current.id ? { ...n, contentHtml: html, updatedAt: now } : n
      );
      onChangeRef.current(foldersRef.current, updatedNotes);
    },
  });

  useEffect(() => {
    if (!editor) return;
    const targetHtml = activeNote?.contentHtml || '<p></p>';
    if (editor.getHTML() !== targetHtml) {
      isSyncingEditorRef.current = true;
      editor.commands.setContent(targetHtml, false);
      isSyncingEditorRef.current = false;
    }
  }, [editor, activeNote?.id, activeNote?.contentHtml]);

  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    folders.forEach((f) => {
      counts[f.id] = 0;
    });
    notes.forEach((n) => {
      if (n.isArchived || n.folderId === 'folder_archive') {
        counts['folder_archive'] = (counts['folder_archive'] || 0) + 1;
      } else {
        counts[n.folderId] = (counts[n.folderId] || 0) + 1;
      }
    });
    return counts;
  }, [folders, notes]);

  const handleCreateNote = (targetFolderId = selectedFolderId) => {
    const destFolder = targetFolderId === 'folder_archive' ? 'folder_general' : targetFolderId;
    const newNote = createEmptyNote(destFolder, notes.length, 'Untitled Note', '<p></p>');
    onChangeFoldersAndNotes(folders, [newNote, ...notes]);
    onSelectFolder(destFolder);
    onSelectNote(newNote.id);
  };

  const handleCreateFolder = () => {
    const clean = newFolderName.trim();
    if (!clean) return;
    const newFolder: CompendiumNoteFolder = {
      id: createCompendiumId('folder'),
      name: clean,
      isSystem: false,
      order: folders.filter((f) => !f.isArchive).length,
      createdAt: new Date().toISOString(),
    };
    const nextFolders = [...folders, newFolder].sort((a, b) => a.order - b.order);
    onChangeFoldersAndNotes(nextFolders, notes);
    onSelectFolder(newFolder.id);
    setNewFolderName('');
    setIsAddingFolder(false);
  };

  const handleDeleteCustomFolder = (folderId: string) => {
    const target = folders.find((f) => f.id === folderId);
    if (!target || target.isSystem || target.isArchive) return;
    const nextFolders = folders.filter((f) => f.id !== folderId);
    const nextNotes = notes.map((n) =>
      n.folderId === folderId ? { ...n, folderId: 'folder_general', updatedAt: new Date().toISOString() } : n
    );
    onChangeFoldersAndNotes(nextFolders, nextNotes);
    if (selectedFolderId === folderId) {
      onSelectFolder('folder_general');
    }
    toast({ title: 'Folder removed', description: 'Notes inside were safely moved to General Story Ideas.' });
  };

  const handleArchiveNote = (noteId: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    const next = notes.map((n) =>
      n.id === noteId
        ? {
            ...n,
            isArchived: true,
            previousFolderId: n.folderId !== 'folder_archive' ? n.folderId : 'folder_general',
            folderId: 'folder_archive',
            archivedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }
        : n
    );
    onChangeFoldersAndNotes(folders, next);
    if (activeNote?.id === noteId) {
      onSelectNote(null);
    }
    toast({ title: 'Moved to Archive' });
  };

  const handleRestoreNote = (noteId: string) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    const restoreFolder =
      target.previousFolderId && folders.some((f) => f.id === target.previousFolderId)
        ? target.previousFolderId
        : 'folder_general';
    const next = notes.map((n) =>
      n.id === noteId
        ? {
            ...n,
            isArchived: false,
            folderId: restoreFolder,
            archivedAt: undefined,
            updatedAt: new Date().toISOString(),
          }
        : n
    );
    onChangeFoldersAndNotes(folders, next);
    onSelectFolder(restoreFolder);
    onSelectNote(noteId);
    toast({ title: 'Note restored' });
  };

  const handlePermanentDelete = (noteId: string) => {
    const next = notes.filter((n) => n.id !== noteId);
    onChangeFoldersAndNotes(folders, next);
    if (activeNote?.id === noteId) onSelectNote(null);
    toast({ title: 'Note permanently deleted' });
  };

  const handleMoveNoteToFolder = (noteId: string, folderId: string) => {
    if (folderId === 'folder_archive') {
      handleArchiveNote(noteId);
      return;
    }
    const next = notes.map((n) =>
      n.id === noteId
        ? { ...n, folderId, isArchived: false, updatedAt: new Date().toISOString() }
        : n
    );
    onChangeFoldersAndNotes(folders, next);
    toast({ title: 'Note moved' });
  };

  const handleDuplicateNote = (note: CompendiumNote) => {
    const dup: CompendiumNote = {
      ...note,
      id: createCompendiumId('note'),
      title: `${note.title || 'Untitled Note'} (Copy)`,
      pinned: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    onChangeFoldersAndNotes(folders, [dup, ...notes]);
    onSelectNote(dup.id);
    toast({ title: 'Note duplicated' });
  };

  const handleDropReorder = (targetNoteId: string) => {
    if (!draggedNoteId || draggedNoteId === targetNoteId) return;
    const fromIdx = notes.findIndex((n) => n.id === draggedNoteId);
    const toIdx = notes.findIndex((n) => n.id === targetNoteId);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...notes];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onChangeFoldersAndNotes(folders, next.map((n, i) => ({ ...n, order: i })));
    setDraggedNoteId(null);
  };

  const handleInsertTaskList = () => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .insertContent('<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>To-do item</p></li></ul>')
      .run();
  };

  const handleInsertTable = () => {
    if (!editor) return;
    editor
      .chain()
      .focus()
      .insertContent(
        '<table><tbody><tr><th>Header 1</th><th>Header 2</th><th>Header 3</th></tr><tr><td><p></p></td><td><p></p></td><td><p></p></td></tr><tr><td><p></p></td><td><p></p></td><td><p></p></td></tr></tbody></table><p></p>'
      )
      .run();
  };

  const handleApplyLink = () => {
    if (!editor) return;
    const clean = linkUrlInput.trim();
    if (!clean) {
      editor.chain().focus().unsetMark('link').run();
      setIsLinkDialogOpen(false);
      return;
    }
    const href = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
    editor.chain().focus().setMark('link', { href, target: '_blank' }).run();
    setLinkUrlInput('');
    setIsLinkDialogOpen(false);
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editor) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Please select an image file', variant: 'destructive' });
      return;
    }
    setIsUploadingImage(true);
    try {
      const url = await uploadToCloudinary(file, 'image');
      editor.chain().focus().insertContent({ type: 'image', attrs: { src: url, alt: file.name } }).run();
      toast({ title: 'Image inserted into note' });
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err?.message, variant: 'destructive' });
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleInsertImageUrl = () => {
    const clean = imageUrlInput.trim();
    if (!clean || !editor) return;
    editor.chain().focus().insertContent({ type: 'image', attrs: { src: clean, alt: 'Note attachment' } }).run();
    setImageUrlInput('');
    setIsImageUrlDialogOpen(false);
  };

  const activeFolderObj = folders.find((f) => f.id === selectedFolderId);

  return (
    <div className="flex flex-col lg:flex-row gap-5 min-h-[calc(100vh-11rem)]">
      {isSidebarOpen && (
        <aside className="w-full lg:w-80 shrink-0 space-y-4">
          <Card className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
            <div className="p-4 border-b border-border/50 bg-muted/20 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-headline font-bold">My Story Notes</h3>
                <p className="text-[11px] text-muted-foreground">Notebooks &amp; Folders</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsAddingFolder(!isAddingFolder)}
                className="h-8 rounded-xl px-2.5 text-xs font-bold gap-1"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                Folder
              </Button>
            </div>
            <CardContent className="p-2.5 space-y-1">
              {isAddingFolder && (
                <div className="flex gap-1.5 p-1.5 mb-2 rounded-2xl bg-muted/40 border border-border/60">
                  <Input
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleCreateFolder();
                      }
                    }}
                    placeholder="Folder name..."
                    className="h-8 text-xs rounded-xl"
                  />
                  <Button size="sm" onClick={handleCreateFolder} className="h-8 rounded-xl text-xs font-bold">
                    Add
                  </Button>
                </div>
              )}

              {folders.map((folder) => {
                const isSelected = selectedFolderId === folder.id;
                const count = folderCounts[folder.id] || 0;
                return (
                  <div
                    key={folder.id}
                    onClick={() => {
                      onSelectFolder(folder.id);
                      onSelectNote(null);
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (draggedNoteId) {
                        handleMoveNoteToFolder(draggedNoteId, folder.id);
                        setDraggedNoteId(null);
                      }
                    }}
                    className={cn(
                      'group flex items-center justify-between gap-2 rounded-2xl px-3 py-2.5 cursor-pointer transition-all',
                      isSelected
                        ? 'bg-primary/10 text-primary font-bold'
                        : 'hover:bg-muted/50 text-foreground'
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {folder.isArchive ? (
                        <Archive className="h-4 w-4 shrink-0 opacity-80" />
                      ) : (
                        <Folder className="h-4 w-4 shrink-0 opacity-80" />
                      )}
                      <span className="text-xs truncate">{folder.name}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[11px] font-bold tabular-nums text-muted-foreground">
                        {count}
                      </span>
                      {!folder.isSystem && !folder.isArchive && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteCustomFolder(folder.id);
                          }}
                          className="h-6 w-6 rounded-lg opacity-0 group-hover:opacity-100 text-destructive"
                          title="Delete folder"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
            <div className="p-3.5 border-b border-border/50 bg-muted/20 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold truncate">
                  {activeFolderObj?.name || 'Notes'}
                </span>
                {!isArchiveView && (
                  <Button
                    size="sm"
                    onClick={() => handleCreateNote(selectedFolderId)}
                    className="h-8 rounded-xl px-3 text-xs font-bold gap-1"
                  >
                    <Plus className="h-3.5 w-3.5" /> New Note
                  </Button>
                )}
              </div>
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search notes..."
                  className="h-8 pl-8 rounded-xl text-xs bg-background"
                />
              </div>
            </div>

            <CardContent className="p-2 space-y-1.5 max-h-[45vh] overflow-y-auto">
              {visibleNotes.length === 0 ? (
                <div className="py-6 px-3 text-center space-y-2">
                  <FileText className="h-7 w-7 mx-auto text-muted-foreground/40" />
                  <p className="text-xs text-muted-foreground">
                    {isArchiveView ? 'Archive is empty.' : 'No notes in this notebook yet.'}
                  </p>
                </div>
              ) : (
                visibleNotes.map((note) => {
                  const isActive = activeNote?.id === note.id;
                  const snippet = note.contentHtml.replace(/<[^>]+>/g, ' ').trim();
                  return (
                    <div
                      key={note.id}
                      draggable
                      onDragStart={() => setDraggedNoteId(note.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => handleDropReorder(note.id)}
                      onClick={() => onSelectNote(note.id)}
                      className={cn(
                        'group flex items-start gap-2 rounded-2xl p-2.5 cursor-pointer border transition-all',
                        isActive
                          ? 'border-primary/40 bg-primary/10 shadow-sm'
                          : 'border-transparent hover:bg-muted/50'
                      )}
                    >
                      <GripVertical className="h-3.5 w-3.5 mt-0.5 text-muted-foreground/40 shrink-0 hidden sm:block" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          {note.pinned && <Pin className="h-3 w-3 text-primary shrink-0" />}
                          <p className={cn('text-xs font-bold truncate', isActive ? 'text-primary' : 'text-foreground')}>
                            {note.title?.trim() || 'Untitled Note'}
                          </p>
                        </div>
                        <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                          {snippet || 'Empty note...'}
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
                        <DropdownMenuContent align="end" className="w-48 rounded-xl">
                          {isArchiveView ? (
                            <>
                              <DropdownMenuItem onClick={() => handleRestoreNote(note.id)}>
                                <RotateCcw className="h-3.5 w-3.5 mr-2" /> Restore Note
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => handlePermanentDelete(note.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5 mr-2" /> Delete Permanently
                              </DropdownMenuItem>
                            </>
                          ) : (
                            <>
                              <DropdownMenuItem
                                onClick={() => {
                                  const next = notes.map((n) =>
                                    n.id === note.id ? { ...n, pinned: !n.pinned } : n
                                  );
                                  onChangeFoldersAndNotes(folders, next);
                                }}
                              >
                                {note.pinned ? (
                                  <>
                                    <PinOff className="h-3.5 w-3.5 mr-2" /> Unpin
                                  </>
                                ) : (
                                  <>
                                    <Pin className="h-3.5 w-3.5 mr-2" /> Pin to Top
                                  </>
                                )}
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleDuplicateNote(note)}>
                                <Copy className="h-3.5 w-3.5 mr-2" /> Duplicate
                              </DropdownMenuItem>
                              <DropdownMenuSub>
                                <DropdownMenuSubTrigger>
                                  <FolderInput className="h-3.5 w-3.5 mr-2" /> Move to Folder
                                </DropdownMenuSubTrigger>
                                <DropdownMenuSubContent className="rounded-xl">
                                  {folders
                                    .filter((f) => !f.isArchive && f.id !== note.folderId)
                                    .map((f) => (
                                      <DropdownMenuItem
                                        key={f.id}
                                        onClick={() => handleMoveNoteToFolder(note.id, f.id)}
                                      >
                                        {f.name}
                                      </DropdownMenuItem>
                                    ))}
                                </DropdownMenuSubContent>
                              </DropdownMenuSub>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => handleArchiveNote(note.id)}
                              >
                                <Archive className="h-3.5 w-3.5 mr-2" /> Move to Archive
                              </DropdownMenuItem>
                            </>
                          )}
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

      <div className="flex-1 min-w-0 pb-28">
        {!activeNote ? (
          <Card className="rounded-3xl border border-dashed border-border p-12 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <FileText className="h-7 w-7" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="font-headline text-xl font-bold">
                {isArchiveView ? 'Archived Notes' : 'Start Writing Story Notes'}
              </h3>
              <p className="text-sm text-muted-foreground">
                Organize outlines, scene beats, worldbuilding research, checklists, and reference photos across dedicated notebooks.
              </p>
            </div>
            {!isArchiveView && (
              <Button onClick={() => handleCreateNote(selectedFolderId)} className="rounded-2xl font-bold gap-2">
                <Plus className="h-4 w-4" /> New Note in {activeFolderObj?.name || 'Notebook'}
              </Button>
            )}
          </Card>
        ) : (
          <Card className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
            <div className="p-4 sm:p-6 border-b border-border/50 bg-muted/15 flex flex-wrap items-center justify-between gap-3">
              <Input
                value={activeNote.title}
                onChange={(e) => {
                  const val = e.target.value;
                  const now = new Date().toISOString();
                  onChangeFoldersAndNotes(
                    folders,
                    notes.map((n) => (n.id === activeNote.id ? { ...n, title: val, updatedAt: now } : n))
                  );
                }}
                disabled={isArchiveView}
                placeholder="Note title..."
                className="rounded-none text-lg sm:text-2xl font-headline font-bold border-0 border-transparent bg-transparent px-0 shadow-none focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 flex-1 min-w-[200px]"
              />
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="font-semibold tabular-nums">
                  {editor?.storage.characterCount?.words() ?? 0} words
                </span>
                {isArchiveView && (
                  <Button size="sm" onClick={() => handleRestoreNote(activeNote.id)} className="h-8 rounded-xl gap-1.5">
                    <RotateCcw className="h-3.5 w-3.5" /> Restore
                  </Button>
                )}
              </div>
            </div>

            <div className="p-5 sm:p-8 compendium-notes-editor">
              <EditorContent editor={editor} className="text-sm sm:text-base leading-relaxed" />
            </div>
          </Card>
        )}
      </div>

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleUploadImage}
      />

      {activeNote && !isArchiveView && editor && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-1.25rem)] max-w-4xl">
          <div className="rounded-2xl border border-border/80 bg-card/95 backdrop-blur-xl shadow-2xl px-2.5 py-2 flex items-center gap-1 overflow-x-auto no-scrollbar">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => editor.chain().focus().undo().run()}
              disabled={!editor.can().undo()}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Undo"
            >
              <Undo2 className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => editor.chain().focus().redo().run()}
              disabled={!editor.can().redo()}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Redo"
            >
              <Redo2 className="h-4 w-4" />
            </Button>

            <div className="h-5 w-px bg-border mx-1 shrink-0" />

            <Button
              type="button"
              variant={editor.isActive('heading', { level: 2 }) ? 'default' : 'ghost'}
              size="sm"
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              className="h-8 px-2 rounded-xl text-xs font-bold shrink-0"
              title="Heading"
            >
              H2
            </Button>
            <Button
              type="button"
              variant={editor.isActive('heading', { level: 3 }) ? 'default' : 'ghost'}
              size="sm"
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
              className="h-8 px-2 rounded-xl text-xs font-bold shrink-0"
              title="Subheading"
            >
              H3
            </Button>

            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 rounded-xl shrink-0" title="Font Size">
                  <Type className="h-4 w-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-36 p-1.5 rounded-2xl" side="top">
                {FONT_SIZES.map((sz) => (
                  <button
                    key={sz.value}
                    type="button"
                    onClick={() => editor.chain().focus().setMark('textStyle', { fontSize: sz.value }).run()}
                    className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-semibold hover:bg-muted"
                  >
                    {sz.label} ({sz.value})
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => editor.chain().focus().setMark('textStyle', { fontSize: null }).run()}
                  className="w-full text-left px-3 py-1.5 rounded-xl text-xs text-muted-foreground hover:bg-muted"
                >
                  Reset Size
                </button>
              </PopoverContent>
            </Popover>

            <div className="h-5 w-px bg-border mx-1 shrink-0" />

            <Button
              type="button"
              variant={editor.isActive('bold') ? 'default' : 'ghost'}
              size="icon"
              onClick={() => editor.chain().focus().toggleBold().run()}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Bold"
            >
              <Bold className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={editor.isActive('italic') ? 'default' : 'ghost'}
              size="icon"
              onClick={() => editor.chain().focus().toggleItalic().run()}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Italic"
            >
              <Italic className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={editor.isActive('underline') ? 'default' : 'ghost'}
              size="icon"
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Underline"
            >
              <UnderlineIcon className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={editor.isActive('strike') ? 'default' : 'ghost'}
              size="icon"
              onClick={() => editor.chain().focus().toggleStrike().run()}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Strikethrough"
            >
              <Strikethrough className="h-4 w-4" />
            </Button>

            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="ghost" size="icon" className="h-8 w-8 rounded-xl shrink-0" title="Text Color">
                  <Palette className="h-4 w-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-44 p-2 rounded-2xl" side="top">
                <p className="text-[11px] font-bold text-muted-foreground mb-2 px-1">Text Color</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {TEXT_COLORS.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      onClick={() =>
                        editor.chain().focus().setMark('textStyle', { color: c.value || null }).run()
                      }
                      className="h-7 rounded-lg border border-border flex items-center justify-center text-[10px] font-bold"
                      style={{ backgroundColor: c.value || 'transparent' }}
                      title={c.label}
                    >
                      {!c.value && 'Auto'}
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>

            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant={editor.isActive('highlight') ? 'default' : 'ghost'}
                  size="icon"
                  className="h-8 w-8 rounded-xl shrink-0"
                  title="Highlight"
                >
                  <Highlighter className="h-4 w-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-44 p-2 rounded-2xl" side="top">
                <p className="text-[11px] font-bold text-muted-foreground mb-2 px-1">Highlight</p>
                <div className="flex flex-wrap gap-1.5">
                  {HIGHLIGHT_SWATCHES.map((sw) => (
                    <button
                      key={sw.value}
                      type="button"
                      onClick={() => editor.chain().focus().toggleHighlight({ color: sw.value }).run()}
                      className="h-6 w-6 rounded-full border border-border"
                      style={{ backgroundColor: sw.value }}
                      title={sw.label}
                    />
                  ))}
                  <button
                    type="button"
                    onClick={() => editor.chain().focus().unsetHighlight().run()}
                    className="px-2 h-6 rounded-lg border border-border text-[10px] font-bold"
                  >
                    Clear
                  </button>
                </div>
              </PopoverContent>
            </Popover>

            <div className="h-5 w-px bg-border mx-1 shrink-0" />

            <Button
              type="button"
              variant={editor.isActive({ textAlign: 'left' }) ? 'default' : 'ghost'}
              size="icon"
              onClick={() => editor.chain().focus().setTextAlign('left').run()}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Align Left"
            >
              <AlignLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={editor.isActive({ textAlign: 'center' }) ? 'default' : 'ghost'}
              size="icon"
              onClick={() => editor.chain().focus().setTextAlign('center').run()}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Align Center"
            >
              <AlignCenter className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={editor.isActive({ textAlign: 'right' }) ? 'default' : 'ghost'}
              size="icon"
              onClick={() => editor.chain().focus().setTextAlign('right').run()}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Align Right"
            >
              <AlignRight className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={editor.isActive({ textAlign: 'justify' }) ? 'default' : 'ghost'}
              size="icon"
              onClick={() => editor.chain().focus().setTextAlign('justify').run()}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Justify"
            >
              <AlignJustify className="h-4 w-4" />
            </Button>

            <div className="h-5 w-px bg-border mx-1 shrink-0" />

            <Button
              type="button"
              variant={editor.isActive('bulletList') ? 'default' : 'ghost'}
              size="icon"
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Bulleted List"
            >
              <List className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={editor.isActive('orderedList') ? 'default' : 'ghost'}
              size="icon"
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Numbered List"
            >
              <ListOrdered className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={editor.isActive('taskList') ? 'default' : 'ghost'}
              size="icon"
              onClick={handleInsertTaskList}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Checklist"
            >
              <CheckSquare className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={editor.isActive('blockquote') ? 'default' : 'ghost'}
              size="icon"
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Quotation"
            >
              <Quote className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleInsertTable}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Insert Table"
            >
              <TableIcon className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={editor.isActive('link') ? 'default' : 'ghost'}
              size="icon"
              onClick={() => {
                setLinkUrlInput('');
                setIsLinkDialogOpen(true);
              }}
              className="h-8 w-8 rounded-xl shrink-0"
              title="Hyperlink"
            >
              <Link2 className="h-4 w-4" />
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={isUploadingImage}
                  className="h-8 w-8 rounded-xl shrink-0"
                  title="Insert Image"
                >
                  {isUploadingImage ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ImagePlus className="h-4 w-4" />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" className="rounded-xl">
                <DropdownMenuItem onClick={() => imageInputRef.current?.click()}>
                  Upload Image from Device
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsImageUrlDialogOpen(true)}>
                  Paste Image URL
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      )}

      <Dialog open={isLinkDialogOpen} onOpenChange={setIsLinkDialogOpen}>
        <DialogContent className="rounded-3xl max-w-sm">
          <DialogHeader>
            <DialogTitle>Insert Hyperlink</DialogTitle>
          </DialogHeader>
          <Input
            value={linkUrlInput}
            onChange={(e) => setLinkUrlInput(e.target.value)}
            placeholder="https://example.com"
            className="rounded-xl"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsLinkDialogOpen(false)} className="rounded-xl">
              Cancel
            </Button>
            <Button onClick={handleApplyLink} className="rounded-xl">
              Apply Link
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isImageUrlDialogOpen} onOpenChange={setIsImageUrlDialogOpen}>
        <DialogContent className="rounded-3xl max-w-sm">
          <DialogHeader>
            <DialogTitle>Insert Image URL</DialogTitle>
          </DialogHeader>
          <Input
            value={imageUrlInput}
            onChange={(e) => setImageUrlInput(e.target.value)}
            placeholder="https://..."
            className="rounded-xl"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsImageUrlDialogOpen(false)} className="rounded-xl">
              Cancel
            </Button>
            <Button onClick={handleInsertImageUrl} className="rounded-xl">
              Insert
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
