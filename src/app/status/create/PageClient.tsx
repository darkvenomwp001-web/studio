'use client';

import { useState, useEffect, useRef, ChangeEvent, useTransition, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { useRouter } from 'next/navigation';
import { db } from '@/lib/firebase';
import { collection, addDoc, serverTimestamp, Timestamp, query, where, getDocs, limit, doc, updateDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import type { Song, User, TextOverlayStyle } from '@/types';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { 
    X, 
    Type, 
    Image as LucideImageIcon, 
    Music, 
    Smile, 
    AtSign, 
    Search,
    Loader2,
    Star,
    Check,
    Plus,
    Camera,
    Palette,
    SendHorizontal,
    Wand2,
    Crop,
    RotateCw,
    Maximize2,
    LayoutGrid
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { cn } from '@/lib/utils';
import type { EmojiClickData } from 'emoji-picker-react';
import SongSearch from '@/components/status/SongSearch';
import { uploadToCloudinary } from '@/lib/cloudinary';

const EmojiPicker = dynamic(() => import('emoji-picker-react'), {
    ssr: false,
    loading: () => (
        <div className="w-[300px] h-[340px] flex items-center justify-center bg-popover">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
    ),
});

const gradientBackgrounds = [
  'bg-gradient-to-br from-gray-700 via-gray-900 to-black',
  'bg-gradient-to-br from-rose-400 via-fuchsia-500 to-indigo-500',
  'bg-gradient-to-br from-green-300 via-blue-500 to-purple-600',
  'bg-gradient-to-br from-yellow-200 via-green-200 to-green-500',
  'bg-gradient-to-br from-red-200 via-red-300 to-yellow-200',
  'bg-gradient-to-br from-sky-400 to-sky-200',
];

type CollageLayout = 'single' | '2-v' | '2-h' | '3-t' | '4-g';

export default function CreateStatusPage() {
    const { user, addNotification } = useAuth();
    const { showIsland } = useDynamicIsland();
    const { toast } = useToast();
    const router = useRouter();

    const [mediaFiles, setMediaFiles] = useState<File[]>([]);
    const [mediaPreviews, setMediaPreviews] = useState<string[]>([]);
    const [collageLayout, setCollageLayout] = useState<CollageLayout>('single');
    const mediaInputRef = useRef<HTMLInputElement>(null);
    
    const [noteContent, setNoteContent] = useState('');
    const [backgroundStyle, setBackgroundStyle] = useState<string>(gradientBackgrounds[0]);
    const [selectedSong, setSelectedSong] = useState<Song | null>(null);
    
    const [isTextToolActive, setIsTextToolActive] = useState(false);
    const [isMusicToolActive, setIsMusicToolActive] = useState(false);
    const [isStickerToolActive, setIsStickerToolActive] = useState(false);
    const [isMentionToolActive, setIsMentionToolActive] = useState(false);
    const [isTransformHubOpen, setIsTransformHubOpen] = useState(false);
    const [isLayoutToolActive, setIsLayoutToolActive] = useState(false);
    const [isCloseFriendsPickerOpen, setIsCloseFriendsPickerOpen] = useState(false);

    // Transformation States
    const [mediaTransform, setMediaTransform] = useState({ scale: 1, rotation: 0, x: 0, y: 0 });
    const [textTransform, setTextTransform] = useState({ scale: 1, rotation: 0 });
    const [stickers, setStickers] = useState<{ id: string, emoji: string, position: { x: number, y: number }, scale: number, rotation: number }[]>([]);
    const [mentions, setMentions] = useState<{ id: string, userId: string, username: string, position: { x: number, y: number }, scale: number, rotation: number }[]>([]);
    
    const [initialDist, setInitialDist] = useState<number | null>(null);
    const [initialAngle, setInitialAngle] = useState<number | null>(null);

    const [mentionSearch, setMentionSearch] = useState('');
    const [searchedUsers, setSearchedUsers] = useState<User[]>([]);
    const [followers, setFollowers] = useState<User[]>([]);
    const [isLoadingFollowers, setIsLoadingFollowers] = useState(false);

    const [isDragging, setIsDragging] = useState<{ type: 'text' | 'sticker' | 'mention' | 'media', id?: string } | null>(null);
    const [textPosition, setTextPosition] = useState({ x: 50, y: 40 });
    const [textStyle, setTextStyle] = useState<TextOverlayStyle>({
        font: 'sans',
        alignment: 'center',
        background: 'none',
        color: '#ffffff'
    });

    const [isSubmitting, setIsSubmitting] = useState(false);
    const previewAudioRef = useRef<HTMLAudioElement | null>(null);
    const swipeStartRef = useRef<{ x: number; y: number; time: number; isEdge: boolean } | null>(null);
    const [swipeBackOffset, setSwipeBackOffset] = useState(0);
    const [isSwipingBack, setIsSwipingBack] = useState(false);

    const handleCloseStatus = useCallback(() => {
        if (previewAudioRef.current) {
            previewAudioRef.current.pause();
            previewAudioRef.current = null;
        }
        if (typeof window !== 'undefined' && window.history.length > 1) {
            router.back();
        } else {
            router.push('/');
        }
    }, [router]);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            if (isCloseFriendsPickerOpen) setIsCloseFriendsPickerOpen(false);
            else if (isMentionToolActive) setIsMentionToolActive(false);
            else if (isStickerToolActive) setIsStickerToolActive(false);
            else if (isMusicToolActive) setIsMusicToolActive(false);
            else if (isTextToolActive) setIsTextToolActive(false);
            else handleCloseStatus();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [
        isCloseFriendsPickerOpen,
        isMentionToolActive,
        isStickerToolActive,
        isMusicToolActive,
        isTextToolActive,
        handleCloseStatus,
    ]);

    const getDist = (t1: { clientX: number; clientY: number }, t2: { clientX: number; clientY: number }) => Math.sqrt((t1.clientX - t2.clientX) ** 2 + (t1.clientY - t2.clientY) ** 2);
    const getAngle = (t1: { clientX: number; clientY: number }, t2: { clientX: number; clientY: number }) => Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX) * 180 / Math.PI;

    useEffect(() => {
        if (selectedSong?.previewUrl) {
            if (previewAudioRef.current) {
                previewAudioRef.current.pause();
            }
            const audio = new Audio(selectedSong.previewUrl);
            audio.volume = 0.5;
            audio.play().catch(e => console.warn("Autoplay blocked", e));
            previewAudioRef.current = audio;

            const timer = setTimeout(() => {
                audio.pause();
            }, 30000);

            return () => {
                audio.pause();
                clearTimeout(timer);
            };
        } else {
            if (previewAudioRef.current) {
                previewAudioRef.current.pause();
                previewAudioRef.current = null;
            }
        }
    }, [selectedSong]);

    const handleMediaSelect = (e: ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files.length > 0) {
            const files = Array.from(e.target.files);
            setMediaFiles(files);
            
            const newPreviews: string[] = [];
            files.forEach(file => {
                const reader = new FileReader();
                reader.onload = (event) => {
                    newPreviews.push(event.target?.result as string);
                    if (newPreviews.length === files.length) {
                        setMediaPreviews(newPreviews);
                    }
                };
                reader.readAsDataURL(file);
            });

            if (files.length > 1 && collageLayout === 'single') {
                setCollageLayout('2-v');
            }
            setMediaTransform({ scale: 1, rotation: 0, x: 0, y: 0 });
        }
    };

    const handleMentionSearch = async (queryStr: string) => {
        setMentionSearch(queryStr);
        if (queryStr.length < 2) {
            setSearchedUsers([]);
            return;
        }
        const q = query(
            collection(db, 'users'),
            where('username', '>=', queryStr.toLowerCase()),
            where('username', '<=', queryStr.toLowerCase() + '\uf8ff'),
            limit(5)
        );
        const snap = await getDocs(q);
        setSearchedUsers(snap.docs.map(d => ({ id: d.id, ...d.data() } as User)));
    };

    const addMention = (targetUser: User) => {
        const newMention = {
            id: Math.random().toString(36).substring(7),
            userId: targetUser.id,
            username: targetUser.username,
            position: { x: 50, y: 30 },
            scale: 1,
            rotation: 0
        };
        setMentions([...mentions, newMention]);
        setIsMentionToolActive(false);
        setMentionSearch('');
        setSearchedUsers([]);
    };

    const addSticker = (emojiData: EmojiClickData) => {
        const newSticker = {
            id: Math.random().toString(36).substring(7),
            emoji: emojiData.emoji,
            position: { x: 50, y: 70 },
            scale: 1,
            rotation: 0
        };
        setStickers([...stickers, newSticker]);
        setIsStickerToolActive(false);
    };

    const handleToggleCF = async (friendId: string) => {
        if (!user || !db) return;
        const isAdding = !user.closeFriendIds?.includes(friendId);
        try {
            await updateDoc(doc(db, 'users', user.id), {
                closeFriendIds: isAdding ? arrayUnion(friendId) : arrayRemove(friendId),
            });
            toast({ title: isAdding ? "Added to Close Friends" : "Removed from list" });
        } catch {
            toast({ title: "Error", description: "Could not update close friends list.", variant: "destructive" });
        }
    };

    const uploadFileToCloudinary = async (file: File): Promise<string> => {
        const resourceType = file.type.startsWith('video/') ? 'video' : 'image';
        return uploadToCloudinary(file, resourceType);
    };

    const handlePublish = async (visibility: 'public' | 'close-friends') => {
        if (!user) return;
        setIsSubmitting(true);
        try {
            const uploadedImages = await Promise.all(mediaFiles.map(async (file) => ({
                url: await uploadFileToCloudinary(file),
                mediaType: (file.type.startsWith('video/') ? 'video' : 'image') as any
            })));

            const expiryTime = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
            const statusData: any = {
                authorId: user.id,
                authorInfo: { id: user.id, username: user.username, displayName: user.displayName, avatarUrl: user.avatarUrl },
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
                status: 'published',
                expiresAt: expiryTime,
                isHidden: false,
                visibility: visibility,
                mentions: mentions.map(m => ({ userId: m.userId, username: m.username, position: m.position, scale: m.scale, rotation: m.rotation })),
                stickers: stickers.map(s => ({ emoji: s.emoji, position: s.position, scale: s.scale, rotation: s.rotation })),
                collageLayout,
            };

            if (uploadedImages.length > 0) {
                statusData.images = uploadedImages;
                if (uploadedImages.length === 1) {
                    statusData.mediaUrl = uploadedImages[0].url;
                    statusData.mediaType = uploadedImages[0].mediaType;
                    statusData.mediaTransform = mediaTransform;
                }
                if (noteContent.trim()) {
                    statusData.textOverlay = noteContent.trim();
                    statusData.textOverlayStyle = textStyle;
                    statusData.textOverlayPosition = textPosition;
                    statusData.textOverlayTransform = textTransform;
                }
            } else {
                statusData.note = noteContent.trim() || 'Posted';
                statusData.backgroundStyle = backgroundStyle;
                statusData.textOverlayStyle = textStyle;
                statusData.textOverlayPosition = textPosition;
                statusData.textOverlayTransform = textTransform;
            }

            if (selectedSong) {
                if (selectedSong.source === 'spotify') {
                  statusData.spotifyUrl = `https://open.spotify.com/track/${selectedSong.id}`;
                }
                if (selectedSong.previewUrl) {
                  statusData.songUrl = selectedSong.previewUrl;
                }
                statusData.songMeta = {
                  id: selectedSong.id,
                  title: selectedSong.title,
                  artist: selectedSong.artist,
                  cover: selectedSong.cover,
                  previewUrl: selectedSong.previewUrl || null,
                };
            }

            await addDoc(collection(db, 'statusUpdates'), statusData);
            
            mentions.forEach(mention => {
                addNotification({
                    userId: mention.userId,
                    type: 'mention',
                    message: `tagged you in their status.`,
                    link: `/?status=${user.id}`,
                    actor: { id: user.id, username: user.username, displayName: user.displayName, avatarUrl: user.avatarUrl }
                });
            });

            showIsland({ title: "Status posted", type: 'success', image: user.avatarUrl });
            router.push('/');
        } catch (error) {
            toast({ title: 'Post Failed', variant: 'destructive' });
        } finally {
            setIsSubmitting(false);
        }
    };

    const openCloseFriendsPicker = async () => {
        if (!user) return;
        setIsLoadingFollowers(true);
        setIsCloseFriendsPickerOpen(true);
        try {
            const followersQuery = query(collection(db, 'users'), where('followingIds', 'array-contains', user.id), limit(200));
            const snap = await getDocs(followersQuery);
            setFollowers(snap.docs.map(d => ({ id: d.id, ...d.data() } as User)));
        } catch (e) {
            console.error(e);
        } finally {
            setIsLoadingFollowers(false);
        }
    };

    const handleCanvasDrag = (e: React.MouseEvent | React.TouchEvent) => {
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        
        if ('touches' in e && e.touches.length === 2 && initialDist !== null && initialAngle !== null) {
            const currentDist = getDist(e.touches[0], e.touches[1]);
            const currentAngle = getAngle(e.touches[0], e.touches[1]);
            
            const scaleDelta = currentDist / initialDist;
            const rotationDelta = currentAngle - initialAngle;

            if (isDragging?.type === 'text') {
                setTextTransform(prev => ({
                    scale: Math.max(0.5, Math.min(4, prev.scale * scaleDelta)),
                    rotation: prev.rotation + rotationDelta
                }));
            } else if (isDragging?.type === 'sticker') {
                setStickers(prev => prev.map(s => s.id === isDragging.id ? { 
                    ...s, 
                    scale: Math.max(0.5, Math.min(4, s.scale * scaleDelta)),
                    rotation: s.rotation + rotationDelta 
                } : s));
            } else if (isDragging?.type === 'mention') {
                setMentions(prev => prev.map(m => m.id === isDragging.id ? { 
                    ...m, 
                    scale: Math.max(0.5, Math.min(4, m.scale * scaleDelta)),
                    rotation: m.rotation + rotationDelta 
                } : m));
            } else if (mediaPreviews.length === 1) {
                setMediaTransform(prev => ({
                    ...prev,
                    scale: Math.max(0.1, Math.min(5, prev.scale * scaleDelta)),
                    rotation: prev.rotation + rotationDelta
                }));
            }

            setInitialDist(currentDist);
            setInitialAngle(currentAngle);
            return;
        }

        if (!isDragging) return;

        let clientX, clientY;
        if ('touches' in e) {
            clientX = e.touches[0].clientX;
            clientY = e.touches[0].clientY;
        } else {
            clientX = (e as React.MouseEvent).clientX;
            clientY = (e as React.MouseEvent).clientY;
        }

        const x = ((clientX - rect.left) / rect.width) * 100;
        const y = ((clientY - rect.top) / rect.height) * 100;
        const boundedX = Math.max(5, Math.min(95, x));
        const boundedY = Math.max(5, Math.min(95, y));

        if (isDragging.type === 'text') {
            setTextPosition({ x: boundedX, y: boundedY });
        } else if (isDragging.type === 'sticker') {
            setStickers(prev => prev.map(s => s.id === isDragging.id ? { ...s, position: { x: boundedX, y: boundedY } } : s));
        } else if (isDragging.type === 'mention') {
            setMentions(prev => prev.map(m => m.id === isDragging.id ? { ...m, position: { x: boundedX, y: boundedY } } : m));
        } else if (isDragging.type === 'media' && collageLayout === 'single') {
            setMediaTransform(prev => ({ ...prev, x: clientX - rect.left - rect.width/2, y: clientY - rect.top - rect.height/2 }));
        }
    };

    const renderCollage = () => {
        if (mediaPreviews.length === 0) return null;

        const gridStyles: Record<CollageLayout, string> = {
            'single': 'grid-cols-1 h-full',
            '2-v': 'grid-cols-2 h-full',
            '2-h': 'grid-rows-2 h-full',
            '3-t': 'grid-cols-2 grid-rows-2 h-full',
            '4-g': 'grid-cols-2 grid-rows-2 h-full'
        };

        return (
            <div className={cn("grid w-full h-full gap-0.5 bg-black transform-gpu", gridStyles[collageLayout])}>
                {mediaPreviews.slice(0, collageLayout === 'single' ? 1 : (collageLayout === '4-g' ? 4 : 3)).map((src, i) => (
                    <div 
                        key={i} 
                        className={cn(
                            "relative overflow-hidden bg-zinc-900",
                            collageLayout === '3-t' && i === 0 && 'col-span-2 row-span-1',
                            collageLayout === 'single' && 'h-full'
                        )}
                        style={collageLayout === 'single' ? {
                            transform: `translate(${mediaTransform.x}px, ${mediaTransform.y}px) scale(${mediaTransform.scale}) rotate(${mediaTransform.rotation}deg)`
                        } : {}}
                    >
                        <Image src={src} alt="" fill className="object-cover pointer-events-none" />
                    </div>
                ))}
            </div>
        );
    };

    const hasAnyOverlayOpen =
        isTextToolActive ||
        isMusicToolActive ||
        isStickerToolActive ||
        isMentionToolActive ||
        isCloseFriendsPickerOpen;

    return (
        <div
            className={cn(
                "fixed inset-0 z-[1000] bg-black flex flex-col overflow-hidden animate-in fade-in duration-700 font-sans",
                !isSwipingBack && "transition-transform duration-200 ease-out"
            )}
            style={
                swipeBackOffset > 0
                    ? {
                          transform: `translateX(${swipeBackOffset}px)`,
                          opacity: Math.max(0.45, 1 - swipeBackOffset / 450),
                      }
                    : undefined
            }
            onTouchStart={(e) => {
                if (e.touches.length === 1) {
                    const touch = e.touches[0];
                    swipeStartRef.current = {
                        x: touch.clientX,
                        y: touch.clientY,
                        time: Date.now(),
                        isEdge: touch.clientX <= 56,
                    };
                } else {
                    swipeStartRef.current = null;
                }
            }}
            onTouchMove={(e) => {
                if (!swipeStartRef.current || e.touches.length !== 1) return;
                if (isDragging && isDragging.type !== 'media') return;
                const touch = e.touches[0];
                const dx = touch.clientX - swipeStartRef.current.x;
                const dy = touch.clientY - swipeStartRef.current.y;
                const canSwipeBack =
                    swipeStartRef.current.isEdge ||
                    (!hasAnyOverlayOpen && mediaPreviews.length === 0 && !isDragging);

                if (canSwipeBack && dx > 16 && Math.abs(dx) > Math.abs(dy) * 1.25) {
                    setIsDragging(null);
                    setIsSwipingBack(true);
                    setSwipeBackOffset(Math.max(0, dx));
                }
            }}
            onTouchEnd={() => {
                if (isSwipingBack) {
                    const elapsed = swipeStartRef.current ? Date.now() - swipeStartRef.current.time : 500;
                    const shouldClose = swipeBackOffset > 85 || (swipeBackOffset > 45 && elapsed < 260);
                    setIsSwipingBack(false);
                    if (shouldClose) {
                        if (isCloseFriendsPickerOpen) setIsCloseFriendsPickerOpen(false);
                        else if (isMentionToolActive) setIsMentionToolActive(false);
                        else if (isStickerToolActive) setIsStickerToolActive(false);
                        else if (isMusicToolActive) setIsMusicToolActive(false);
                        else if (isTextToolActive) setIsTextToolActive(false);
                        else handleCloseStatus();
                    }
                    setSwipeBackOffset(0);
                }
                swipeStartRef.current = null;
            }}
        >
            <div 
                className={cn(
                    "absolute inset-0 transition-all duration-700 transform-gpu overflow-hidden flex items-center justify-center",
                    mediaPreviews.length > 0 ? 'bg-black' : backgroundStyle
                )}
                onMouseMove={handleCanvasDrag}
                onMouseUp={() => { setIsDragging(null); setInitialDist(null); setInitialAngle(null); }}
                onTouchMove={(e) => {
                    if (isSwipingBack) return;
                    if (isDragging && e.cancelable) e.preventDefault();
                    handleCanvasDrag(e);
                }}
                onTouchEnd={() => { setIsDragging(null); setInitialDist(null); setInitialAngle(null); }}
            >
                <div 
                    className="relative aspect-[9/16] h-full max-h-screen max-w-full overflow-hidden shadow-2xl transform-gpu bg-zinc-950"
                    onMouseDown={() => !isDragging && mediaPreviews.length > 0 && setIsDragging({ type: 'media' })}
                    onTouchStart={(e) => {
                        if (e.touches.length === 2) {
                            setInitialDist(getDist(e.touches[0], e.touches[1]));
                            setInitialAngle(getAngle(e.touches[0], e.touches[1]));
                        } else if (!isDragging && e.touches[0].clientX > 56 && mediaPreviews.length > 0) {
                            setIsDragging({ type: 'media' });
                        }
                    }}
                >
                    {renderCollage()}

                    <div className="absolute inset-0 pointer-events-none">
                        {noteContent && (
                            <div 
                                className="absolute transform -translate-x-1/2 -translate-y-1/2 min-w-[150px] cursor-grab active:cursor-grabbing pointer-events-auto group/text"
                                style={{ 
                                    left: `${textPosition.x}%`, 
                                    top: `${textPosition.y}%`,
                                    transform: `translate(-50%, -50%) scale(${textTransform.scale}) rotate(${textTransform.rotation}deg)` 
                                }}
                                onMouseDown={(e) => { e.stopPropagation(); setIsDragging({ type: 'text' }); }}
                                onTouchStart={(e) => {
                                    e.stopPropagation();
                                    if (e.touches.length === 1) setIsDragging({ type: 'text' });
                                    if (e.touches.length === 2) {
                                        setInitialDist(getDist(e.touches[0], e.touches[1]));
                                        setInitialAngle(getAngle(e.touches[0], e.touches[1]));
                                        setIsDragging({ type: 'text' });
                                    }
                                }}
                            >
                                <p 
                                    className={cn(
                                        "text-white text-2xl font-bold p-3 text-center leading-tight transition-transform",
                                        textStyle.font === 'serif' ? 'font-serif' : (textStyle.font === 'mono' ? 'font-mono' : 'font-sans'),
                                        textStyle.background === 'solid' ? 'bg-black px-4 py-2 rounded-xl' : (textStyle.background === 'translucent' ? 'bg-black/60 px-4 py-2 rounded-xl' : '')
                                    )} 
                                    style={{ 
                                        textShadow: textStyle.background === 'none' ? '0 2px 10px rgba(0,0,0,0.8)' : 'none',
                                        color: textStyle.color 
                                    }}
                                    onClick={() => setIsTextToolActive(true)}
                                >
                                    {noteContent}
                                </p>
                            </div>
                        )}

                        {stickers.map(s => (
                            <div 
                                key={s.id} 
                                className="absolute transform -translate-x-1/2 -translate-y-1/2 text-5xl select-none pointer-events-auto cursor-grab active:cursor-grabbing group/sticker"
                                style={{ 
                                    left: `${s.position.x}%`, 
                                    top: `${s.position.y}%`,
                                    transform: `translate(-50%, -50%) scale(${s.scale}) rotate(${s.rotation}deg)`
                                }}
                                onMouseDown={(e) => { e.stopPropagation(); setIsDragging({ type: 'sticker', id: s.id }); }}
                                onTouchStart={(e) => {
                                    e.stopPropagation();
                                    if (e.touches.length === 1) setIsDragging({ type: 'sticker', id: s.id });
                                    if (e.touches.length === 2) {
                                        setInitialDist(getDist(e.touches[0], e.touches[1]));
                                        setInitialAngle(getAngle(e.touches[0], e.touches[1]));
                                        setIsDragging({ type: 'sticker', id: s.id });
                                    }
                                }}
                            >
                                <div className="relative">
                                    {s.emoji}
                                    <button 
                                        className="absolute -top-3 -right-3 bg-black/60 text-white rounded-full p-1 opacity-0 group-hover/sticker:opacity-100 transition-opacity shadow-lg border border-white/10 pointer-events-auto"
                                        onClick={(e) => { e.stopPropagation(); setStickers(prev => prev.filter(st => st.id !== s.id)); }}
                                    >
                                        <X className="h-4 w-4" />
                                    </button>
                                </div>
                            </div>
                        ))}

                        {mentions.map(m => (
                            <div 
                                key={m.id} 
                                className="absolute transform -translate-x-1/2 -translate-y-1/2 bg-white/20 px-3 py-1.5 rounded-full border border-white/30 text-white font-black text-sm shadow-xl pointer-events-auto cursor-grab active:cursor-grabbing group/mention"
                                style={{ 
                                    left: `${m.position.x}%`, 
                                    top: `${m.position.y}%`,
                                    transform: `translate(-50%, -50%) scale(${m.scale}) rotate(${m.rotation}deg)`
                                }}
                                onMouseDown={(e) => { e.stopPropagation(); setIsDragging({ type: 'mention', id: m.id }); }}
                                onTouchStart={(e) => {
                                    e.stopPropagation();
                                    if (e.touches.length === 1) setIsDragging({ type: 'mention', id: m.id });
                                    if (e.touches.length === 2) {
                                        setInitialDist(getDist(e.touches[0], e.touches[1]));
                                        setInitialAngle(getAngle(e.touches[0], e.touches[1]));
                                        setIsDragging({ type: 'mention', id: m.id });
                                    }
                                }}
                            >
                                <div className="relative">
                                    @{m.username}
                                    <button 
                                        className="absolute -top-4 -right-4 bg-black/60 text-white rounded-full p-1.5 opacity-0 group-hover/mention:opacity-100 transition-opacity shadow-lg border border-white/10 pointer-events-auto"
                                        onClick={(e) => { e.stopPropagation(); setMentions(prev => prev.filter(mt => mt.id !== m.id)); }}
                                    >
                                        <X className="h-4 w-4" />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            <div className="absolute top-0 left-0 right-0 z-[100] p-4 flex items-start justify-between pointer-events-none">
                <button
                    type="button"
                    onClick={handleCloseStatus}
                    aria-label="Close Add Status"
                    title="Close"
                    className="pointer-events-auto h-11 w-11 rounded-full bg-black/55 hover:bg-black/75 text-white border border-white/15 backdrop-blur-md flex items-center justify-center shadow-lg transition-transform active:scale-90"
                >
                    <X className="h-5 w-5" />
                </button>

                <div className="flex flex-col gap-2 pointer-events-auto bg-black/40 p-1.5 rounded-[1.5rem] mt-16 backdrop-blur-none">
                    <button 
                        className={cn(
                            "flex flex-col items-center justify-center gap-0.5 w-12 h-14 rounded-2xl transition-all active:scale-95 group",
                            isTextToolActive ? "bg-white text-black" : "text-white hover:bg-white/10"
                        )}
                        onClick={() => setIsTextToolActive(true)}
                    >
                        <Type className="h-5 w-5" />
                        <span className="text-[8px] font-black uppercase tracking-tighter opacity-80">Text</span>
                    </button>
                    <button 
                        className="flex flex-col items-center justify-center gap-0.5 w-12 h-14 text-white rounded-2xl transition-all active:scale-95 hover:bg-white/10 group"
                        onClick={() => setIsStickerToolActive(true)}
                    >
                        <Smile className="h-5 w-5" />
                        <span className="text-[8px] font-black uppercase tracking-tighter opacity-80">Emojis</span>
                    </button>
                    <button 
                        className="flex flex-col items-center justify-center gap-0.5 w-12 h-14 text-white rounded-2xl transition-all active:scale-95 hover:bg-white/10 group"
                        onClick={() => setIsMusicToolActive(true)}
                    >
                        <Music className="h-5 w-5" />
                        <span className="text-[8px] font-black uppercase tracking-tighter opacity-80">Music</span>
                    </button>
                    <button 
                        className="flex flex-col items-center justify-center gap-0.5 w-12 h-14 text-white rounded-2xl transition-all active:scale-95 hover:bg-white/10 group"
                        onClick={() => setIsMentionToolActive(true)}
                    >
                        <AtSign className="h-5 w-5" />
                        <span className="text-[8px] font-black uppercase tracking-tighter opacity-80">Tag</span>
                    </button>
                    
                    <Separator className="bg-white/10 mx-2 h-[1px] w-auto" />
                    
                    <button 
                        className={cn(
                            "flex flex-col items-center justify-center gap-0.5 w-12 h-14 rounded-2xl transition-all active:scale-95 hover:bg-white/10 group",
                            isLayoutToolActive ? "text-primary bg-white/10" : "text-white"
                        )}
                        onClick={() => setIsLayoutToolActive(!isLayoutToolActive)}
                    >
                        <LayoutGrid className="h-5 w-5" />
                        <span className="text-[8px] font-black uppercase tracking-tighter opacity-80">Layout</span>
                    </button>

                    {isLayoutToolActive && (
                        <div className="flex flex-col gap-2 animate-in slide-in-from-right-4 duration-300">
                             <button 
                                className={cn("w-12 h-12 rounded-xl flex items-center justify-center transition-all", collageLayout === 'single' ? 'bg-primary text-white' : 'bg-white/5 text-white/40')}
                                onClick={() => setCollageLayout('single')}
                            >
                                <Maximize2 className="h-4 w-4" />
                            </button>
                             <button 
                                className={cn("w-12 h-12 rounded-xl flex items-center justify-center transition-all", collageLayout === '2-v' ? 'bg-primary text-white' : 'bg-white/5 text-white/40')}
                                onClick={() => setCollageLayout('2-v')}
                            >
                                <div className="flex gap-0.5 w-4 h-4"><div className="w-1/2 h-full bg-current" /><div className="w-1/2 h-full bg-current opacity-40" /></div>
                            </button>
                             <button 
                                className={cn("w-12 h-12 rounded-xl flex items-center justify-center transition-all", collageLayout === '2-h' ? 'bg-primary text-white' : 'bg-white/5 text-white/40')}
                                onClick={() => setCollageLayout('2-h')}
                            >
                                <div className="flex flex-col gap-0.5 w-4 h-4"><div className="h-1/2 w-full bg-current" /><div className="h-1/2 w-full bg-current opacity-40" /></div>
                            </button>
                             <button 
                                className={cn("w-12 h-12 rounded-xl flex items-center justify-center transition-all", collageLayout === '3-t' ? 'bg-primary text-white' : 'bg-white/5 text-white/40')}
                                onClick={() => setCollageLayout('3-t')}
                            >
                                <div className="grid grid-cols-2 grid-rows-2 gap-0.5 w-4 h-4"><div className="col-span-2 bg-current" /><div className="bg-current opacity-40" /><div className="bg-current opacity-40" /></div>
                            </button>
                             <button 
                                className={cn("w-12 h-12 rounded-xl flex items-center justify-center transition-all", collageLayout === '4-g' ? 'bg-primary text-white' : 'bg-white/5 text-white/40')}
                                onClick={() => setCollageLayout('4-g')}
                            >
                                <LayoutGrid className="h-4 w-4" />
                            </button>
                        </div>
                    )}

                    <button 
                        className={cn(
                            "flex flex-col items-center justify-center gap-0.5 w-12 h-14 rounded-2xl transition-all active:scale-95 hover:bg-white/10 group",
                            isTransformHubOpen ? "text-primary bg-white/10" : "text-white"
                        )}
                        onClick={() => setIsTransformHubOpen(!isTransformHubOpen)}
                    >
                        <Wand2 className="h-5 w-5" />
                        <span className="text-[8px] font-black uppercase tracking-tighter opacity-80">Edit</span>
                    </button>

                    {isTransformHubOpen && collageLayout === 'single' && (
                        <div className="flex flex-col gap-2 animate-in slide-in-from-right-4 duration-300">
                             <button 
                                className="flex flex-col items-center justify-center gap-0.5 w-12 h-14 text-white rounded-2xl transition-all active:scale-95 hover:bg-white/10 group"
                                onClick={() => toast({ title: "Zoom/Rotate active", description: "Use two fingers to resize or turn items." })}
                            >
                                <Maximize2 className="h-4 w-4" />
                                <span className="text-[7px] font-black uppercase tracking-tighter opacity-80">Size</span>
                            </button>
                            <button 
                                className="flex flex-col items-center justify-center gap-0.5 w-12 h-14 text-white rounded-2xl transition-all active:scale-95 hover:bg-white/10 group"
                                onClick={() => setMediaTransform(prev => ({ ...prev, rotation: prev.rotation + 90 }))}
                            >
                                <RotateCw className="h-4 w-4" />
                                <span className="text-[7px] font-black uppercase tracking-tighter opacity-80">Rotate</span>
                            </button>
                        </div>
                    )}

                    {mediaPreviews.length === 0 && (
                        <div className="flex flex-col gap-1.5 p-1 pt-2 mt-1">
                            {gradientBackgrounds.slice(0, 3).map((bg, i) => (
                                <button 
                                    key={i} 
                                    onClick={() => setBackgroundStyle(bg)}
                                    className={cn("w-8 h-8 rounded-full border-2 transition-all", backgroundStyle === bg ? 'border-white scale-110 shadow-lg' : 'border-transparent opacity-60')}
                                    style={{ background: bg.split(' ')[1] }}
                                />
                            ))}
                        </div>
                    )}
                </div>
            </div>

            <div className="absolute bottom-0 left-0 right-0 p-6 z-[100] flex items-center justify-between pointer-events-none">
                <div className="flex items-center gap-2 pointer-events-auto">
                    <button 
                        className="w-11 h-11 rounded-full bg-black/40 flex items-center justify-center text-white hover:bg-black/60 transition-all active:scale-90"
                        onClick={() => mediaInputRef.current?.click()}
                    >
                        <LucideImageIcon className="h-5 w-5" />
                    </button>
                    <input type="file" ref={mediaInputRef} className="hidden" accept="image/*,video/*" multiple onChange={handleMediaSelect} />
                    
                    <button 
                        className="w-11 h-11 rounded-full bg-black/40 flex items-center justify-center text-white hover:bg-black/60 transition-all active:scale-90"
                        onClick={() => toast({ title: "Camera opened" })}
                    >
                        <Camera className="h-5 w-5" />
                    </button>
                </div>

                <div className="flex items-center gap-2 pointer-events-auto">
                     <Button 
                        onClick={openCloseFriendsPicker}
                        className="h-11 rounded-full px-4 bg-black/40 text-white font-bold text-[10px] uppercase tracking-widest gap-2"
                    >
                        <Star className="h-3.5 w-3.5 text-green-500 fill-current" />
                        Friends
                    </Button>

                    <Button 
                        onClick={() => handlePublish('public')}
                        disabled={isSubmitting}
                        className="h-11 min-w-[100px] rounded-full bg-zinc-100 hover:bg-zinc-200 text-black font-black uppercase tracking-[0.1em] text-[10px] gap-2 shadow-xl transition-all active:scale-95 border-none"
                    >
                        {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : (
                            <>
                                Post Now
                                <SendHorizontal className="h-3.5 w-3.5" />
                            </>
                        )}
                    </Button>
                </div>
            </div>

            {isTextToolActive && (
                <div className="absolute inset-0 z-[200] bg-black/90 flex flex-col items-center justify-center p-6 animate-in fade-in duration-300">
                    <div className="w-full max-w-xl space-y-8 text-center">
                        <div className="flex justify-center items-center gap-2">
                            {['sans', 'serif', 'mono'].map(f => (
                                <button 
                                    key={f} 
                                    className={cn(
                                        "px-4 py-1.5 rounded-full font-black uppercase text-[8px] tracking-widest transition-all",
                                        textStyle.font === f ? "bg-white text-black" : "bg-white/10 text-white border border-white/10"
                                    )}
                                    onClick={() => setTextStyle({...textStyle, font: f as any})}
                                >
                                    {f}
                                </button>
                            ))}
                            <Separator className="bg-white/20 mx-1 h-4 w-[1px]" orientation="vertical" />
                            <button 
                                className={cn(
                                    "w-8 h-8 rounded-lg flex items-center justify-center border transition-all",
                                    textStyle.background !== 'none' ? "bg-white text-black" : "bg-transparent border-white/20 text-white"
                                )}
                                onClick={() => setTextStyle({...textStyle, background: textStyle.background === 'none' ? 'translucent' : (textStyle.background === 'translucent' ? 'solid' : 'none')})}
                            >
                                <Palette className="h-3.5 w-3.5" />
                            </button>
                        </div>
                        
                        <Textarea 
                            autoFocus
                            value={noteContent}
                            onChange={e => setNoteContent(e.target.value)}
                            placeholder="What's on your mind?..."
                            className={cn(
                                "rounded-none bg-transparent border-0 border-transparent text-white text-3xl md:text-5xl font-black text-center focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 min-h-[200px] shadow-none resize-none p-0",
                                textStyle.font === 'serif' ? 'font-serif' : (textStyle.font === 'mono' ? 'font-mono' : 'font-sans'),
                                textStyle.background === 'solid' ? 'bg-black px-6 py-4 rounded-3xl' : (textStyle.background === 'translucent' ? 'bg-black/60 px-6 py-4 rounded-3xl' : '')
                            )}
                            style={{ color: textStyle.color }}
                        />
                        
                        <div className="flex justify-center gap-2">
                            {['#ffffff', '#000000', '#ef4444', '#10b981', '#f59e0b', '#a855f7'].map(c => (
                                <button 
                                    key={c} 
                                    className={cn("w-8 h-8 rounded-full border-2 transition-transform hover:scale-110", textStyle.color === c ? 'border-white scale-110' : 'border-transparent')}
                                    style={{ backgroundColor: c }}
                                    onClick={() => setTextStyle({...textStyle, color: c})}
                                />
                            ))}
                        </div>

                        <Button className="rounded-full px-12 h-12 font-black uppercase text-xs tracking-widest shadow-xl bg-white text-black hover:bg-white/90" onClick={() => setIsTextToolActive(false)}>Done</Button>
                    </div>
                </div>
            )}

            {isMusicToolActive && (
                <div className="absolute inset-0 z-[200] bg-black/95 flex flex-col p-6 animate-in slide-in-from-bottom-full duration-500 backdrop-blur-none">
                    <div className="flex justify-between items-center mb-6">
                        <div>
                            <h3 className="text-2xl font-headline font-bold text-white">Search Music</h3>
                            <p className="text-[8px] font-bold uppercase tracking-widest text-white/40">Find a song for your status</p>
                        </div>
                        <Button variant="ghost" size="icon" className="text-white h-10 w-10 bg-white/10 rounded-full" onClick={() => setIsMusicToolActive(false)}><X className="h-5 w-5"/></Button>
                    </div>
                    <SongSearch theme="dark" onSongSelect={(song) => { setSelectedSong(song); setIsMusicToolActive(false); }} />
                    {selectedSong && (
                        <div className="mt-6 p-4 bg-white/5 rounded-2xl border border-white/10 flex items-center gap-3 animate-in zoom-in-95">
                            <Avatar className="h-12 w-12 rounded-full">
                                <AvatarImage src={selectedSong.cover} />
                            </Avatar>
                            <div className="flex-1 min-w-0">
                                <p className="font-bold text-white text-sm truncate">{selectedSong.title}</p>
                                <p className="text-xs text-white/60 truncate">{selectedSong.artist}</p>
                            </div>
                            <Button variant="ghost" size="icon" className="text-white/40 h-8 w-8 rounded-full" onClick={() => setSelectedSong(null)}><X className="h-4 w-4"/></Button>
                        </div>
                    )}
                </div>
            )}

            {isStickerToolActive && (
                <div className="absolute inset-0 z-[200] bg-black/95 flex flex-col animate-in slide-in-from-bottom-full duration-500 backdrop-blur-none">
                    <div className="flex justify-between items-center p-6 border-b border-white/10">
                        <h3 className="text-2xl font-headline font-bold text-white">Choose Emojis</h3>
                        <Button variant="ghost" size="icon" className="text-white h-10 w-10 bg-white/10 rounded-full" onClick={() => setIsStickerToolActive(false)}><X className="h-5 w-5"/></Button>
                    </div>
                    <div className="flex-1 overflow-hidden">
                        <EmojiPicker 
                            onEmojiClick={addSticker} 
                            width="100%" 
                            height="100%" 
                            theme={'dark' as any}
                            searchPlaceHolder="Search emojis..."
                        />
                    </div>
                </div>
            )}

            {isMentionToolActive && (
                <div className="absolute inset-0 z-[200] bg-black/95 flex flex-col p-6 animate-in slide-in-from-bottom-full duration-500 backdrop-blur-none">
                    <div className="flex justify-between items-center mb-6">
                        <h3 className="text-2xl font-headline font-bold text-white">Tag a Friend</h3>
                        <Button variant="ghost" size="icon" className="text-white h-10 w-10 bg-white/10 rounded-full" onClick={() => setIsMentionToolActive(false)}><X className="h-5 w-5"/></Button>
                    </div>
                    <div className="relative">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" />
                        <Input 
                            placeholder="Search by username..." 
                            value={mentionSearch} 
                            onChange={e => handleMentionSearch(e.target.value)}
                            className="pl-10 h-14 rounded-2xl bg-white/10 border-white/20 text-white font-bold focus-visible:ring-primary/40 shadow-inner"
                            autoFocus
                        />
                    </div>
                    <ScrollArea className="flex-1 mt-6">
                        <div className="space-y-2">
                            {searchedUsers.map(u => (
                                <div 
                                    key={u.id} 
                                    className="flex items-center gap-4 p-4 rounded-2xl bg-white/5 hover:bg-white/10 cursor-pointer transition-all group"
                                    onClick={() => addMention(u)}
                                >
                                    <Avatar className="h-10 w-10 border border-white/10">
                                        <AvatarImage src={u.avatarUrl} />
                                        <AvatarFallback>{u.username.substring(0,1).toUpperCase()}</AvatarFallback>
                                    </Avatar>
                                    <div className="flex-1 min-w-0">
                                        <p className="font-bold text-white text-sm truncate">@{u.username}</p>
                                        <p className="text-[8px] text-white/40 font-bold uppercase tracking-widest truncate">{u.displayName}</p>
                                    </div>
                                    <Plus className="h-4 w-4 text-primary opacity-0 group-hover:opacity-100 transition-opacity" />
                                </div>
                            ))}
                        </div>
                    </ScrollArea>
                </div>
            )}

            {isCloseFriendsPickerOpen && (
                <div className="absolute inset-0 z-[300] bg-black/95 p-6 flex flex-col animate-in fade-in zoom-in-95 duration-500 backdrop-blur-none">
                    <div className="flex justify-between items-center mb-8 border-b border-white/10 pb-4">
                        <div>
                            <h3 className="text-3xl font-headline font-bold text-white flex items-center gap-2">
                                <Star className="h-8 w-8 text-green-500 fill-current" />
                                Close Friends
                            </h3>
                            <p className="text-[8px] font-bold uppercase tracking-widest text-white/40">Private Status Access</p>
                        </div>
                        <Button variant="ghost" size="icon" className="text-white h-10 w-10 bg-white/10 rounded-full" onClick={() => setIsCloseFriendsPickerOpen(false)}><X className="h-5 w-5"/></Button>
                    </div>

                    <ScrollArea className="flex-1">
                        {isLoadingFollowers ? (
                            <div className="flex justify-center py-10"><Loader2 className="h-8 w-8 animate-spin text-green-500" /></div>
                        ) : followers.length > 0 ? (
                            <div className="space-y-2">
                                {followers.map(f => {
                                    const isSelected = user?.closeFriendIds?.includes(f.id);
                                    return (
                                        <button 
                                            key={f.id} 
                                            className="w-full flex items-center gap-4 p-4 rounded-2xl bg-white/5 border border-white/5 hover:border-green-500/40 transition-all cursor-pointer group text-left"
                                            onClick={() => handleToggleCF(f.id)}
                                        >
                                            <Avatar className="h-10 w-10 border border-white/10">
                                                <AvatarImage src={f.avatarUrl} />
                                                <AvatarFallback>{f.username.substring(0,1).toUpperCase()}</AvatarFallback>
                                            </Avatar>
                                            <div className="flex-1 min-w-0">
                                                <p className="font-bold text-white text-sm truncate">@{f.username}</p>
                                                <p className="text-[8px] text-white/40 font-bold uppercase tracking-widest truncate">{f.displayName}</p>
                                            </div>
                                            <div className={cn(
                                                "w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all",
                                                isSelected ? "bg-green-500 border-green-500 text-white" : "border-white/20 text-transparent"
                                            )}>
                                                <Check className="h-3 w-3" />
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="text-center py-20 text-white/20 italic bg-white/5 rounded-3xl border-2 border-dashed border-white/10">
                                <p className="text-sm px-10">You can only add friends who follow you back to your Close Friends.</p>
                            </div>
                        )}
                    </ScrollArea>

                    <div className="pt-6 border-t border-white/10">
                        <Button 
                            onClick={() => {
                                setIsCloseFriendsPickerOpen(false);
                                handlePublish('close-friends');
                            }} 
                            className="w-full rounded-2xl h-14 bg-green-500 hover:bg-green-600 text-white font-black uppercase tracking-widest text-xs shadow-lg transition-all active:scale-95"
                        >
                            Save Changes
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}