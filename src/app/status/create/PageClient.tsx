'use client';

import { useState, useEffect, useRef, ChangeEvent, useCallback, useMemo } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { useRouter } from 'next/navigation';
import { db } from '@/lib/firebase';
import {
  collection,
  addDoc,
  serverTimestamp,
  Timestamp,
  query,
  where,
  getDocs,
  limit,
  doc,
  updateDoc,
  arrayUnion,
  arrayRemove,
} from 'firebase/firestore';
import type { Song, User, TextOverlayStyle } from '@/types';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ScrollArea } from '@/components/ui/scroll-area';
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
  RotateCw,
  RotateCcw,
  Maximize2,
  Minimize2,
  LayoutGrid,
  Volume2,
  VolumeX,
  SlidersHorizontal,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Video as VideoIcon,
  Trash2,
  SwitchCamera,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import dynamic from 'next/dynamic';
import { cn } from '@/lib/utils';
import type { EmojiClickData } from 'emoji-picker-react';
import SongSearch from '@/components/status/SongSearch';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { STATUS_MEDIA_FILTERS, getStatusMediaFilterClass } from '@/lib/statusFilters';

const EmojiPicker = dynamic(() => import('emoji-picker-react'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[340px] flex items-center justify-center bg-zinc-950">
      <Loader2 className="h-5 w-5 animate-spin text-white/60" />
    </div>
  ),
});

interface StudioMediaItem {
  id: string;
  file: File;
  previewUrl: string;
  mediaType: 'image' | 'video';
}

interface TextBackdropPreset {
  id: 'none' | 'translucent' | 'solid';
  label: string;
}

const TEXT_BACKDROP_PRESETS: TextBackdropPreset[] = [
  { id: 'none', label: 'Clean' },
  { id: 'translucent', label: 'Glass' },
  { id: 'solid', label: 'Solid' },
];

const TEXT_COLOR_SWATCHES = [
  '#ffffff',
  '#09090b',
  '#fb7185',
  '#f59e0b',
  '#34d399',
  '#38bdf8',
  '#c084fc',
  '#fde047',
];

const GRADIENT_BACKGROUNDS = [
  {
    id: 'obsidian',
    label: 'Obsidian',
    className: 'bg-gradient-to-br from-zinc-800 via-zinc-950 to-black',
    swatch: 'linear-gradient(135deg, #3f3f46 0%, #09090b 100%)',
  },
  {
    id: 'sunset',
    label: 'Sunset',
    className: 'bg-gradient-to-br from-rose-500 via-orange-500 to-amber-500',
    swatch: 'linear-gradient(135deg, #f43f5e 0%, #f97316 55%, #f59e0b 100%)',
  },
  {
    id: 'ocean',
    label: 'Ocean',
    className: 'bg-gradient-to-br from-cyan-500 via-blue-600 to-indigo-800',
    swatch: 'linear-gradient(135deg, #06b6d4 0%, #2563eb 55%, #3730a3 100%)',
  },
  {
    id: 'aurora',
    label: 'Aurora',
    className: 'bg-gradient-to-br from-emerald-400 via-teal-600 to-slate-900',
    swatch: 'linear-gradient(135deg, #34d399 0%, #0d9488 55%, #0f172a 100%)',
  },
  {
    id: 'plum',
    label: 'Dusk',
    className: 'bg-gradient-to-br from-fuchsia-600 via-purple-700 to-zinc-950',
    swatch: 'linear-gradient(135deg, #c026d3 0%, #7e22ce 55%, #09090b 100%)',
  },
  {
    id: 'paper',
    label: 'Cream',
    className: 'bg-gradient-to-br from-amber-100 via-rose-100 to-stone-200',
    swatch: 'linear-gradient(135deg, #fef3c7 0%, #ffe4e6 55%, #e7e5e4 100%)',
  },
];

type CollageLayout = 'single' | '2-v' | '2-h' | '3-t' | '4-g';

const MAX_MEDIA_ITEMS = 4;
const MAX_UPLOAD_BYTES = 85 * 1024 * 1024; // 85MB safety limit per media file

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto === Object.prototype || proto === null) {
      const cleaned: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (v !== undefined) {
          cleaned[k] = stripUndefinedDeep(v);
        }
      }
      return cleaned as T;
    }
  }
  return value;
}

function getDefaultLayoutForCount(count: number): CollageLayout {
  if (count <= 1) return 'single';
  if (count === 2) return '2-v';
  if (count === 3) return '3-t';
  return '4-g';
}

export default function CreateStatusPage() {
  const { user, addNotification } = useAuth();
  const { showIsland } = useDynamicIsland();
  const { toast } = useToast();
  const router = useRouter();

  const [mediaItems, setMediaItems] = useState<StudioMediaItem[]>([]);
  const [collageLayout, setCollageLayout] = useState<CollageLayout>('single');
  const [mediaFilter, setMediaFilter] = useState<string>('none');
  const [mediaFit, setMediaFit] = useState<'cover' | 'contain'>('cover');
  const [isAudioMuted, setIsAudioMuted] = useState<boolean>(false);

  const mediaInputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const canvasRef = useRef<HTMLDivElement>(null);

  // Live Camera Studio states & refs
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [cameraMode, setCameraMode] = useState<'photo' | 'video'>('photo');
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'requesting' | 'ready' | 'denied' | 'unavailable'>('idle');
  const [cameraErrorMessage, setCameraErrorMessage] = useState('');
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const shouldSaveRecordingRef = useRef(false);

  const [noteContent, setNoteContent] = useState('');
  const [backgroundStyle, setBackgroundStyle] = useState<string>(GRADIENT_BACKGROUNDS[0].className);
  const [selectedSong, setSelectedSong] = useState<Song | null>(null);

  // Active editor tools
  const [isTextToolActive, setIsTextToolActive] = useState(false);
  const [isMusicToolActive, setIsMusicToolActive] = useState(false);
  const [isStickerToolActive, setIsStickerToolActive] = useState(false);
  const [isMentionToolActive, setIsMentionToolActive] = useState(false);
  const [isFilterStripOpen, setIsFilterStripOpen] = useState(false);
  const [isLayoutDrawerOpen, setIsLayoutDrawerOpen] = useState(false);
  const [isBackdropStripOpen, setIsBackdropStripOpen] = useState(false);
  const [isCloseFriendsPickerOpen, setIsCloseFriendsPickerOpen] = useState(false);

  // Selection state (for touch-friendly delete/edit controls)
  const [selectedOverlay, setSelectedOverlay] = useState<{
    type: 'text' | 'sticker' | 'mention';
    id?: string;
  } | null>(null);

  // Canvas transformation states
  const [mediaTransform, setMediaTransform] = useState({ scale: 1, rotation: 0, x: 0, y: 0 });
  const [textTransform, setTextTransform] = useState({ scale: 1, rotation: 0 });
  const [stickers, setStickers] = useState<
    { id: string; emoji: string; position: { x: number; y: number }; scale: number; rotation: number }[]
  >([]);
  const [mentions, setMentions] = useState<
    { id: string; userId: string; username: string; position: { x: number; y: number }; scale: number; rotation: number }[]
  >([]);

  const [initialDist, setInitialDist] = useState<number | null>(null);
  const [initialAngle, setInitialAngle] = useState<number | null>(null);

  const [mentionSearch, setMentionSearch] = useState('');
  const [searchedUsers, setSearchedUsers] = useState<User[]>([]);
  const [followers, setFollowers] = useState<User[]>([]);
  const [cfSearchQuery, setCfSearchQuery] = useState('');
  const [isLoadingFollowers, setIsLoadingFollowers] = useState(false);
  const [localCloseFriendIds, setLocalCloseFriendIds] = useState<string[]>([]);

  // Smooth delta drag tracking
  const [isDragging, setIsDragging] = useState<{
    type: 'text' | 'sticker' | 'mention' | 'media';
    id?: string;
  } | null>(null);
  const dragOriginRef = useRef<{
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const [textPosition, setTextPosition] = useState({ x: 50, y: 42 });
  const [textStyle, setTextStyle] = useState<TextOverlayStyle>({
    font: 'sans',
    alignment: 'center',
    background: 'none',
    color: '#ffffff',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState('');
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; time: number; isEdge: boolean } | null>(null);
  const [swipeBackOffset, setSwipeBackOffset] = useState(0);
  const [isSwipingBack, setIsSwipingBack] = useState(false);

  // Sync optimistic close friends list with user profile
  useEffect(() => {
    setLocalCloseFriendIds(user?.closeFriendIds || []);
  }, [user?.closeFriendIds]);

  const stopCameraStream = useCallback(() => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore stop errors on teardown
      }
    }
    mediaRecorderRef.current = null;
    setIsRecordingVideo(false);
    setRecordingSeconds(0);

    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
    }
  }, []);

  // Revoke any dangling object URLs & camera streams on unmount
  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      shouldSaveRecordingRef.current = false;
      stopCameraStream();
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, [stopCameraStream]);

  const hasVideo = useMemo(
    () => mediaItems.some((item) => item.mediaType === 'video'),
    [mediaItems]
  );

  const hasAnyTransformChange = useMemo(() => {
    return (
      mediaTransform.scale !== 1 ||
      mediaTransform.rotation !== 0 ||
      mediaTransform.x !== 0 ||
      mediaTransform.y !== 0 ||
      mediaFilter !== 'none' ||
      mediaFit !== 'cover'
    );
  }, [mediaTransform, mediaFilter, mediaFit]);

  const handleCloseStatus = useCallback(() => {
    shouldSaveRecordingRef.current = false;
    stopCameraStream();
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (typeof window !== 'undefined') {
      const histIdx =
        window.history.state && typeof window.history.state.idx === 'number'
          ? window.history.state.idx
          : 0;
      const sameOriginReferrer =
        Boolean(document.referrer) &&
        document.referrer.startsWith(window.location.origin);

      if (histIdx > 0 || sameOriginReferrer) {
        router.back();
        // Guarantee exit if iframe/Next router history doesn't leave /status/create
        setTimeout(() => {
          if (window.location.pathname.includes('/status/create')) {
            router.replace('/');
          }
        }, 180);
        return;
      }
    }
    router.replace('/');
  }, [router, stopCameraStream]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isCameraOpen) {
        shouldSaveRecordingRef.current = false;
        stopCameraStream();
        setIsCameraOpen(false);
      } else if (isCloseFriendsPickerOpen) setIsCloseFriendsPickerOpen(false);
      else if (isMentionToolActive) setIsMentionToolActive(false);
      else if (isStickerToolActive) setIsStickerToolActive(false);
      else if (isMusicToolActive) setIsMusicToolActive(false);
      else if (isTextToolActive) setIsTextToolActive(false);
      else if (isFilterStripOpen) setIsFilterStripOpen(false);
      else if (isLayoutDrawerOpen) setIsLayoutDrawerOpen(false);
      else if (isBackdropStripOpen) setIsBackdropStripOpen(false);
      else handleCloseStatus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isCameraOpen,
    stopCameraStream,
    isCloseFriendsPickerOpen,
    isMentionToolActive,
    isStickerToolActive,
    isMusicToolActive,
    isTextToolActive,
    isFilterStripOpen,
    isLayoutDrawerOpen,
    isBackdropStripOpen,
    handleCloseStatus,
  ]);

  const getDist = (
    t1: { clientX: number; clientY: number },
    t2: { clientX: number; clientY: number }
  ) => Math.sqrt((t1.clientX - t2.clientX) ** 2 + (t1.clientY - t2.clientY) ** 2);

  const getAngle = (
    t1: { clientX: number; clientY: number },
    t2: { clientX: number; clientY: number }
  ) => (Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX) * 180) / Math.PI;

  // Song audio preview lifecycle
  useEffect(() => {
    if (selectedSong?.previewUrl) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      const audio = new Audio(selectedSong.previewUrl);
      audio.loop = true;
      audio.volume = 0.55;
      audio.muted = isAudioMuted;
      audio.play().catch(() => {
        // Fallback if browser blocks unmuted autoplay
      });
      previewAudioRef.current = audio;

      return () => {
        audio.pause();
      };
    } else {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
    }
  }, [selectedSong]);

  useEffect(() => {
    if (previewAudioRef.current) {
      previewAudioRef.current.muted = isAudioMuted;
      if (!isAudioMuted && previewAudioRef.current.paused) {
        previewAudioRef.current.play().catch(() => {});
      }
    }
  }, [isAudioMuted]);

  const appendSelectedFiles = (rawFiles: File[]) => {
    if (rawFiles.length === 0) return;

    const validFiles: File[] = [];
    for (const file of rawFiles) {
      const isImage = file.type.startsWith('image/');
      const isVideo = file.type.startsWith('video/');
      if (!isImage && !isVideo) {
        toast({
          title: 'Unsupported file',
          description: `"${file.name}" is not a photo or video.`,
          variant: 'destructive',
        });
        continue;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        toast({
          title: 'File too large',
          description: `"${file.name}" exceeds the 85MB limit.`,
          variant: 'destructive',
        });
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) return;

    setMediaItems((prev) => {
      const remainingSlots = MAX_MEDIA_ITEMS - prev.length;
      const filesToAdd =
        remainingSlots > 0 ? validFiles.slice(0, remainingSlots) : validFiles.slice(0, MAX_MEDIA_ITEMS);

      // If already full (4 items), replace cleanly; otherwise append up to 4!
      const shouldReplaceAll = remainingSlots <= 0;
      if (shouldReplaceAll) {
        prev.forEach((item) => {
          URL.revokeObjectURL(item.previewUrl);
          objectUrlsRef.current.delete(item.previewUrl);
        });
      }

      const newItems: StudioMediaItem[] = filesToAdd.map((file) => {
        const previewUrl = URL.createObjectURL(file);
        objectUrlsRef.current.add(previewUrl);
        return {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          previewUrl,
          mediaType: file.type.startsWith('video/') ? 'video' : 'image',
        };
      });

      const nextList = shouldReplaceAll ? newItems : [...prev, ...newItems];
      setCollageLayout((currentLayout) => {
        if (nextList.length <= 1) return 'single';
        if (currentLayout === 'single' || nextList.length !== prev.length) {
          return getDefaultLayoutForCount(nextList.length);
        }
        return currentLayout;
      });

      if (nextList.length === 1) {
        setMediaTransform({ scale: 1, rotation: 0, x: 0, y: 0 });
      }
      return nextList;
    });

    setIsBackdropStripOpen(false);
  };

  const handleMediaSelect = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      appendSelectedFiles(Array.from(e.target.files));
    }
    e.target.value = '';
  };

  const handleRemoveMediaItem = (id: string) => {
    setMediaItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        objectUrlsRef.current.delete(target.previewUrl);
      }
      const next = prev.filter((item) => item.id !== id);
      setCollageLayout(getDefaultLayoutForCount(next.length));
      if (next.length === 0) {
        setMediaFilter('none');
        setMediaFit('cover');
        setIsFilterStripOpen(false);
        setIsLayoutDrawerOpen(false);
      }
      if (next.length <= 1) {
        setMediaTransform({ scale: 1, rotation: 0, x: 0, y: 0 });
      }
      return next;
    });
  };

  const handleResetCanvasAdjustments = () => {
    setMediaTransform({ scale: 1, rotation: 0, x: 0, y: 0 });
    setMediaFilter('none');
    setMediaFit('cover');
  };

  const startCameraStream = useCallback(
    async (facing: 'environment' | 'user', mode: 'photo' | 'video') => {
      shouldSaveRecordingRef.current = false;
      stopCameraStream();
      setCameraStatus('requesting');
      setCameraErrorMessage('');

      try {
        if (typeof window !== 'undefined') {
          const isNative = Boolean((window as any).Capacitor?.isNativePlatform?.());
          if (isNative) {
            try {
              const { Camera: NativeCamera } = await import('@capacitor/camera');
              const perm = await NativeCamera.requestPermissions({ permissions: ['camera'] });
              if (perm.camera === 'denied') {
                setCameraStatus('denied');
                setCameraErrorMessage('Camera permission was denied in device settings.');
                return;
              }
            } catch {
              // Continue to standard getUserMedia fallback
            }
          }
        }

        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
          setCameraStatus('unavailable');
          setCameraErrorMessage('Live camera capture is unavailable in this browser or context.');
          return;
        }

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facing },
              width: { ideal: 1080 },
              height: { ideal: 1920 },
            },
            audio: mode === 'video',
          });
        } catch (err: any) {
          if (
            err?.name === 'OverconstrainedError' ||
            err?.name === 'ConstraintNotSatisfiedError' ||
            mode === 'video'
          ) {
            try {
              stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: facing } },
                audio: false,
              });
            } catch {
              stream = await navigator.mediaDevices.getUserMedia({
                video: true,
                audio: false,
              });
            }
          } else {
            throw err;
          }
        }

        cameraStreamRef.current = stream;
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          cameraVideoRef.current.play().catch(() => {});
        }
        setCameraStatus('ready');
      } catch (err: any) {
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
          let permState = '';
          try {
            const status = await navigator.permissions?.query?.({ name: 'camera' as PermissionName });
            permState = status?.state || '';
          } catch {
            // Safari / some webviews do not support querying camera permission state
          }
          setCameraStatus('denied');
          setCameraErrorMessage(
            permState === 'denied'
              ? 'Camera permission is currently blocked in your browser. Tap the lock or settings icon in the address bar, set Camera to Allow, then tap Allow Camera.'
              : 'Allow camera permission when your browser prompts you, or check site camera permissions in browser settings.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraStatus('unavailable');
          setCameraErrorMessage('No camera hardware was detected on this device.');
        } else {
          setCameraStatus('unavailable');
          setCameraErrorMessage(err?.message || 'Could not start camera.');
        }
      }
    },
    [stopCameraStream]
  );

  useEffect(() => {
    if (isCameraOpen && cameraStatus === 'ready' && cameraVideoRef.current && cameraStreamRef.current) {
      if (cameraVideoRef.current.srcObject !== cameraStreamRef.current) {
        cameraVideoRef.current.srcObject = cameraStreamRef.current;
      }
      cameraVideoRef.current.play().catch(() => {});
    }
  }, [isCameraOpen, cameraStatus]);

  const handleOpenCamera = () => {
    setIsCameraOpen(true);
    void startCameraStream(cameraFacing, cameraMode);
  };

  const handleCloseCamera = () => {
    shouldSaveRecordingRef.current = false;
    stopCameraStream();
    setIsCameraOpen(false);
  };

  const handleFlipCamera = () => {
    if (isRecordingVideo) return;
    const nextFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    setCameraFacing(nextFacing);
    void startCameraStream(nextFacing, cameraMode);
  };

  const handleSwitchCameraMode = (nextMode: 'photo' | 'video') => {
    if (isRecordingVideo || nextMode === cameraMode) return;
    setCameraMode(nextMode);
    void startCameraStream(cameraFacing, nextMode);
  };

  const handleCapturePhoto = () => {
    const videoEl = cameraVideoRef.current;
    if (!videoEl || cameraStatus !== 'ready') return;

    const width = videoEl.videoWidth || 1080;
    const height = videoEl.videoHeight || 1920;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (cameraFacing === 'user') {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(videoEl, 0, 0, width, height);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          toast({ title: 'Capture failed', variant: 'destructive' });
          return;
        }
        const file = new File([blob], `status-photo-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        appendSelectedFiles([file]);
        handleCloseCamera();
      },
      'image/jpeg',
      0.92
    );
  };

  const stopVideoRecording = useCallback(() => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    shouldSaveRecordingRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  const handleToggleVideoRecording = () => {
    if (isRecordingVideo) {
      stopVideoRecording();
      return;
    }
    const stream = cameraStreamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') {
      toast({
        title: 'Video recording unavailable',
        description: 'Your browser does not support in-browser video recording.',
        variant: 'destructive',
      });
      return;
    }

    const candidates = [
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported(type)) || '';
    recordedChunksRef.current = [];
    shouldSaveRecordingRef.current = false;

    try {
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };
      recorder.onstop = () => {
        if (!shouldSaveRecordingRef.current) return;
        const resolvedType = recorder.mimeType || mimeType || 'video/webm';
        const ext = resolvedType.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(recordedChunksRef.current, { type: resolvedType });
        if (blob.size > 0) {
          const file = new File([blob], `status-video-${Date.now()}.${ext}`, {
            type: resolvedType,
          });
          appendSelectedFiles([file]);
        }
        shouldSaveRecordingRef.current = false;
        stopCameraStream();
        setIsCameraOpen(false);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecordingVideo(true);
      setRecordingSeconds(0);

      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          const next = prev + 1;
          if (next >= 60) {
            stopVideoRecording();
          }
          return next;
        });
      }, 1000);
    } catch {
      toast({
        title: 'Could not start recording',
        variant: 'destructive',
      });
    }
  };

  const handleMentionSearch = async (queryStr: string) => {
    setMentionSearch(queryStr);
    const trimmed = queryStr.trim().toLowerCase();
    if (trimmed.length < 1) {
      setSearchedUsers([]);
      return;
    }
    try {
      const q = query(
        collection(db, 'users'),
        where('username', '>=', trimmed),
        where('username', '<=', trimmed + '\uf8ff'),
        limit(8)
      );
      const snap = await getDocs(q);
      setSearchedUsers(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as User))
          .filter((u) => u.id !== user?.id)
      );
    } catch {
      setSearchedUsers([]);
    }
  };

  const addMention = (targetUser: User) => {
    const newMention = {
      id: Math.random().toString(36).substring(2, 9),
      userId: targetUser.id,
      username: targetUser.username,
      position: { x: 50, y: 28 },
      scale: 1,
      rotation: 0,
    };
    setMentions((prev) => [...prev, newMention]);
    setSelectedOverlay({ type: 'mention', id: newMention.id });
    setIsMentionToolActive(false);
    setMentionSearch('');
    setSearchedUsers([]);
  };

  const addSticker = (emojiData: EmojiClickData) => {
    const newSticker = {
      id: Math.random().toString(36).substring(2, 9),
      emoji: emojiData.emoji,
      position: { x: 50, y: 66 },
      scale: 1,
      rotation: 0,
    };
    setStickers((prev) => [...prev, newSticker]);
    setSelectedOverlay({ type: 'sticker', id: newSticker.id });
    setIsStickerToolActive(false);
  };

  const handleToggleCF = async (friendId: string) => {
    if (!user || !db) return;
    const isAdding = !localCloseFriendIds.includes(friendId);
    setLocalCloseFriendIds((prev) =>
      isAdding ? [...prev, friendId] : prev.filter((id) => id !== friendId)
    );
    try {
      await updateDoc(doc(db, 'users', user.id), {
        closeFriendIds: isAdding ? arrayUnion(friendId) : arrayRemove(friendId),
      });
    } catch {
      // Revert optimistic toggle on failure
      setLocalCloseFriendIds((prev) =>
        isAdding ? prev.filter((id) => id !== friendId) : [...prev, friendId]
      );
      toast({
        title: 'Error',
        description: 'Could not update close friends list.',
        variant: 'destructive',
      });
    }
  };

  const uploadFileToCloudinary = async (file: File): Promise<string> => {
    const resourceType = file.type.startsWith('video/') ? 'video' : 'image';
    return uploadToCloudinary(file, resourceType);
  };

  const handlePublish = async (visibility: 'public' | 'close-friends') => {
    if (!user) return;
    if (mediaItems.length === 0 && !noteContent.trim() && !selectedSong && stickers.length === 0) {
      toast({
        title: 'Nothing to share yet',
        description: 'Add a photo, video, text, or song first.',
      });
      return;
    }

    setIsSubmitting(true);
    setUploadProgressText(mediaItems.length > 0 ? `Uploading 0/${mediaItems.length}...` : 'Posting...');

    try {
      const uploadedImages: { url: string; mediaType: 'image' | 'video' }[] = [];
      for (let i = 0; i < mediaItems.length; i++) {
        setUploadProgressText(`Uploading ${i + 1}/${mediaItems.length}...`);
        const item = mediaItems[i];
        const url = await uploadFileToCloudinary(item.file);
        uploadedImages.push({
          url,
          mediaType: item.mediaType,
        });
      }

      setUploadProgressText('Publishing...');

      const expiryTime = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
      const effectiveLayout: CollageLayout =
        uploadedImages.length <= 1 ? 'single' : collageLayout === 'single' ? getDefaultLayoutForCount(uploadedImages.length) : collageLayout;

      const statusData: Record<string, any> = {
        authorId: user.id,
        authorInfo: {
          id: user.id,
          username: user.username,
          displayName: user.displayName || user.username,
          avatarUrl: user.avatarUrl || '',
        },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        status: 'published',
        expiresAt: expiryTime,
        isHidden: false,
        visibility,
        mentions: mentions.map((m) => ({
          userId: m.userId,
          username: m.username,
          position: m.position,
          scale: m.scale,
          rotation: m.rotation,
        })),
        stickers: stickers.map((s) => ({
          emoji: s.emoji,
          position: s.position,
          scale: s.scale,
          rotation: s.rotation,
        })),
        collageLayout: effectiveLayout,
      };

      if (uploadedImages.length > 0) {
        statusData.images = uploadedImages;
        if (mediaFilter !== 'none') {
          statusData.mediaFilter = mediaFilter;
        }
        statusData.mediaFit = mediaFit;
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
        statusData.note = noteContent.trim() || (selectedSong ? `${selectedSong.title}` : 'Posted');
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
        statusData.songMeta = stripUndefinedDeep({
          id: selectedSong.id,
          title: selectedSong.title,
          artist: selectedSong.artist,
          cover: selectedSong.cover,
          previewUrl: selectedSong.previewUrl || null,
          source: selectedSong.source,
          youtubeVideoId: selectedSong.youtubeVideoId,
          durationSec: selectedSong.durationSec ?? 30,
        });
      }

      await addDoc(collection(db, 'statusUpdates'), stripUndefinedDeep(statusData));

      mentions.forEach((mention) => {
        addNotification({
          userId: mention.userId,
          type: 'mention',
          message: `tagged you in their status.`,
          link: `/?status=${user.id}`,
          actor: {
            id: user.id,
            username: user.username,
            displayName: user.displayName,
            avatarUrl: user.avatarUrl,
          },
        }).catch(() => {});
      });

      showIsland({ title: 'Status posted', type: 'success', image: user.avatarUrl });
      router.push('/');
    } catch (error) {
      toast({
        title: 'Post Failed',
        description: error instanceof Error ? error.message : 'Could not publish your status.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
      setUploadProgressText('');
    }
  };

  const openCloseFriendsPicker = async () => {
    if (!user) return;
    setIsLoadingFollowers(true);
    setCfSearchQuery('');
    setIsCloseFriendsPickerOpen(true);
    try {
      const followersQuery = query(
        collection(db, 'users'),
        where('followingIds', 'array-contains', user.id),
        limit(200)
      );
      const snap = await getDocs(followersQuery);
      setFollowers(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as User))
          .filter((u) => u.id !== user.id)
      );
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoadingFollowers(false);
    }
  };

  const filteredFollowers = useMemo(() => {
    const q = cfSearchQuery.trim().toLowerCase();
    if (!q) return followers;
    return followers.filter(
      (f) =>
        f.username?.toLowerCase().includes(q) ||
        f.displayName?.toLowerCase().includes(q)
    );
  }, [followers, cfSearchQuery]);

  const startDrag = (
    type: 'text' | 'sticker' | 'mention' | 'media',
    clientX: number,
    clientY: number,
    id?: string
  ) => {
    setIsDragging({ type, id });
    if (type !== 'media') {
      setSelectedOverlay({ type, id });
    } else {
      setSelectedOverlay(null);
    }

    let originX = 0;
    let originY = 0;
    if (type === 'text') {
      originX = textPosition.x;
      originY = textPosition.y;
    } else if (type === 'sticker' && id) {
      const st = stickers.find((s) => s.id === id);
      if (st) {
        originX = st.position.x;
        originY = st.position.y;
      }
    } else if (type === 'mention' && id) {
      const mt = mentions.find((m) => m.id === id);
      if (mt) {
        originX = mt.position.x;
        originY = mt.position.y;
      }
    } else if (type === 'media') {
      originX = mediaTransform.x;
      originY = mediaTransform.y;
    }

    dragOriginRef.current = {
      startClientX: clientX,
      startClientY: clientY,
      originX,
      originY,
      moved: false,
    };
  };

  const handleCanvasDrag = (e: React.MouseEvent | React.TouchEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect() || (e.currentTarget as HTMLElement).getBoundingClientRect();

    if ('touches' in e && e.touches.length === 2 && initialDist !== null && initialAngle !== null) {
      const currentDist = getDist(e.touches[0], e.touches[1]);
      const currentAngle = getAngle(e.touches[0], e.touches[1]);

      const scaleDelta = currentDist / initialDist;
      const rotationDelta = currentAngle - initialAngle;

      if (isDragging?.type === 'text') {
        setTextTransform((prev) => ({
          scale: Math.max(0.5, Math.min(4, prev.scale * scaleDelta)),
          rotation: prev.rotation + rotationDelta,
        }));
      } else if (isDragging?.type === 'sticker') {
        setStickers((prev) =>
          prev.map((s) =>
            s.id === isDragging.id
              ? {
                  ...s,
                  scale: Math.max(0.5, Math.min(4, s.scale * scaleDelta)),
                  rotation: s.rotation + rotationDelta,
                }
              : s
          )
        );
      } else if (isDragging?.type === 'mention') {
        setMentions((prev) =>
          prev.map((m) =>
            m.id === isDragging.id
              ? {
                  ...m,
                  scale: Math.max(0.5, Math.min(4, m.scale * scaleDelta)),
                  rotation: m.rotation + rotationDelta,
                }
              : m
          )
        );
      } else if (mediaItems.length === 1 && collageLayout === 'single') {
        setMediaTransform((prev) => ({
          ...prev,
          scale: Math.max(0.35, Math.min(5, prev.scale * scaleDelta)),
          rotation: prev.rotation + rotationDelta,
        }));
      }

      setInitialDist(currentDist);
      setInitialAngle(currentAngle);
      return;
    }

    if (!isDragging || !dragOriginRef.current) return;

    let clientX: number;
    let clientY: number;
    if ('touches' in e) {
      if (e.touches.length === 0) return;
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = (e as React.MouseEvent).clientX;
      clientY = (e as React.MouseEvent).clientY;
    }

    const dx = clientX - dragOriginRef.current.startClientX;
    const dy = clientY - dragOriginRef.current.startClientY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      dragOriginRef.current.moved = true;
    }

    if (isDragging.type === 'media' && collageLayout === 'single') {
      setMediaTransform((prev) => ({
        ...prev,
        x: dragOriginRef.current!.originX + dx,
        y: dragOriginRef.current!.originY + dy,
      }));
      return;
    }

    const pctDx = (dx / Math.max(1, rect.width)) * 100;
    const pctDy = (dy / Math.max(1, rect.height)) * 100;
    const boundedX = Math.max(6, Math.min(94, dragOriginRef.current.originX + pctDx));
    const boundedY = Math.max(6, Math.min(94, dragOriginRef.current.originY + pctDy));

    if (isDragging.type === 'text') {
      setTextPosition({ x: boundedX, y: boundedY });
    } else if (isDragging.type === 'sticker') {
      setStickers((prev) =>
        prev.map((s) => (s.id === isDragging.id ? { ...s, position: { x: boundedX, y: boundedY } } : s))
      );
    } else if (isDragging.type === 'mention') {
      setMentions((prev) =>
        prev.map((m) => (m.id === isDragging.id ? { ...m, position: { x: boundedX, y: boundedY } } : m))
      );
    }
  };

  const endDrag = () => {
    setIsDragging(null);
    setInitialDist(null);
    setInitialAngle(null);
    dragOriginRef.current = null;
  };

  const activeFilterClass = getStatusMediaFilterClass(mediaFilter);

  const renderMediaCanvas = () => {
    if (mediaItems.length === 0) return null;

    const gridStyles: Record<CollageLayout, string> = {
      single: 'grid-cols-1 h-full',
      '2-v': 'grid-cols-2 h-full',
      '2-h': 'grid-rows-2 h-full',
      '3-t': 'grid-cols-2 grid-rows-2 h-full',
      '4-g': 'grid-cols-2 grid-rows-2 h-full',
    };

    const maxVisible =
      collageLayout === 'single' ? 1 : collageLayout === '2-v' || collageLayout === '2-h' ? 2 : collageLayout === '3-t' ? 3 : 4;
    const visibleItems = mediaItems.slice(0, maxVisible);
    const firstItem = visibleItems[0];

    return (
      <div className="relative w-full h-full overflow-hidden bg-zinc-950">
        {/* Ambient blurred aura behind Fit mode or scaled-down single frames */}
        {firstItem && (mediaFit === 'contain' || mediaTransform.scale < 1 || mediaTransform.rotation % 180 !== 0) && (
          <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-55 scale-110 blur-3xl">
            {firstItem.mediaType === 'video' ? (
              <video
                src={firstItem.previewUrl}
                muted
                playsInline
                autoPlay
                loop
                className="w-full h-full object-cover"
              />
            ) : (
              <img
                src={firstItem.previewUrl}
                alt=""
                draggable={false}
                className="w-full h-full object-cover"
              />
            )}
            <div className="absolute inset-0 bg-black/35" />
          </div>
        )}

        <div className={cn('relative grid w-full h-full gap-1 bg-transparent transform-gpu', gridStyles[collageLayout])}>
          {visibleItems.map((item, i) => (
            <div
              key={item.id}
              className={cn(
                'relative overflow-hidden',
                collageLayout === '3-t' && i === 0 && 'col-span-2 row-span-1',
                collageLayout === 'single' ? 'h-full' : 'bg-black/40'
              )}
              style={
                collageLayout === 'single'
                  ? {
                      transform: `translate(${mediaTransform.x}px, ${mediaTransform.y}px) scale(${mediaTransform.scale}) rotate(${mediaTransform.rotation}deg)`,
                    }
                  : undefined
              }
            >
              {item.mediaType === 'video' ? (
                <video
                  key={item.previewUrl}
                  src={item.previewUrl}
                  autoPlay
                  loop
                  muted={isAudioMuted}
                  playsInline
                  className={cn(
                    'w-full h-full pointer-events-none select-none',
                    collageLayout === 'single' && mediaFit === 'contain' ? 'object-contain' : 'object-cover',
                    activeFilterClass
                  )}
                />
              ) : (
                <img
                  src={item.previewUrl}
                  alt=""
                  draggable={false}
                  className={cn(
                    'w-full h-full pointer-events-none select-none',
                    collageLayout === 'single' && mediaFit === 'contain' ? 'object-contain' : 'object-cover',
                    activeFilterClass
                  )}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const hasAnyModalOpen =
    isCameraOpen ||
    isTextToolActive ||
    isMusicToolActive ||
    isStickerToolActive ||
    isMentionToolActive ||
    isCloseFriendsPickerOpen;

  const cycleTextAlignment = () => {
    const order: Array<'left' | 'center' | 'right'> = ['left', 'center', 'right'];
    const idx = order.indexOf(textStyle.alignment);
    setTextStyle((prev) => ({ ...prev, alignment: order[(idx + 1) % order.length] }));
  };

  const AlignmentIcon =
    textStyle.alignment === 'left'
      ? AlignLeft
      : textStyle.alignment === 'right'
      ? AlignRight
      : AlignCenter;

  return (
    <div
      className={cn(
        'fixed inset-0 h-[100dvh] w-full z-[1000] bg-black flex flex-col overflow-hidden animate-in fade-in duration-500 font-sans select-none',
        !isSwipingBack && 'transition-transform duration-200 ease-out'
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
            isEdge: touch.clientX <= 44,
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
          swipeStartRef.current.isEdge || (!hasAnyModalOpen && mediaItems.length === 0 && !isDragging);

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
      {/* Interactive Stage */}
      <div
        className={cn(
          'absolute inset-0 z-0 transition-colors duration-500 transform-gpu overflow-hidden flex items-center justify-center',
          mediaItems.length > 0 ? 'bg-zinc-950' : backgroundStyle
        )}
        onMouseMove={handleCanvasDrag}
        onMouseUp={endDrag}
        onTouchMove={(e) => {
          if (isSwipingBack) return;
          if (isDragging && e.cancelable) e.preventDefault();
          handleCanvasDrag(e);
        }}
        onTouchEnd={endDrag}
        onClick={() => setSelectedOverlay(null)}
      >
        <div
          ref={canvasRef}
          className={cn(
            'relative aspect-[9/16] h-full max-h-screen max-w-full overflow-hidden shadow-2xl transform-gpu',
            mediaItems.length > 0 ? 'bg-zinc-950' : backgroundStyle
          )}
          onWheel={(e) => {
            if (mediaItems.length === 1 && collageLayout === 'single') {
              const delta = e.deltaY > 0 ? -0.08 : 0.08;
              setMediaTransform((prev) => ({
                ...prev,
                scale: Math.max(0.35, Math.min(5, Number((prev.scale + delta).toFixed(2)))),
              }));
            }
          }}
          onMouseDown={(e) => {
            if (!isDragging && mediaItems.length > 0 && collageLayout === 'single') {
              startDrag('media', e.clientX, e.clientY);
            }
          }}
          onTouchStart={(e) => {
            if (e.touches.length === 2) {
              setInitialDist(getDist(e.touches[0], e.touches[1]));
              setInitialAngle(getAngle(e.touches[0], e.touches[1]));
            } else if (!isDragging && e.touches[0].clientX > 44 && mediaItems.length > 0 && collageLayout === 'single') {
              startDrag('media', e.touches[0].clientX, e.touches[0].clientY);
            }
          }}
        >
          {renderMediaCanvas()}

          {/* Empty state subtle prompt inside story frame when creating a fresh status */}
          {mediaItems.length === 0 && !noteContent && stickers.length === 0 && mentions.length === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center pointer-events-none">
              <div className="w-16 h-16 rounded-3xl bg-white/10 backdrop-blur-xl border border-white/20 flex items-center justify-center mb-4 shadow-xl">
                <LucideImageIcon className="h-7 w-7 text-white/85" />
              </div>
              <p className="text-white font-semibold text-base tracking-tight">
                Tap Gallery or Camera to add photo & video
              </p>
              <p className="text-white/60 text-xs mt-1.5 max-w-[240px]">
                Or tap Text to craft a gradient story note with music, stickers, and tags.
              </p>
            </div>
          )}

          {/* Subtle top & bottom gradient scrims for guaranteed control contrast */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/55 via-black/20 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />

          {/* Canvas Overlays Layer */}
          <div className="absolute inset-0 pointer-events-none">
            {noteContent && (
              <div
                className={cn(
                  'absolute min-w-[140px] max-w-[84%] cursor-grab active:cursor-grabbing pointer-events-auto group/text rounded-2xl',
                  selectedOverlay?.type === 'text' && 'ring-1 ring-white/45'
                )}
                style={{
                  left: `${textPosition.x}%`,
                  top: `${textPosition.y}%`,
                  transform: `translate(-50%, -50%) scale(${textTransform.scale}) rotate(${textTransform.rotation}deg)`,
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!dragOriginRef.current?.moved) {
                    setIsTextToolActive(true);
                  }
                }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  startDrag('text', e.clientX, e.clientY);
                }}
                onTouchStart={(e) => {
                  e.stopPropagation();
                  if (e.touches.length === 1) {
                    startDrag('text', e.touches[0].clientX, e.touches[0].clientY);
                  }
                  if (e.touches.length === 2) {
                    setInitialDist(getDist(e.touches[0], e.touches[1]));
                    setInitialAngle(getAngle(e.touches[0], e.touches[1]));
                    setIsDragging({ type: 'text' });
                  }
                }}
              >
                <p
                  className={cn(
                    'text-2xl font-bold px-3 py-2 leading-tight whitespace-pre-line break-words',
                    textStyle.font === 'serif'
                      ? 'font-serif'
                      : textStyle.font === 'mono'
                      ? 'font-mono'
                      : 'font-sans',
                    textStyle.background === 'solid'
                      ? 'bg-black/90 px-4 py-2.5 rounded-2xl shadow-xl'
                      : textStyle.background === 'translucent'
                      ? 'bg-black/50 backdrop-blur-md border border-white/15 px-4 py-2.5 rounded-2xl shadow-lg'
                      : ''
                  )}
                  style={{
                    textAlign: textStyle.alignment,
                    textShadow: textStyle.background === 'none' ? '0 2px 12px rgba(0,0,0,0.85)' : 'none',
                    color: textStyle.color,
                  }}
                >
                  {noteContent}
                </p>
              </div>
            )}

            {stickers.map((s) => {
              const isSelected = selectedOverlay?.type === 'sticker' && selectedOverlay.id === s.id;
              return (
                <div
                  key={s.id}
                  className="absolute text-5xl select-none pointer-events-auto cursor-grab active:cursor-grabbing group/sticker"
                  style={{
                    left: `${s.position.x}%`,
                    top: `${s.position.y}%`,
                    transform: `translate(-50%, -50%) scale(${s.scale}) rotate(${s.rotation}deg)`,
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedOverlay({ type: 'sticker', id: s.id });
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    startDrag('sticker', e.clientX, e.clientY, s.id);
                  }}
                  onTouchStart={(e) => {
                    e.stopPropagation();
                    if (e.touches.length === 1) {
                      startDrag('sticker', e.touches[0].clientX, e.touches[0].clientY, s.id);
                    }
                    if (e.touches.length === 2) {
                      setInitialDist(getDist(e.touches[0], e.touches[1]));
                      setInitialAngle(getAngle(e.touches[0], e.touches[1]));
                      setIsDragging({ type: 'sticker', id: s.id });
                    }
                  }}
                >
                  <div className={cn('relative rounded-2xl p-1', isSelected && 'ring-1 ring-white/50 bg-white/10')}>
                    {s.emoji}
                    <button
                      type="button"
                      aria-label="Remove sticker"
                      className={cn(
                        'absolute -top-2 -right-2 h-5 w-5 rounded-full bg-black/80 text-white border border-white/25 flex items-center justify-center shadow-lg transition-opacity',
                        isSelected ? 'opacity-100' : 'opacity-0 group-hover/sticker:opacity-100'
                      )}
                      onClick={(e) => {
                        e.stopPropagation();
                        setStickers((prev) => prev.filter((st) => st.id !== s.id));
                        setSelectedOverlay(null);
                      }}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}

            {mentions.map((m) => {
              const isSelected = selectedOverlay?.type === 'mention' && selectedOverlay.id === m.id;
              return (
                <div
                  key={m.id}
                  className={cn(
                    'absolute bg-white/20 backdrop-blur-xl px-3.5 py-1.5 rounded-full border border-white/30 text-white font-bold text-sm shadow-xl pointer-events-auto cursor-grab active:cursor-grabbing group/mention',
                    isSelected && 'ring-2 ring-white/70'
                  )}
                  style={{
                    left: `${m.position.x}%`,
                    top: `${m.position.y}%`,
                    transform: `translate(-50%, -50%) scale(${m.scale}) rotate(${m.rotation}deg)`,
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedOverlay({ type: 'mention', id: m.id });
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    startDrag('mention', e.clientX, e.clientY, m.id);
                  }}
                  onTouchStart={(e) => {
                    e.stopPropagation();
                    if (e.touches.length === 1) {
                      startDrag('mention', e.touches[0].clientX, e.touches[0].clientY, m.id);
                    }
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
                      type="button"
                      aria-label="Remove mention"
                      className={cn(
                        'absolute -top-2.5 -right-2.5 h-5 w-5 rounded-full bg-black/80 text-white border border-white/25 flex items-center justify-center shadow-lg transition-opacity',
                        isSelected ? 'opacity-100' : 'opacity-0 group-hover/mention:opacity-100'
                      )}
                      onClick={(e) => {
                        e.stopPropagation();
                        setMentions((prev) => prev.filter((mt) => mt.id !== m.id));
                        setSelectedOverlay(null);
                      }}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Top Liquid Glass Bar */}
      <div
        className="relative z-[100] px-4 pt-[max(1rem,env(safe-area-inset-top))] flex items-center justify-between gap-2 pointer-events-none"
        onTouchStart={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleCloseStatus();
          }}
          aria-label="Close Status Studio"
          className="pointer-events-auto h-8 w-8 rounded-full bg-black/45 hover:bg-black/65 text-white border border-white/15 backdrop-blur-2xl flex items-center justify-center shadow-lg transition-transform active:scale-90 shrink-0"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Center Dynamic Pill: Selected Music Track or Subtle Mode Pill */}
        <div className="flex-1 flex justify-center min-w-0">
          {selectedSong ? (
            <div className="pointer-events-auto flex items-center gap-2 max-w-[240px] pl-1.5 pr-2 py-1 rounded-full bg-black/50 backdrop-blur-2xl border border-white/20 shadow-lg">
              <button
                type="button"
                onClick={() => setIsMusicToolActive(true)}
                className="flex items-center gap-2 min-w-0 text-left"
              >
                <div className="relative h-6 w-6 rounded-full overflow-hidden shrink-0 border border-white/25">
                  <img
                    src={selectedSong.cover}
                    alt={selectedSong.title}
                    className={cn(
                      'w-full h-full object-cover',
                      !isAudioMuted && 'animate-[spin_6s_linear_infinite]'
                    )}
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-white truncate leading-tight">
                    {selectedSong.title}
                  </p>
                  <p className="text-[10px] text-white/65 truncate leading-tight">
                    {selectedSong.artist}
                  </p>
                </div>
              </button>
              <button
                type="button"
                aria-label="Remove music"
                onClick={() => setSelectedSong(null)}
                className="h-5 w-5 rounded-full bg-white/10 hover:bg-white/20 text-white/80 flex items-center justify-center shrink-0"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <div className="px-3 py-1 rounded-full bg-black/35 backdrop-blur-xl border border-white/15 text-[11px] font-semibold text-white/85 tracking-wide">
              {mediaItems.length > 0
                ? hasVideo
                  ? mediaItems.length > 1
                    ? `Story Mix · ${mediaItems.length}/4`
                    : 'Video Story'
                  : mediaItems.length > 1
                  ? `Collage · ${mediaItems.length}/4`
                  : 'Photo Story'
                : 'Text Story'}
            </div>
          )}
        </div>

        {/* Right Quick Utility Pills: Mute & Reset */}
        <div className="flex items-center gap-1.5 pointer-events-auto shrink-0">
          {(hasVideo || selectedSong) && (
            <button
              type="button"
              onClick={() => setIsAudioMuted((prev) => !prev)}
              aria-label={isAudioMuted ? 'Unmute audio' : 'Mute audio'}
              className="h-8 w-8 rounded-full bg-black/45 hover:bg-black/65 text-white border border-white/15 backdrop-blur-2xl flex items-center justify-center shadow-lg transition-transform active:scale-90"
            >
              {isAudioMuted ? <VolumeX className="h-4 w-4 text-white/75" /> : <Volume2 className="h-4 w-4" />}
            </button>
          )}
          {mediaItems.length > 0 && hasAnyTransformChange && (
            <button
              type="button"
              onClick={handleResetCanvasAdjustments}
              aria-label="Reset photo adjustments"
              title="Reset frame"
              className="h-8 px-2.5 rounded-full bg-black/45 hover:bg-black/65 text-white border border-white/15 backdrop-blur-2xl flex items-center gap-1.5 text-xs font-semibold shadow-lg transition-transform active:scale-90"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Right-Side Liquid Glass Tool Rail */}
      <div className="absolute right-3.5 top-1/2 -translate-y-1/2 z-[100] flex items-center gap-2 pointer-events-none">
        {/* Pop-out Collage Layout Picker */}
        {isLayoutDrawerOpen && mediaItems.length > 1 && (
          <div className="pointer-events-auto flex flex-col gap-1.5 p-1.5 rounded-3xl bg-black/60 backdrop-blur-2xl border border-white/15 shadow-2xl animate-in slide-in-from-right-3 duration-200">
            {(
              [
                { id: '2-v', label: 'Split V', preview: <div className="flex gap-0.5 w-4 h-4"><div className="w-1/2 bg-current rounded-[1px]" /><div className="w-1/2 bg-current/45 rounded-[1px]" /></div> },
                { id: '2-h', label: 'Split H', preview: <div className="flex flex-col gap-0.5 w-4 h-4"><div className="h-1/2 bg-current rounded-[1px]" /><div className="h-1/2 bg-current/45 rounded-[1px]" /></div> },
                { id: '3-t', label: '3 Frame', preview: <div className="grid grid-cols-2 grid-rows-2 gap-0.5 w-4 h-4"><div className="col-span-2 bg-current rounded-[1px]" /><div className="bg-current/45 rounded-[1px]" /><div className="bg-current/45 rounded-[1px]" /></div> },
                { id: '4-g', label: '4 Grid', preview: <LayoutGrid className="h-4 w-4" /> },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.label}
                onClick={() => {
                  setCollageLayout(opt.id);
                  setIsLayoutDrawerOpen(false);
                }}
                className={cn(
                  'h-11 w-11 rounded-2xl flex items-center justify-center transition-all',
                  collageLayout === opt.id
                    ? 'bg-white text-black shadow-md'
                    : 'text-white/75 hover:bg-white/15'
                )}
              >
                {opt.preview}
              </button>
            ))}
          </div>
        )}

        <div className="pointer-events-auto flex flex-col gap-1 p-1.5 rounded-[26px] bg-black/45 backdrop-blur-2xl border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
          <button
            type="button"
            onClick={() => setIsTextToolActive(true)}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 w-12 h-12 rounded-2xl transition-all active:scale-95',
              noteContent || isTextToolActive ? 'bg-white text-black shadow-sm' : 'text-white hover:bg-white/10'
            )}
          >
            <Type className="h-4 w-4" />
            <span className="text-[10px] font-semibold leading-none">Text</span>
          </button>

          <button
            type="button"
            onClick={() => setIsStickerToolActive(true)}
            className="flex flex-col items-center justify-center gap-0.5 w-12 h-12 text-white rounded-2xl transition-all active:scale-95 hover:bg-white/10"
          >
            <Smile className="h-4 w-4" />
            <span className="text-[10px] font-semibold leading-none">Emoji</span>
          </button>

          <button
            type="button"
            onClick={() => setIsMusicToolActive(true)}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 w-12 h-12 rounded-2xl transition-all active:scale-95',
              selectedSong ? 'bg-white text-black shadow-sm' : 'text-white hover:bg-white/10'
            )}
          >
            <Music className="h-4 w-4" />
            <span className="text-[10px] font-semibold leading-none">Music</span>
          </button>

          <button
            type="button"
            onClick={() => setIsMentionToolActive(true)}
            className={cn(
              'flex flex-col items-center justify-center gap-0.5 w-12 h-12 rounded-2xl transition-all active:scale-95',
              mentions.length > 0 ? 'bg-white/20 text-white' : 'text-white hover:bg-white/10'
            )}
          >
            <AtSign className="h-4 w-4" />
            <span className="text-[10px] font-semibold leading-none">Tag</span>
          </button>

          <div className="h-px bg-white/15 mx-2 my-0.5" />

          {mediaItems.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setIsFilterStripOpen((prev) => !prev);
                  setIsLayoutDrawerOpen(false);
                }}
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 w-12 h-12 rounded-2xl transition-all active:scale-95',
                  isFilterStripOpen || mediaFilter !== 'none'
                    ? 'bg-white text-black shadow-sm'
                    : 'text-white hover:bg-white/10'
                )}
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span className="text-[10px] font-semibold leading-none">Filter</span>
              </button>

              {collageLayout === 'single' && (
                <>
                  <button
                    type="button"
                    onClick={() => setMediaFit((prev) => (prev === 'cover' ? 'contain' : 'cover'))}
                    className={cn(
                      'flex flex-col items-center justify-center gap-0.5 w-12 h-12 rounded-2xl transition-all active:scale-95',
                      mediaFit === 'contain' ? 'bg-white/20 text-white' : 'text-white hover:bg-white/10'
                    )}
                  >
                    {mediaFit === 'cover' ? (
                      <Minimize2 className="h-4 w-4" />
                    ) : (
                      <Maximize2 className="h-4 w-4" />
                    )}
                    <span className="text-[10px] font-semibold leading-none">
                      {mediaFit === 'cover' ? 'Fit' : 'Fill'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setMediaTransform((prev) => ({ ...prev, rotation: (prev.rotation + 90) % 360 }))
                    }
                    className="flex flex-col items-center justify-center gap-0.5 w-12 h-12 text-white rounded-2xl transition-all active:scale-95 hover:bg-white/10"
                  >
                    <RotateCw className="h-4 w-4" />
                    <span className="text-[10px] font-semibold leading-none">Turn</span>
                  </button>
                </>
              )}

              {mediaItems.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsLayoutDrawerOpen((prev) => !prev);
                    setIsFilterStripOpen(false);
                  }}
                  className={cn(
                    'flex flex-col items-center justify-center gap-0.5 w-12 h-12 rounded-2xl transition-all active:scale-95',
                    isLayoutDrawerOpen ? 'bg-white text-black shadow-sm' : 'text-white hover:bg-white/10'
                  )}
                >
                  <LayoutGrid className="h-4 w-4" />
                  <span className="text-[10px] font-semibold leading-none">Grid</span>
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => setIsBackdropStripOpen((prev) => !prev)}
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 w-12 h-12 rounded-2xl transition-all active:scale-95',
                isBackdropStripOpen ? 'bg-white text-black shadow-sm' : 'text-white hover:bg-white/10'
              )}
            >
              <Palette className="h-4 w-4" />
              <span className="text-[10px] font-semibold leading-none">Color</span>
            </button>
          )}
        </div>
      </div>

      {/* Bottom Floating Strips (Filter Strip OR Backdrop Picker OR Media Frame Tray) */}
      <div className="mt-auto relative z-[100] px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] flex flex-col gap-3 pointer-events-none">
        {/* Filter Strip */}
        {mediaItems.length > 0 && isFilterStripOpen && (
          <div className="pointer-events-auto mx-auto max-w-full flex items-center gap-2 overflow-x-auto scrollbar-none px-3 py-2 rounded-3xl bg-black/55 backdrop-blur-2xl border border-white/15 shadow-2xl animate-in slide-in-from-bottom-3 duration-200">
            {STATUS_MEDIA_FILTERS.map((filter) => {
              const isSelected = mediaFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setMediaFilter(filter.id)}
                  className={cn(
                    'flex flex-col items-center gap-1 px-2 py-1 rounded-2xl shrink-0 transition-all',
                    isSelected ? 'bg-white/20 ring-1 ring-white/50' : 'hover:bg-white/10 opacity-85'
                  )}
                >
                  <div
                    className="h-9 w-9 rounded-xl border border-white/25 shadow-inner"
                    style={{ background: filter.swatchStyle }}
                  />
                  <span className="text-[10px] font-semibold text-white whitespace-nowrap">
                    {filter.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Gradient Backdrop Strip (Text Story Mode) */}
        {mediaItems.length === 0 && isBackdropStripOpen && (
          <div className="pointer-events-auto mx-auto max-w-full flex items-center gap-2 overflow-x-auto scrollbar-none px-3 py-2 rounded-3xl bg-black/55 backdrop-blur-2xl border border-white/15 shadow-2xl animate-in slide-in-from-bottom-3 duration-200">
            {GRADIENT_BACKGROUNDS.map((bg) => {
              const isSelected = backgroundStyle === bg.className;
              return (
                <button
                  key={bg.id}
                  type="button"
                  onClick={() => setBackgroundStyle(bg.className)}
                  className={cn(
                    'flex flex-col items-center gap-1 px-2 py-1 rounded-2xl shrink-0 transition-all',
                    isSelected ? 'bg-white/20 ring-1 ring-white/50' : 'hover:bg-white/10 opacity-85'
                  )}
                >
                  <div
                    className="h-8 w-8 rounded-full border border-white/30 shadow-inner"
                    style={{ background: bg.swatch }}
                  />
                  <span className="text-[10px] font-semibold text-white whitespace-nowrap">
                    {bg.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Compact Media Frame Tray (add/remove up to 4 photos/videos for collage) */}
        {mediaItems.length > 0 && !isFilterStripOpen && (
          <div className="pointer-events-auto mx-auto flex items-center gap-2 px-2.5 py-1.5 rounded-2xl bg-black/45 backdrop-blur-2xl border border-white/15 shadow-xl">
            {mediaItems.map((item, idx) => (
              <div
                key={item.id}
                className="relative h-11 w-9 rounded-xl overflow-hidden border border-white/25 bg-zinc-900 shrink-0"
              >
                {item.mediaType === 'video' ? (
                  <>
                    <video
                      src={item.previewUrl}
                      muted
                      playsInline
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-0.5 left-0.5 h-3.5 w-3.5 rounded bg-black/70 flex items-center justify-center">
                      <VideoIcon className="h-2.5 w-2.5 text-white" />
                    </span>
                  </>
                ) : (
                  <img
                    src={item.previewUrl}
                    alt={`Frame ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                )}
                <button
                  type="button"
                  aria-label={`Remove media ${idx + 1}`}
                  onClick={() => handleRemoveMediaItem(item.id)}
                  className="absolute top-0.5 right-0.5 h-4 w-4 rounded-full bg-black/80 text-white flex items-center justify-center hover:bg-red-500 transition-colors"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            ))}
            {mediaItems.length < MAX_MEDIA_ITEMS && (
              <button
                type="button"
                onClick={() => mediaInputRef.current?.click()}
                aria-label="Add more photos or videos"
                className="h-11 w-9 rounded-xl border border-dashed border-white/30 bg-white/5 hover:bg-white/15 text-white/85 flex items-center justify-center transition-colors shrink-0"
              >
                <Plus className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {/* Main Bottom Action Dock */}
        <div
          className="flex items-center justify-between gap-2"
          onTouchStart={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={() => mediaInputRef.current?.click()}
              aria-label="Choose photos or videos from gallery"
              title="Gallery"
              className="h-11 w-11 rounded-full bg-black/45 hover:bg-black/65 text-white border border-white/15 backdrop-blur-2xl flex items-center justify-center shadow-lg transition-transform active:scale-90"
            >
              <LucideImageIcon className="h-4 w-4" />
            </button>
            <input
              type="file"
              ref={mediaInputRef}
              className="hidden"
              accept="image/*,video/*"
              multiple
              onChange={handleMediaSelect}
            />

            <button
              type="button"
              onClick={handleOpenCamera}
              aria-label="Open live camera"
              title="Camera"
              className="h-11 w-11 rounded-full bg-black/45 hover:bg-black/65 text-white border border-white/15 backdrop-blur-2xl flex items-center justify-center shadow-lg transition-transform active:scale-90"
            >
              <Camera className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-2 pointer-events-auto">
            <Button
              type="button"
              onClick={openCloseFriendsPicker}
              disabled={isSubmitting}
              className="h-12 rounded-full px-4 bg-black/45 hover:bg-black/65 text-white border border-white/15 backdrop-blur-2xl font-semibold text-xs gap-2 shadow-lg transition-transform active:scale-95"
            >
              <Star className="h-4 w-4 text-emerald-400 fill-current" />
              <span>Friends</span>
              {localCloseFriendIds.length > 0 && (
                <span className="text-[11px] text-emerald-300 font-bold">
                  {localCloseFriendIds.length}
                </span>
              )}
            </Button>

            <Button
              type="button"
              onClick={() => handlePublish('public')}
              disabled={isSubmitting}
              className="h-12 min-w-[126px] px-5 rounded-full bg-white hover:bg-zinc-100 text-zinc-950 font-bold text-xs gap-2 shadow-[0_8px_28px_rgba(255,255,255,0.22)] transition-transform active:scale-95 border-none"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{uploadProgressText || 'Posting...'}</span>
                </>
              ) : (
                <>
                  <span>Share Story</span>
                  <SendHorizontal className="h-4 w-4" />
                </>
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Text Editor Overlay */}
      {isTextToolActive && (
        <div className="absolute inset-0 z-[200] bg-black/85 backdrop-blur-2xl flex flex-col justify-between p-6 animate-in fade-in duration-200">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 bg-white/10 border border-white/15 rounded-full p-1">
              {(['sans', 'serif', 'mono'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  className={cn(
                    'px-3.5 py-1.5 rounded-full font-semibold capitalize text-xs transition-all',
                    textStyle.font === f ? 'bg-white text-black shadow-sm' : 'text-white/80 hover:text-white'
                  )}
                  onClick={() => setTextStyle((prev) => ({ ...prev, font: f }))}
                >
                  {f}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Cycle text alignment"
                onClick={cycleTextAlignment}
                className="h-10 w-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-colors"
              >
                <AlignmentIcon className="h-4 w-4" />
              </button>

              <button
                type="button"
                aria-label="Cycle text backdrop"
                onClick={() => {
                  const order: Array<'none' | 'translucent' | 'solid'> = ['none', 'translucent', 'solid'];
                  const next = order[(order.indexOf(textStyle.background) + 1) % order.length];
                  setTextStyle((prev) => ({ ...prev, background: next }));
                }}
                className={cn(
                  'h-10 px-3.5 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition-all',
                  textStyle.background !== 'none'
                    ? 'bg-white text-black border-white'
                    : 'bg-white/10 border-white/15 text-white'
                )}
              >
                <Palette className="h-3.5 w-3.5" />
                <span>
                  {TEXT_BACKDROP_PRESETS.find((p) => p.id === textStyle.background)?.label || 'Clean'}
                </span>
              </button>

              <Button
                type="button"
                onClick={() => setIsTextToolActive(false)}
                className="h-10 px-5 rounded-full bg-white text-black hover:bg-zinc-200 font-bold text-xs"
              >
                Done
              </Button>
            </div>
          </div>

          <div className="w-full max-w-xl mx-auto my-auto flex flex-col items-center">
            <Textarea
              autoFocus
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Write something..."
              style={{ color: textStyle.color, textAlign: textStyle.alignment }}
              className={cn(
                'w-full bg-transparent border-0 text-3xl md:text-4xl font-bold focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 min-h-[180px] shadow-none resize-none placeholder:text-white/35',
                textStyle.font === 'serif' ? 'font-serif' : textStyle.font === 'mono' ? 'font-mono' : 'font-sans',
                textStyle.background === 'solid'
                  ? 'bg-black px-6 py-4 rounded-3xl'
                  : textStyle.background === 'translucent'
                  ? 'bg-black/55 backdrop-blur-md border border-white/15 px-6 py-4 rounded-3xl'
                  : ''
              )}
            />
          </div>

          <div className="flex items-center justify-between max-w-md w-full mx-auto gap-3">
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-1">
              {TEXT_COLOR_SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Color ${c}`}
                  className={cn(
                    'w-8 h-8 rounded-full border-2 shrink-0 transition-transform hover:scale-110',
                    textStyle.color === c ? 'border-white scale-110 shadow-lg' : 'border-white/25'
                  )}
                  style={{ backgroundColor: c }}
                  onClick={() => setTextStyle((prev) => ({ ...prev, color: c }))}
                />
              ))}
            </div>
            {noteContent && (
              <button
                type="button"
                aria-label="Clear text"
                onClick={() => {
                  setNoteContent('');
                  setIsTextToolActive(false);
                }}
                className="h-9 w-9 rounded-full bg-white/10 hover:bg-red-500/30 text-white/75 hover:text-white flex items-center justify-center shrink-0 transition-colors"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Live In-App Camera Viewfinder */}
      {isCameraOpen && (
        <div
          className="absolute inset-0 z-[350] bg-black flex flex-col justify-between overflow-hidden animate-in fade-in duration-200"
          onTouchStart={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {/* Camera Stream Stage */}
          <div className="absolute inset-0 bg-zinc-950 flex items-center justify-center">
            <video
              ref={cameraVideoRef}
              autoPlay
              playsInline
              muted
              className={cn(
                'w-full h-full object-cover',
                cameraFacing === 'user' && 'scale-x-[-1]',
                cameraStatus !== 'ready' && 'opacity-0'
              )}
            />

            {cameraStatus === 'requesting' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                <Loader2 className="h-8 w-8 animate-spin text-white" />
                <p className="text-sm font-medium text-white/80">Requesting camera access...</p>
              </div>
            )}

            {(cameraStatus === 'denied' || cameraStatus === 'unavailable') && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 p-8 text-center bg-zinc-950/95">
                <div className="h-14 w-14 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center">
                  <ShieldCheck className="h-7 w-7 text-white/85" />
                </div>
                <div className="space-y-1.5 max-w-xs">
                  <h3 className="text-lg font-bold text-white">
                    {cameraStatus === 'denied' ? 'Camera Permission Required' : 'Camera Unavailable'}
                  </h3>
                  <p className="text-xs text-white/65 leading-relaxed">{cameraErrorMessage}</p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <Button
                    type="button"
                    onClick={() => void startCameraStream(cameraFacing, cameraMode)}
                    className="h-10 px-5 rounded-full bg-white text-black hover:bg-zinc-200 font-semibold text-xs"
                  >
                    Allow Camera
                  </Button>
                  <label className="h-10 px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center justify-center cursor-pointer border border-white/15">
                    Device Camera
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        handleMediaSelect(e);
                        handleCloseCamera();
                      }}
                    />
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={handleCloseCamera}
                    className="h-10 px-4 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Camera Top Bar */}
          <div className="relative z-10 px-4 pt-4 flex items-center justify-between">
            <button
              type="button"
              onClick={handleCloseCamera}
              aria-label="Close Camera"
              className="h-8 w-8 rounded-full bg-black/50 hover:bg-black/70 text-white border border-white/15 backdrop-blur-2xl flex items-center justify-center shadow-lg transition-transform active:scale-90"
            >
              <X className="h-4 w-4" />
            </button>

            {isRecordingVideo ? (
              <div className="px-3 py-1 rounded-full bg-red-600/90 text-white text-xs font-bold flex items-center gap-2 shadow-lg">
                <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                <span>
                  00:{String(recordingSeconds).padStart(2, '0')} / 01:00
                </span>
              </div>
            ) : (
              <div className="px-3 py-1 rounded-full bg-black/45 backdrop-blur-xl border border-white/15 text-[11px] font-semibold text-white/90">
                {cameraMode === 'photo' ? 'Photo' : 'Video'}
              </div>
            )}

            <button
              type="button"
              onClick={handleFlipCamera}
              disabled={isRecordingVideo || cameraStatus !== 'ready'}
              aria-label="Flip camera"
              className="h-8 w-8 rounded-full bg-black/50 hover:bg-black/70 text-white border border-white/15 backdrop-blur-2xl flex items-center justify-center shadow-lg transition-transform active:scale-90 disabled:opacity-40"
            >
              <SwitchCamera className="h-4 w-4" />
            </button>
          </div>

          {/* Camera Bottom Controls */}
          <div className="relative z-10 pb-8 pt-6 px-6 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex flex-col items-center gap-4">
            <button
              type="button"
              disabled={cameraStatus !== 'ready'}
              onClick={cameraMode === 'photo' ? handleCapturePhoto : handleToggleVideoRecording}
              aria-label={
                cameraMode === 'photo'
                  ? 'Capture photo'
                  : isRecordingVideo
                  ? 'Stop recording video'
                  : 'Start recording video'
              }
              className="h-20 w-20 rounded-full border-4 border-white/90 p-1.5 flex items-center justify-center transition-transform active:scale-90 disabled:opacity-40 shadow-2xl"
            >
              {cameraMode === 'photo' ? (
                <div className="w-full h-full rounded-full bg-white" />
              ) : isRecordingVideo ? (
                <div className="w-8 h-8 rounded-lg bg-red-500 flex items-center justify-center">
                  <Square className="h-4 w-4 text-white fill-current" />
                </div>
              ) : (
                <div className="w-full h-full rounded-full bg-red-500" />
              )}
            </button>

            <div className="flex items-center gap-1 p-1 rounded-full bg-black/50 backdrop-blur-2xl border border-white/15">
              <button
                type="button"
                disabled={isRecordingVideo}
                onClick={() => handleSwitchCameraMode('photo')}
                className={cn(
                  'px-4 py-1.5 rounded-full text-xs font-semibold transition-all',
                  cameraMode === 'photo' ? 'bg-white text-black shadow-sm' : 'text-white/75 hover:text-white'
                )}
              >
                Photo
              </button>
              <button
                type="button"
                disabled={isRecordingVideo}
                onClick={() => handleSwitchCameraMode('video')}
                className={cn(
                  'px-4 py-1.5 rounded-full text-xs font-semibold transition-all',
                  cameraMode === 'video' ? 'bg-white text-black shadow-sm' : 'text-white/75 hover:text-white'
                )}
              >
                Video
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Music Picker Drawer */}
      {isMusicToolActive && (
        <div className="absolute inset-0 z-[200] bg-zinc-950/95 backdrop-blur-2xl flex flex-col p-6 animate-in slide-in-from-bottom-8 duration-300">
          <div className="flex justify-between items-center mb-5">
            <div>
              <h3 className="text-xl font-bold text-white">Add Music</h3>
              <p className="text-xs text-white/55">Search for a track to play with your story</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="text-white h-8 w-8 bg-white/10 hover:bg-white/20 rounded-full"
              onClick={() => setIsMusicToolActive(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <SongSearch
            theme="dark"
            onSongSelect={(song) => {
              setSelectedSong(song);
              setIsMusicToolActive(false);
            }}
          />
          {selectedSong && (
            <div className="mt-5 p-3.5 bg-white/10 rounded-2xl border border-white/15 flex items-center gap-3">
              <Avatar className="h-11 w-11 rounded-full">
                <AvatarImage src={selectedSong.cover} />
                <AvatarFallback>♪</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-white text-sm truncate">{selectedSong.title}</p>
                <p className="text-xs text-white/60 truncate">{selectedSong.artist}</p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="text-white/70 hover:text-white h-8 w-8 rounded-full"
                onClick={() => setSelectedSong(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Emoji Sticker Picker */}
      {isStickerToolActive && (
        <div className="absolute inset-0 z-[200] bg-zinc-950/95 backdrop-blur-2xl flex flex-col animate-in slide-in-from-bottom-8 duration-300">
          <div className="flex justify-between items-center px-6 py-4 border-b border-white/10">
            <h3 className="text-xl font-bold text-white">Stickers & Emojis</h3>
            <Button
              variant="ghost"
              size="icon"
              className="text-white h-8 w-8 bg-white/10 hover:bg-white/20 rounded-full"
              onClick={() => setIsStickerToolActive(false)}
            >
              <X className="h-4 w-4" />
            </Button>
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

      {/* Mention Picker */}
      {isMentionToolActive && (
        <div className="absolute inset-0 z-[200] bg-zinc-950/95 backdrop-blur-2xl flex flex-col p-6 animate-in slide-in-from-bottom-8 duration-300">
          <div className="flex justify-between items-center mb-5">
            <div>
              <h3 className="text-xl font-bold text-white">Tag Someone</h3>
              <p className="text-xs text-white/55">Mention a reader or friend in your story</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="text-white h-8 w-8 bg-white/10 hover:bg-white/20 rounded-full"
              onClick={() => setIsMentionToolActive(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-white/45" />
            <Input
              placeholder="Search by username..."
              value={mentionSearch}
              onChange={(e) => handleMentionSearch(e.target.value)}
              className="pl-11 h-12 rounded-2xl bg-white/10 border-white/20 text-white placeholder:text-white/45 focus-visible:ring-white/30"
              autoFocus
            />
          </div>
          <ScrollArea className="flex-1 mt-5">
            <div className="space-y-2">
              {searchedUsers.length > 0 ? (
                searchedUsers.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    className="w-full flex items-center gap-3.5 p-3 rounded-2xl bg-white/5 hover:bg-white/15 border border-white/10 transition-colors text-left"
                    onClick={() => addMention(u)}
                  >
                    <Avatar className="h-10 w-10 border border-white/15">
                      <AvatarImage src={u.avatarUrl} />
                      <AvatarFallback>{u.username?.substring(0, 1).toUpperCase() || 'U'}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-white text-sm truncate">@{u.username}</p>
                      <p className="text-xs text-white/55 truncate">{u.displayName}</p>
                    </div>
                    <Plus className="h-4 w-4 text-white/75 shrink-0" />
                  </button>
                ))
              ) : mentionSearch.trim().length > 0 ? (
                <p className="text-center text-sm text-white/50 py-10">No matching users found.</p>
              ) : (
                <p className="text-center text-sm text-white/45 py-10">
                  Type a username above to tag someone.
                </p>
              )}
            </div>
          </ScrollArea>
        </div>
      )}

      {/* Close Friends Picker */}
      {isCloseFriendsPickerOpen && (
        <div className="absolute inset-0 z-[300] bg-zinc-950/95 backdrop-blur-2xl p-6 flex flex-col animate-in fade-in duration-200">
          <div className="flex justify-between items-center mb-4">
            <div>
              <h3 className="text-2xl font-bold text-white flex items-center gap-2">
                <Star className="h-6 w-6 text-emerald-400 fill-current" />
                Close Friends
              </h3>
              <p className="text-xs text-white/55">Only selected people can view this status</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="text-white h-8 w-8 bg-white/10 hover:bg-white/20 rounded-full"
              onClick={() => setIsCloseFriendsPickerOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          {followers.length > 0 && (
            <div className="relative mb-4">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/45" />
              <Input
                value={cfSearchQuery}
                onChange={(e) => setCfSearchQuery(e.target.value)}
                placeholder="Filter followers..."
                className="pl-10 h-11 rounded-2xl bg-white/10 border-white/15 text-white placeholder:text-white/45"
              />
            </div>
          )}

          <ScrollArea className="flex-1">
            {isLoadingFollowers ? (
              <div className="flex justify-center py-12">
                <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
              </div>
            ) : filteredFollowers.length > 0 ? (
              <div className="space-y-2 pb-4">
                {filteredFollowers.map((f) => {
                  const isSelected = localCloseFriendIds.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      className={cn(
                        'w-full flex items-center gap-3.5 p-3.5 rounded-2xl border transition-all text-left',
                        isSelected
                          ? 'bg-emerald-500/15 border-emerald-400/40'
                          : 'bg-white/5 border-white/10 hover:bg-white/10'
                      )}
                      onClick={() => handleToggleCF(f.id)}
                    >
                      <Avatar className="h-10 w-10 border border-white/15">
                        <AvatarImage src={f.avatarUrl} />
                        <AvatarFallback>{f.username?.substring(0, 1).toUpperCase() || 'U'}</AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-white text-sm truncate">@{f.username}</p>
                        <p className="text-xs text-white/55 truncate">{f.displayName}</p>
                      </div>
                      <div
                        className={cn(
                          'w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all shrink-0',
                          isSelected
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : 'border-white/25 text-transparent'
                        )}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-16 text-white/50 bg-white/5 rounded-3xl border border-dashed border-white/15 px-6">
                <p className="text-sm">
                  {followers.length === 0
                    ? 'Followers who follow you back can be added to your Close Friends list.'
                    : 'No followers match that search.'}
                </p>
              </div>
            )}
          </ScrollArea>

          <div className="pt-4 border-t border-white/10">
            <Button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setIsCloseFriendsPickerOpen(false);
                handlePublish('close-friends');
              }}
              className="w-full rounded-2xl h-13 bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-sm shadow-lg transition-transform active:scale-95"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                `Share with Close Friends (${localCloseFriendIds.length})`
              )}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}