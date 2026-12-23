'use client';

import { useMemo, useRef, useState } from 'react';
import {
  Plus,
  User,
  Link2,
  FolderTree,
  ImagePlus,
  StickyNote,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Trash2,
  ChevronDown,
  ChevronRight,
  Users,
  UploadCloud,
  Loader2,
  MoreHorizontal,
  Copy,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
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
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { useToast } from '@/hooks/use-toast';
import {
  RELATIONSHIP_TYPE_PRESETS,
  STRUCTURE_GROUP_COLORS,
  createCompendiumId,
  createEmptyConnection,
  createEmptyPhotoNoteCard,
  createEmptyStructureGroup,
  createEmptyStructureNode,
} from '@/lib/compendium';
import type {
  CompendiumCharacter,
  StoryStructureData,
  StructureConnection,
  StructureNode,
  StructurePhotoNoteCard,
} from '@/types';

interface StoryStructureWorkspaceProps {
  structure: StoryStructureData;
  characters: CompendiumCharacter[];
  onChangeStructure: (next: StoryStructureData) => void;
  isSidebarOpen: boolean;
  onToggleSidebar: (open: boolean) => void;
}

const NODE_WIDTH = 216;
const NODE_HEIGHT = 126;
const PHOTOCARD_WIDTH = 216;

type DragTarget =
  | { kind: 'node'; id: string; startClientX: number; startClientY: number; origX: number; origY: number }
  | { kind: 'photoCard'; id: string; startClientX: number; startClientY: number; origX: number; origY: number }
  | { kind: 'pan'; startClientX: number; startClientY: number; origPanX: number; origPanY: number };

export default function StoryStructureWorkspace({
  structure,
  characters,
  onChangeStructure,
  isSidebarOpen,
  onToggleSidebar,
}: StoryStructureWorkspaceProps) {
  const { toast } = useToast();
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const nodePortraitInputRef = useRef<HTMLInputElement | null>(null);
  const nodeGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const photoCardInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    structure.nodes[0]?.id || null
  );
  const [selectedConnId, setSelectedConnId] = useState<string | null>(null);
  const [selectedPhotoCardId, setSelectedPhotoCardId] = useState<string | null>(null);
  const [connectFromNodeId, setConnectFromNodeId] = useState<string | null>(null);
  const [isConnectingMode, setIsConnectingMode] = useState(false);

  const [showGroupCreator, setShowGroupCreator] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupFamilyTree, setNewGroupFamilyTree] = useState(true);
  const [isUploadingAsset, setIsUploadingAsset] = useState(false);

  const [dragState, setDragState] = useState<DragTarget | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    nodes: Record<string, { x: number; y: number }>;
    photoCards: Record<string, { x: number; y: number }>;
    pan?: { panX: number; panY: number };
  }>({ nodes: {}, photoCards: {} });

  const zoom = structure.zoom ?? 1;
  const panX = dragPreview.pan ? dragPreview.pan.panX : structure.panX ?? 0;
  const panY = dragPreview.pan ? dragPreview.pan.panY : structure.panY ?? 0;

  const getNodeCoords = (node: StructureNode) => {
    const preview = dragPreview.nodes[node.id];
    return preview ? preview : { x: node.x, y: node.y };
  };

  const getPhotoCardCoords = (card: StructurePhotoNoteCard) => {
    const preview = dragPreview.photoCards[card.id];
    return preview ? preview : { x: card.x, y: card.y };
  };

  const collapsedGroupIds = useMemo(() => {
    return new Set(structure.groups.filter((g) => g.isCollapsed).map((g) => g.id));
  }, [structure.groups]);

  const visibleNodes = useMemo(() => {
    return structure.nodes.filter((n) => !n.groupId || !collapsedGroupIds.has(n.groupId));
  }, [structure.nodes, collapsedGroupIds]);

  const visibleNodeSet = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);

  const selectedNode = structure.nodes.find((n) => n.id === selectedNodeId) || null;
  const selectedConnection =
    structure.connections.find((c) => c.id === selectedConnId) || null;
  const selectedPhotoCard =
    structure.photoNotes.find((p) => p.id === selectedPhotoCardId) || null;

  const updateStructure = (updater: (prev: StoryStructureData) => StoryStructureData) => {
    onChangeStructure(updater(structure));
  };

  const handleAddBlankNode = () => {
    const idx = structure.nodes.length;
    const node = createEmptyStructureNode({
      name: `Character ${idx + 1}`,
      x: 100 + (idx % 4) * 240,
      y: 90 + Math.floor(idx / 4) * 180,
    });
    updateStructure((prev) => ({ ...prev, nodes: [...prev.nodes, node] }));
    setSelectedNodeId(node.id);
    setSelectedConnId(null);
    setSelectedPhotoCardId(null);
  };

  const handleImportCharacter = (char: CompendiumCharacter) => {
    const exists = structure.nodes.find((n) => n.characterId === char.id);
    if (exists) {
      setSelectedNodeId(exists.id);
      toast({ title: `${char.name || 'Character'} is already on the canvas` });
      return;
    }
    const idx = structure.nodes.length;
    const node = createEmptyStructureNode({
      characterId: char.id,
      name: char.name || 'Unnamed Character',
      subtitle: char.aliases || char.occupation || '',
      roleBadge: char.roles?.[0] || '',
      portraitUrl: char.portraitUrl || '',
      x: 100 + (idx % 4) * 240,
      y: 90 + Math.floor(idx / 4) * 180,
    });
    updateStructure((prev) => ({ ...prev, nodes: [...prev.nodes, node] }));
    setSelectedNodeId(node.id);
    setSelectedConnId(null);
    setSelectedPhotoCardId(null);
    toast({ title: `Added ${node.name} to tree` });
  };

  const handleAddPhotoNoteCard = () => {
    const idx = structure.photoNotes.length;
    const card = createEmptyPhotoNoteCard({
      targetNodeId: selectedNodeId || undefined,
      title: 'Character Visual Note',
      x: 160 + (idx % 3) * 240,
      y: 340 + Math.floor(idx / 3) * 220,
    });
    updateStructure((prev) => ({
      ...prev,
      photoNotes: [...prev.photoNotes, card],
    }));
    setSelectedPhotoCardId(card.id);
    setSelectedNodeId(null);
    setSelectedConnId(null);
  };

  const handleCreateGroup = () => {
    const clean = newGroupName.trim();
    if (!clean) return;
    const grp = createEmptyStructureGroup(clean, structure.groups.length, newGroupFamilyTree);
    updateStructure((prev) => ({ ...prev, groups: [...prev.groups, grp] }));
    setNewGroupName('');
    setShowGroupCreator(false);
    toast({ title: newGroupFamilyTree ? 'Family Tree created' : 'Group created' });
  };

  const toggleGroupCollapsed = (groupId: string) => {
    updateStructure((prev) => ({
      ...prev,
      groups: prev.groups.map((g) =>
        g.id === groupId ? { ...g, isCollapsed: !g.isCollapsed } : g
      ),
    }));
  };

  const handleNodeClickForConnect = (nodeId: string) => {
    if (!isConnectingMode) {
      setSelectedNodeId(nodeId);
      setSelectedConnId(null);
      setSelectedPhotoCardId(null);
      return;
    }

    if (!connectFromNodeId) {
      setConnectFromNodeId(nodeId);
      toast({ title: 'Source selected', description: 'Now click a second character card to connect.' });
      return;
    }

    if (connectFromNodeId === nodeId) {
      setConnectFromNodeId(null);
      return;
    }

    const newConn = createEmptyConnection(connectFromNodeId, nodeId, 'lovers');
    updateStructure((prev) => ({
      ...prev,
      connections: [...prev.connections, newConn],
    }));
    setSelectedConnId(newConn.id);
    setSelectedNodeId(null);
    setSelectedPhotoCardId(null);
    setConnectFromNodeId(null);
    setIsConnectingMode(false);
    toast({ title: 'Characters connected' });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    if (!dragState) return;
    const dx = (e.clientX - dragState.startClientX) / zoom;
    const dy = (e.clientY - dragState.startClientY) / zoom;

    if (dragState.kind === 'node') {
      setDragPreview((prev) => ({
        ...prev,
        nodes: {
          ...prev.nodes,
          [dragState.id]: {
            x: Math.round(dragState.origX + dx),
            y: Math.round(dragState.origY + dy),
          },
        },
      }));
    } else if (dragState.kind === 'photoCard') {
      setDragPreview((prev) => ({
        ...prev,
        photoCards: {
          ...prev.photoCards,
          [dragState.id]: {
            x: Math.round(dragState.origX + dx),
            y: Math.round(dragState.origY + dy),
          },
        },
      }));
    } else if (dragState.kind === 'pan') {
      setDragPreview((prev) => ({
        ...prev,
        pan: {
          panX: Math.round(dragState.origPanX + (e.clientX - dragState.startClientX)),
          panY: Math.round(dragState.origPanY + (e.clientY - dragState.startClientY)),
        },
      }));
    }
  };

  const handleCanvasPointerUp = () => {
    if (!dragState) return;

    if (dragState.kind === 'node' && dragPreview.nodes[dragState.id]) {
      const coords = dragPreview.nodes[dragState.id];
      updateStructure((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === dragState.id ? { ...n, x: coords.x, y: coords.y } : n
        ),
      }));
    } else if (dragState.kind === 'photoCard' && dragPreview.photoCards[dragState.id]) {
      const coords = dragPreview.photoCards[dragState.id];
      updateStructure((prev) => ({
        ...prev,
        photoNotes: prev.photoNotes.map((p) =>
          p.id === dragState.id ? { ...p, x: coords.x, y: coords.y } : p
        ),
      }));
    } else if (dragState.kind === 'pan' && dragPreview.pan) {
      const nextPan = dragPreview.pan;
      updateStructure((prev) => ({ ...prev, panX: nextPan.panX, panY: nextPan.panY }));
    }

    setDragState(null);
    setDragPreview({ nodes: {}, photoCards: {} });
  };

  const handleZoom = (delta: number) => {
    const nextZoom = Math.min(1.8, Math.max(0.4, Number((zoom + delta).toFixed(2))));
    updateStructure((prev) => ({ ...prev, zoom: nextZoom }));
  };

  const handleResetView = () => {
    updateStructure((prev) => ({ ...prev, zoom: 1, panX: 0, panY: 0 }));
  };

  const handleUploadForSelectedNodePortrait = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedNode) return;
    setIsUploadingAsset(true);
    try {
      const url = await uploadToCloudinary(file, 'image');
      updateStructure((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (n.id === selectedNode.id ? { ...n, portraitUrl: url } : n)),
      }));
      toast({ title: 'Node portrait updated' });
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err?.message, variant: 'destructive' });
    } finally {
      setIsUploadingAsset(false);
    }
  };

  const handleUploadForSelectedNodeGallery = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedNode) return;
    setIsUploadingAsset(true);
    try {
      const url = await uploadToCloudinary(file, 'image');
      updateStructure((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === selectedNode.id
            ? { ...n, images: [...(n.images || []), { id: createCompendiumId('img'), url }] }
            : n
        ),
      }));
      toast({ title: 'Photo added to character node' });
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err?.message, variant: 'destructive' });
    } finally {
      setIsUploadingAsset(false);
    }
  };

  const handleUploadForPhotoCard = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedPhotoCard) return;
    setIsUploadingAsset(true);
    try {
      const url = await uploadToCloudinary(file, 'image');
      updateStructure((prev) => ({
        ...prev,
        photoNotes: prev.photoNotes.map((p) =>
          p.id === selectedPhotoCard.id ? { ...p, imageUrl: url } : p
        ),
      }));
      toast({ title: 'Photo card image uploaded' });
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err?.message, variant: 'destructive' });
    } finally {
      setIsUploadingAsset(false);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row gap-4 min-h-[calc(100vh-11rem)] pb-24">
      {isSidebarOpen && (
        <aside className="w-full lg:w-80 shrink-0 space-y-4">
          <Card className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
            <CardHeader className="p-4 border-b border-border/50 bg-muted/20 flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-sm font-headline font-bold">Groups &amp; Family Trees</CardTitle>
                <CardDescription className="text-[11px]">Expand or collapse factions</CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowGroupCreator(!showGroupCreator)}
                className="h-8 rounded-xl px-2.5 text-xs font-bold gap-1"
              >
                <Plus className="h-3.5 w-3.5" /> Group
              </Button>
            </CardHeader>
            <CardContent className="p-3 space-y-2">
              {showGroupCreator && (
                <div className="rounded-2xl border border-border/70 bg-muted/30 p-3 space-y-2.5">
                  <Input
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="House / Family / Faction name..."
                    className="h-8 rounded-xl text-xs"
                  />
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-semibold">Mark as Family Tree</Label>
                    <Switch checked={newGroupFamilyTree} onCheckedChange={setNewGroupFamilyTree} />
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={handleCreateGroup} className="flex-1 h-8 rounded-xl text-xs font-bold">
                      Create Group
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setShowGroupCreator(false)} className="h-8 rounded-xl text-xs">
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {structure.groups.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-2">
                  No groups yet. Create a Family Tree or faction to organize cards.
                </p>
              ) : (
                structure.groups.map((grp) => {
                  const memberCount = structure.nodes.filter((n) => n.groupId === grp.id).length;
                  return (
                    <div
                      key={grp.id}
                      className="flex items-center justify-between gap-2 rounded-2xl border border-border/60 bg-muted/20 px-3 py-2"
                    >
                      <button
                        type="button"
                        onClick={() => toggleGroupCollapsed(grp.id)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left"
                      >
                        {grp.isCollapsed ? (
                          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                        )}
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: grp.color }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{grp.name}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {grp.isFamilyTree ? 'Family Tree' : 'Group'} · {memberCount}
                          </p>
                        </div>
                      </button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          updateStructure((prev) => ({
                            ...prev,
                            groups: prev.groups.filter((g) => g.id !== grp.id),
                            nodes: prev.nodes.map((n) =>
                              n.groupId === grp.id ? { ...n, groupId: undefined } : n
                            ),
                          }))
                        }
                        className="h-7 w-7 rounded-lg text-destructive shrink-0"
                        title="Remove group"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>

          {characters.length > 0 && (
            <Card className="rounded-3xl border border-border/70 bg-card shadow-sm overflow-hidden">
              <CardHeader className="p-3.5 border-b border-border/50 bg-muted/20">
                <CardTitle className="text-xs font-headline font-bold flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-primary" /> Cast Quick-Add
                </CardTitle>
              </CardHeader>
              <CardContent className="p-2.5 flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                {characters.map((ch) => {
                  const alreadyOnCanvas = structure.nodes.some((n) => n.characterId === ch.id);
                  return (
                    <Button
                      key={ch.id}
                      type="button"
                      size="sm"
                      variant={alreadyOnCanvas ? 'secondary' : 'outline'}
                      onClick={() => handleImportCharacter(ch)}
                      className="h-7 rounded-xl px-2.5 text-[11px] font-semibold gap-1"
                    >
                      <Plus className="h-3 w-3" />
                      <span className="truncate max-w-[120px]">{ch.name || 'Unnamed'}</span>
                    </Button>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {selectedNode && (
            <Card className="rounded-3xl border border-primary/30 bg-card shadow-sm overflow-hidden">
              <CardHeader className="p-4 border-b border-border/50 bg-primary/5 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm font-headline font-bold">Edit Character Node</CardTitle>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() =>
                    updateStructure((prev) => ({
                      ...prev,
                      nodes: prev.nodes.filter((n) => n.id !== selectedNode.id),
                      connections: prev.connections.filter(
                        (c) => c.sourceNodeId !== selectedNode.id && c.targetNodeId !== selectedNode.id
                      ),
                    }))
                  }
                  className="h-7 w-7 rounded-lg text-destructive"
                  title="Delete node"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </CardHeader>
              <CardContent className="p-4 space-y-3.5 max-h-[55vh] overflow-y-auto">
                <div className="flex items-center gap-3">
                  <div className="h-14 w-14 rounded-2xl overflow-hidden bg-muted border border-border shrink-0 flex items-center justify-center">
                    {selectedNode.portraitUrl ? (
                      <img src={selectedNode.portraitUrl} alt={selectedNode.name} className="h-full w-full object-cover" />
                    ) : (
                      <User className="h-6 w-6 text-muted-foreground" />
                    )}
                  </div>
                  <div className="space-y-1.5 flex-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isUploadingAsset}
                      onClick={() => nodePortraitInputRef.current?.click()}
                      className="w-full h-8 rounded-xl text-xs font-semibold gap-1.5"
                    >
                      {isUploadingAsset ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5" />}
                      Upload Portrait
                    </Button>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Name</Label>
                  <Input
                    value={selectedNode.name}
                    onChange={(e) =>
                      updateStructure((prev) => ({
                        ...prev,
                        nodes: prev.nodes.map((n) =>
                          n.id === selectedNode.id ? { ...n, name: e.target.value } : n
                        ),
                      }))
                    }
                    className="h-8 rounded-xl text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Role Badge</Label>
                    <Input
                      value={selectedNode.roleBadge || ''}
                      onChange={(e) =>
                        updateStructure((prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === selectedNode.id ? { ...n, roleBadge: e.target.value } : n
                          ),
                        }))
                      }
                      placeholder="e.g. Heir"
                      className="h-8 rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold">Group / Family</Label>
                    <Select
                      value={selectedNode.groupId || 'none'}
                      onValueChange={(val) =>
                        updateStructure((prev) => ({
                          ...prev,
                          nodes: prev.nodes.map((n) =>
                            n.id === selectedNode.id
                              ? { ...n, groupId: val === 'none' ? undefined : val }
                              : n
                          ),
                        }))
                      }
                    >
                      <SelectTrigger className="h-8 rounded-xl text-xs">
                        <SelectValue placeholder="None" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No Group</SelectItem>
                        {structure.groups.map((g) => (
                          <SelectItem key={g.id} value={g.id}>
                            {g.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Node Accent Color</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {STRUCTURE_GROUP_COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        onClick={() =>
                          updateStructure((prev) => ({
                            ...prev,
                            nodes: prev.nodes.map((n) =>
                              n.id === selectedNode.id ? { ...n, color } : n
                            ),
                          }))
                        }
                        className={cn(
                          'h-6 w-6 rounded-full border-2 transition-transform',
                          selectedNode.color === color ? 'scale-110 border-foreground' : 'border-transparent'
                        )}
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Node Notes</Label>
                  <Textarea
                    value={selectedNode.notes || ''}
                    onChange={(e) =>
                      updateStructure((prev) => ({
                        ...prev,
                        nodes: prev.nodes.map((n) =>
                          n.id === selectedNode.id ? { ...n, notes: e.target.value } : n
                        ),
                      }))
                    }
                    placeholder="Motives, secrets, lineage notes..."
                    className="min-h-[75px] rounded-xl text-xs"
                  />
                </div>

                <div className="space-y-2 pt-1 border-t border-border/50">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-bold">Reference Photos</Label>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isUploadingAsset}
                      onClick={() => nodeGalleryInputRef.current?.click()}
                      className="h-7 rounded-xl px-2 text-[11px] font-bold gap-1"
                    >
                      <ImagePlus className="h-3 w-3" /> Add Photo
                    </Button>
                  </div>
                  {selectedNode.images?.length > 0 && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {selectedNode.images.map((img) => (
                        <div key={img.id} className="relative aspect-square rounded-xl overflow-hidden border border-border/60 group">
                          <img src={img.url} alt="Node attachment" className="h-full w-full object-cover" />
                          <button
                            type="button"
                            onClick={() =>
                              updateStructure((prev) => ({
                                ...prev,
                                nodes: prev.nodes.map((n) =>
                                  n.id === selectedNode.id
                                    ? { ...n, images: n.images.filter((i) => i.id !== img.id) }
                                    : n
                                ),
                              }))
                            }
                            className="absolute top-1 right-1 h-5 w-5 rounded-full bg-black/70 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {selectedConnection && (
            <Card className="rounded-3xl border border-primary/30 bg-card shadow-sm overflow-hidden">
              <CardHeader className="p-4 border-b border-border/50 bg-primary/5 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm font-headline font-bold">Edit Connection</CardTitle>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    updateStructure((prev) => ({
                      ...prev,
                      connections: prev.connections.filter((c) => c.id !== selectedConnection.id),
                    }));
                    setSelectedConnId(null);
                  }}
                  className="h-7 w-7 rounded-lg text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Relationship Preset</Label>
                  <Select
                    value={selectedConnection.type}
                    onValueChange={(val) => {
                      const preset = RELATIONSHIP_TYPE_PRESETS.find((r) => r.id === val);
                      updateStructure((prev) => ({
                        ...prev,
                        connections: prev.connections.map((c) =>
                          c.id === selectedConnection.id
                            ? {
                                ...c,
                                type: val,
                                customLabel: preset?.label || c.customLabel,
                                color: preset?.color || c.color,
                              }
                            : c
                        ),
                      }));
                    }}
                  >
                    <SelectTrigger className="h-8 rounded-xl text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {RELATIONSHIP_TYPE_PRESETS.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Line Label</Label>
                  <Input
                    value={selectedConnection.customLabel || ''}
                    onChange={(e) =>
                      updateStructure((prev) => ({
                        ...prev,
                        connections: prev.connections.map((c) =>
                          c.id === selectedConnection.id ? { ...c, customLabel: e.target.value } : c
                        ),
                      }))
                    }
                    className="h-8 rounded-xl text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Line Style</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['solid', 'dashed'] as const).map((style) => (
                      <Button
                        key={style}
                        type="button"
                        size="sm"
                        variant={selectedConnection.lineStyle === style ? 'default' : 'outline'}
                        onClick={() =>
                          updateStructure((prev) => ({
                            ...prev,
                            connections: prev.connections.map((c) =>
                              c.id === selectedConnection.id ? { ...c, lineStyle: style } : c
                            ),
                          }))
                        }
                        className="h-8 rounded-xl text-xs capitalize"
                      >
                        {style}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Description</Label>
                  <Textarea
                    value={selectedConnection.description || ''}
                    onChange={(e) =>
                      updateStructure((prev) => ({
                        ...prev,
                        connections: prev.connections.map((c) =>
                          c.id === selectedConnection.id ? { ...c, description: e.target.value } : c
                        ),
                      }))
                    }
                    placeholder="Explain how these characters are bound..."
                    className="min-h-[75px] rounded-xl text-xs"
                  />
                </div>
              </CardContent>
            </Card>
          )}

          {selectedPhotoCard && (
            <Card className="rounded-3xl border border-primary/30 bg-card shadow-sm overflow-hidden">
              <CardHeader className="p-4 border-b border-border/50 bg-primary/5 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm font-headline font-bold">Edit Photo Note Card</CardTitle>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    updateStructure((prev) => ({
                      ...prev,
                      photoNotes: prev.photoNotes.filter((p) => p.id !== selectedPhotoCard.id),
                    }));
                    setSelectedPhotoCardId(null);
                  }}
                  className="h-7 w-7 rounded-lg text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isUploadingAsset}
                  onClick={() => photoCardInputRef.current?.click()}
                  className="w-full h-8 rounded-xl text-xs font-bold gap-1.5"
                >
                  {isUploadingAsset ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
                  {selectedPhotoCard.imageUrl ? 'Replace Photo' : 'Upload Photo'}
                </Button>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Card Title</Label>
                  <Input
                    value={selectedPhotoCard.title}
                    onChange={(e) =>
                      updateStructure((prev) => ({
                        ...prev,
                        photoNotes: prev.photoNotes.map((p) =>
                          p.id === selectedPhotoCard.id ? { ...p, title: e.target.value } : p
                        ),
                      }))
                    }
                    className="h-8 rounded-xl text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Attach to Character Node</Label>
                  <Select
                    value={selectedPhotoCard.targetNodeId || 'none'}
                    onValueChange={(val) =>
                      updateStructure((prev) => ({
                        ...prev,
                        photoNotes: prev.photoNotes.map((p) =>
                          p.id === selectedPhotoCard.id
                            ? { ...p, targetNodeId: val === 'none' ? undefined : val }
                            : p
                        ),
                      }))
                    }
                  >
                    <SelectTrigger className="h-8 rounded-xl text-xs">
                      <SelectValue placeholder="Unlinked" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Unlinked</SelectItem>
                      {structure.nodes.map((n) => (
                        <SelectItem key={n.id} value={n.id}>
                          {n.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold">Visual Note</Label>
                  <Textarea
                    value={selectedPhotoCard.note}
                    onChange={(e) =>
                      updateStructure((prev) => ({
                        ...prev,
                        photoNotes: prev.photoNotes.map((p) =>
                          p.id === selectedPhotoCard.id ? { ...p, note: e.target.value } : p
                        ),
                      }))
                    }
                    placeholder="Costume details, scene moodboard notes..."
                    className="min-h-[80px] rounded-xl text-xs"
                  />
                </div>
              </CardContent>
            </Card>
          )}
        </aside>
      )}

      <div className="flex-1 min-w-0 relative">
        <div
          ref={canvasRef}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          onPointerDown={(e) => {
            if (e.target === canvasRef.current || (e.target as HTMLElement).dataset.canvasBg === 'true') {
              setSelectedNodeId(null);
              setSelectedConnId(null);
              setSelectedPhotoCardId(null);
              setDragState({
                kind: 'pan',
                startClientX: e.clientX,
                startClientY: e.clientY,
                origPanX: structure.panX ?? 0,
                origPanY: structure.panY ?? 0,
              });
            }
          }}
          className="relative h-[calc(100vh-12rem)] min-h-[540px] w-full overflow-hidden rounded-3xl border border-border/80 bg-muted/20 select-none touch-none shadow-inner"
          style={{
            backgroundImage: 'radial-gradient(hsl(var(--border)) 1px, transparent 1px)',
            backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
            backgroundPosition: `${panX}px ${panY}px`,
          }}
        >
          {isConnectingMode && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 rounded-2xl border border-primary/40 bg-card/95 backdrop-blur px-4 py-2 shadow-lg flex items-center gap-3 text-xs font-bold">
              <Sparkles className="h-4 w-4 text-primary" />
              <span>
                {connectFromNodeId
                  ? 'Step 2: Click another character card to complete the relationship line.'
                  : 'Step 1: Click the first character card to start a connection.'}
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setIsConnectingMode(false);
                  setConnectFromNodeId(null);
                }}
                className="h-6 px-2 rounded-lg text-xs"
              >
                Cancel
              </Button>
            </div>
          )}

          {structure.groups.some((g) => g.isCollapsed) && (
            <div className="absolute top-3 left-3 z-20 flex flex-wrap gap-2">
              {structure.groups
                .filter((g) => g.isCollapsed)
                .map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => toggleGroupCollapsed(grp.id)}
                    className="flex items-center gap-2 rounded-xl border border-border bg-card/95 px-3 py-1.5 text-xs font-bold shadow-sm hover:border-primary/50"
                  >
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: grp.color }} />
                    <span>{grp.name} (Collapsed — Click to expand)</span>
                  </button>
                ))}
            </div>
          )}

          <div
            data-canvas-bg="true"
            className="absolute inset-0 origin-top-left"
            style={{
              transform: `translate(${panX}px, ${panY}px) scale(${zoom})`,
            }}
          >
            <svg className="absolute inset-0 w-[4000px] h-[4000px] pointer-events-none overflow-visible">
              <defs>
                <marker
                  id="compendium-arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="currentColor" />
                </marker>
              </defs>

              {structure.photoNotes.map((card) => {
                if (!card.targetNodeId || !visibleNodeSet.has(card.targetNodeId)) return null;
                const targetNode = visibleNodes.find((n) => n.id === card.targetNodeId);
                if (!targetNode) return null;
                const pCoords = getPhotoCardCoords(card);
                const nCoords = getNodeCoords(targetNode);
                const x1 = pCoords.x + PHOTOCARD_WIDTH / 2;
                const y1 = pCoords.y + 40;
                const x2 = nCoords.x + NODE_WIDTH / 2;
                const y2 = nCoords.y + NODE_HEIGHT / 2;
                return (
                  <line
                    key={`tether_${card.id}`}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#94a3b8"
                    strokeWidth={2}
                    strokeDasharray="6 6"
                  />
                );
              })}

              {structure.connections.map((conn: StructureConnection) => {
                if (!visibleNodeSet.has(conn.sourceNodeId) || !visibleNodeSet.has(conn.targetNodeId)) {
                  return null;
                }
                const source = visibleNodes.find((n) => n.id === conn.sourceNodeId);
                const target = visibleNodes.find((n) => n.id === conn.targetNodeId);
                if (!source || !target) return null;

                const sCoords = getNodeCoords(source);
                const tCoords = getNodeCoords(target);
                const x1 = sCoords.x + NODE_WIDTH / 2;
                const y1 = sCoords.y + NODE_HEIGHT / 2;
                const x2 = tCoords.x + NODE_WIDTH / 2;
                const y2 = tCoords.y + NODE_HEIGHT / 2;
                const cx = (x1 + x2) / 2;
                const cy = (y1 + y2) / 2 - 28;
                const isSelected = selectedConnId === conn.id;
                const strokeColor = conn.color || '#8b5cf6';

                return (
                  <g
                    key={conn.id}
                    className="pointer-events-auto cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedConnId(conn.id);
                      setSelectedNodeId(null);
                      setSelectedPhotoCardId(null);
                    }}
                  >
                    <path
                      d={`M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 4 : 2.5}
                      strokeDasharray={conn.lineStyle === 'dashed' ? '7 5' : undefined}
                      markerEnd="url(#compendium-arrow)"
                      style={{ color: strokeColor }}
                    />
                    <foreignObject x={cx - 64} y={cy - 14} width={128} height={28}>
                      <div className="flex justify-center">
                        <span
                          className={cn(
                            'px-2.5 py-0.5 rounded-full text-[10px] font-bold shadow-sm border truncate max-w-[120px] bg-card',
                            isSelected ? 'border-foreground ring-2 ring-primary/30' : 'border-border'
                          )}
                          style={{ color: strokeColor }}
                        >
                          {conn.customLabel || conn.type}
                        </span>
                      </div>
                    </foreignObject>
                  </g>
                );
              })}
            </svg>

            {visibleNodes.map((node) => {
              const coords = getNodeCoords(node);
              const isSelected = selectedNodeId === node.id;
              const isConnectSource = connectFromNodeId === node.id;
              const grp = structure.groups.find((g) => g.id === node.groupId);
              const accent = grp?.color || node.color || '#8b5cf6';

              return (
                <div
                  key={node.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    handleNodeClickForConnect(node.id);
                    if (!isConnectingMode) {
                      setDragState({
                        kind: 'node',
                        id: node.id,
                        startClientX: e.clientX,
                        startClientY: e.clientY,
                        origX: node.x,
                        origY: node.y,
                      });
                    }
                  }}
                  style={{
                    left: coords.x,
                    top: coords.y,
                    width: NODE_WIDTH,
                    borderTopColor: accent,
                  }}
                  className={cn(
                    'absolute rounded-2xl border border-border bg-card shadow-md p-3 cursor-grab active:cursor-grabbing transition-shadow border-t-4',
                    isSelected && 'ring-2 ring-primary shadow-xl',
                    isConnectSource && 'ring-2 ring-amber-500 animate-pulse'
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="h-11 w-11 rounded-xl overflow-hidden bg-muted border border-border/60 shrink-0 flex items-center justify-center">
                      {node.portraitUrl ? (
                        <img src={node.portraitUrl} alt={node.name} className="h-full w-full object-cover pointer-events-none" />
                      ) : (
                        <User className="h-5 w-5 text-muted-foreground" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">{node.name}</p>
                      {node.roleBadge && (
                        <Badge variant="secondary" className="mt-1 px-1.5 py-0 text-[10px] font-semibold">
                          {node.roleBadge}
                        </Badge>
                      )}
                      {grp && (
                        <p className="text-[10px] font-semibold mt-1 truncate" style={{ color: grp.color }}>
                          {grp.name}
                        </p>
                      )}
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 rounded-lg shrink-0"
                          onPointerDown={(e) => e.stopPropagation()}
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="rounded-xl w-44">
                        <DropdownMenuItem
                          onClick={() => {
                            setIsConnectingMode(true);
                            setConnectFromNodeId(node.id);
                          }}
                        >
                          <Link2 className="h-3.5 w-3.5 mr-2" /> Connect to Another
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => {
                            const dup = createEmptyStructureNode({
                              ...node,
                              id: undefined,
                              name: `${node.name} (Copy)`,
                              x: node.x + 30,
                              y: node.y + 30,
                            });
                            updateStructure((prev) => ({ ...prev, nodes: [...prev.nodes, dup] }));
                          }}
                        >
                          <Copy className="h-3.5 w-3.5 mr-2" /> Duplicate Node
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={() =>
                            updateStructure((prev) => ({
                              ...prev,
                              nodes: prev.nodes.filter((n) => n.id !== node.id),
                              connections: prev.connections.filter(
                                (c) => c.sourceNodeId !== node.id && c.targetNodeId !== node.id
                              ),
                            }))
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-2" /> Remove Node
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {(node.notes || (node.images && node.images.length > 0)) && (
                    <div className="mt-2 pt-2 border-t border-border/50 flex items-center justify-between text-[10px] text-muted-foreground">
                      <span className="truncate flex-1">{node.notes ? node.notes : 'Visual references'}</span>
                      {node.images && node.images.length > 0 && (
                        <span className="ml-2 font-bold text-primary shrink-0">
                          {node.images.length} photo{node.images.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {structure.photoNotes.map((card) => {
              const coords = getPhotoCardCoords(card);
              const isSelected = selectedPhotoCardId === card.id;
              return (
                <div
                  key={card.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelectedPhotoCardId(card.id);
                    setSelectedNodeId(null);
                    setSelectedConnId(null);
                    setDragState({
                      kind: 'photoCard',
                      id: card.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origX: card.x,
                      origY: card.y,
                    });
                  }}
                  style={{ left: coords.x, top: coords.y, width: PHOTOCARD_WIDTH }}
                  className={cn(
                    'absolute rounded-2xl border border-amber-500/40 bg-card shadow-md p-2.5 cursor-grab active:cursor-grabbing space-y-2',
                    isSelected && 'ring-2 ring-primary shadow-xl'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold truncate flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                      <StickyNote className="h-3 w-3 shrink-0" />
                      {card.title || 'Photo Note'}
                    </span>
                  </div>
                  {card.imageUrl && (
                    <div className="aspect-video w-full overflow-hidden rounded-xl border border-border/50 bg-muted">
                      <img src={card.imageUrl} alt={card.title} className="h-full w-full object-cover pointer-events-none" />
                    </div>
                  )}
                  {card.note && (
                    <p className="text-[11px] text-muted-foreground line-clamp-3 leading-snug">{card.note}</p>
                  )}
                </div>
              );
            })}
          </div>

          {structure.nodes.length === 0 && structure.photoNotes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center">
              <div className="max-w-sm space-y-2 rounded-3xl bg-card/85 backdrop-blur border border-border/60 p-6 shadow-sm">
                <FolderTree className="h-8 w-8 mx-auto text-primary/70" />
                <p className="font-headline font-bold text-base">Visual Story Structure &amp; Family Tree</p>
                <p className="text-xs text-muted-foreground">
                  Use the bottom toolbar to add character nodes, photo note cards, relationship lines, and family groups.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      <input ref={nodePortraitInputRef} type="file" accept="image/*" className="hidden" onChange={handleUploadForSelectedNodePortrait} />
      <input ref={nodeGalleryInputRef} type="file" accept="image/*" className="hidden" onChange={handleUploadForSelectedNodeGallery} />
      <input ref={photoCardInputRef} type="file" accept="image/*" className="hidden" onChange={handleUploadForPhotoCard} />

      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-1.25rem)] max-w-2xl">
        <div className="rounded-2xl border border-border/80 bg-card/95 backdrop-blur-xl shadow-2xl px-3 py-2 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              size="sm"
              onClick={handleAddBlankNode}
              className="h-8 rounded-xl px-3 text-xs font-bold gap-1.5"
            >
              <Plus className="h-3.5 w-3.5" /> Character Node
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAddPhotoNoteCard}
              className="h-8 rounded-xl px-3 text-xs font-bold gap-1.5"
            >
              <ImagePlus className="h-3.5 w-3.5" /> Photo Note Card
            </Button>
            <Button
              type="button"
              size="sm"
              variant={isConnectingMode ? 'default' : 'outline'}
              onClick={() => {
                setIsConnectingMode(!isConnectingMode);
                setConnectFromNodeId(selectedNodeId);
              }}
              className="h-8 rounded-xl px-3 text-xs font-bold gap-1.5"
            >
              <Link2 className="h-3.5 w-3.5" /> Connect
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                onToggleSidebar(true);
                setShowGroupCreator(true);
              }}
              className="h-8 rounded-xl px-3 text-xs font-bold gap-1.5"
            >
              <FolderTree className="h-3.5 w-3.5" /> Groups
            </Button>
          </div>

          <div className="flex items-center gap-1 shrink-0 border-l border-border pl-2">
            <Button type="button" variant="ghost" size="icon" onClick={() => handleZoom(-0.15)} className="h-8 w-8 rounded-xl" title="Zoom Out">
              <ZoomOut className="h-4 w-4" />
            </Button>
            <span className="text-[11px] font-bold tabular-nums w-11 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <Button type="button" variant="ghost" size="icon" onClick={() => handleZoom(0.15)} className="h-8 w-8 rounded-xl" title="Zoom In">
              <ZoomIn className="h-4 w-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" onClick={handleResetView} className="h-8 w-8 rounded-xl" title="Reset View">
              <RotateCcw className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
