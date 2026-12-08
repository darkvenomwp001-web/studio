'use client';

import { useState, useRef, useEffect, ChangeEvent } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from '@/components/ui/dialog';
import { Book, Image as ImageIcon, Loader2, Music, Send, X } from 'lucide-react';
import { db } from '@/lib/firebase';
import {
  collection,
  query,
  where,
  getDocs,
  limit,
  addDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import type { Story, Song } from '@/types';
import Image from 'next/image';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import SongSearch from '@/components/status/SongSearch';
import { notifyMentionedUsers } from '@/lib/notifyFollowers';
import { cn } from '@/lib/utils';

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_CHARS = 500;

export default function CreatePostForm() {
  const { user } = useAuth();
  const { showIsland } = useDynamicIsland();
  const { toast } = useToast();

  const [content, setContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [attachedStory, setAttachedStory] = useState<Story | null>(null);
  const [attachedImage, setAttachedImage] = useState<File | null>(null);
  const [attachedImagePreview, setAttachedImagePreview] = useState<string | null>(null);
  const [attachedSong, setAttachedSong] = useState<Song | null>(null);

  const [isStoryModalOpen, setIsStoryModalOpen] = useState(false);
  const [isMusicModalOpen, setIsMusicModalOpen] = useState(false);
  const [storySearchTerm, setStorySearchTerm] = useState('');
  const [storySearchResults, setStorySearchResults] = useState<Story[]>([]);
  const [isSearchingStories, setIsSearchingStories] = useState(false);

  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!attachedImage) {
      setAttachedImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(attachedImage);
    setAttachedImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [attachedImage]);

  const loadUserStories = async (filterTerm = '') => {
    if (!user || !db) return;
    setIsSearchingStories(true);
    try {
      const q = query(
        collection(db, 'stories'),
        where('author.id', '==', user.id),
        where('visibility', '==', 'Public'),
        limit(20)
      );
      const snap = await getDocs(q);
      const all = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Story));
      const clean = filterTerm.trim().toLowerCase();
      setStorySearchResults(
        clean ? all.filter((s) => s.title.toLowerCase().includes(clean)) : all
      );
    } catch {
      setStorySearchResults([]);
    } finally {
      setIsSearchingStories(false);
    }
  };

  if (!user) return null;

  const handleImageSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > MAX_IMAGE_SIZE_BYTES) {
        toast({ title: 'Image exceeds 5MB limit', variant: 'destructive' });
        return;
      }
      setAttachedImage(file);
    }
    e.target.value = '';
  };

  const handleSubmit = async () => {
    if (
      !db ||
      (!content.trim() && !attachedStory && !attachedImage && !attachedSong) ||
      content.length > MAX_CHARS
    ) {
      return;
    }
    setIsSubmitting(true);
    let imageUrl = '';

    if (attachedImage) {
      const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
      const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
      if (!cloudName || !uploadPreset) {
        toast({ title: 'Image uploads are not configured', variant: 'destructive' });
        setIsSubmitting(false);
        return;
      }
      const formData = new FormData();
      formData.append('file', attachedImage);
      formData.append('upload_preset', uploadPreset);
      try {
        const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
          method: 'POST',
          body: formData,
        });
        const data = await res.json();
        imageUrl = data.secure_url || '';
      } catch {
        toast({ title: 'Image upload failed', variant: 'destructive' });
        setIsSubmitting(false);
        return;
      }
    }

    const cleanContent = content.trim();
    const postData: any = {
      author: {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        avatarUrl: user.avatarUrl || '',
      },
      content: cleanContent,
      type: 'original',
      reactionsCount: 0,
      commentsCount: 0,
      repostCount: 0,
      isPinned: false,
      isHidden: false,
      timestamp: serverTimestamp(),
    };

    if (attachedStory) {
      postData.storyId = attachedStory.id;
      postData.storyTitle = attachedStory.title;
      if (attachedStory.coverImageUrl) postData.storyCoverUrl = attachedStory.coverImageUrl;
    }
    if (imageUrl) postData.imageUrl = imageUrl;
    if (attachedSong) {
      postData.songUrl =
        attachedSong.previewUrl || `https://open.spotify.com/track/${attachedSong.id}`;
      postData.songMeta = {
        id: attachedSong.id,
        title: attachedSong.title,
        artist: attachedSong.artist,
        cover: attachedSong.cover,
        previewUrl: attachedSong.previewUrl || null,
      };
    }

    try {
      const createdRef = await addDoc(collection(db, 'feedPosts'), postData);
      if (cleanContent.includes('@')) {
        notifyMentionedUsers({
          text: cleanContent,
          actor: {
            id: user.id,
            username: user.username,
            displayName: user.displayName,
            avatarUrl: user.avatarUrl,
          },
          link: `/threads?postId=${createdRef.id}`,
          contextLabel: 'in a community thread',
        }).catch(() => {});
      }

      setContent('');
      setAttachedStory(null);
      setAttachedImage(null);
      setAttachedSong(null);
      showIsland({
        title: 'Thread published',
        description: 'Your update is now live.',
        type: 'success',
        image: user.avatarUrl,
      });
    } catch {
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({
          path: 'feedPosts',
          operation: 'create',
          requestResourceData: postData,
        } satisfies SecurityRuleContext)
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasAttachment = Boolean(attachedStory || attachedImagePreview || attachedSong);
  const charsRemaining = MAX_CHARS - content.length;

  return (
    <>
      <div
        className="w-full min-w-0 rounded-2xl sm:rounded-3xl border border-border/50 bg-card/75 shadow-xl overflow-hidden"
        style={{
          backdropFilter: 'blur(20px) saturate(150%)',
          WebkitBackdropFilter: 'blur(20px) saturate(150%)',
        }}
      >
        <div className="p-3.5 sm:p-5 space-y-4">
          <div className="flex gap-3 sm:gap-3.5 min-w-0">
            <Avatar className="h-10 w-10 border border-border/60 shrink-0">
              <AvatarImage src={user.avatarUrl} alt={user.displayName} />
              <AvatarFallback>{user.username.substring(0, 1).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <Textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                maxLength={MAX_CHARS + 20}
                placeholder="Share a thought, reading update, or @mention a creator..."
                className="bg-transparent border-0 focus-visible:ring-0 shadow-none resize-none p-0 min-h-[72px] text-sm sm:text-base placeholder:text-muted-foreground/70 w-full"
              />
            </div>
          </div>

          {hasAttachment && (
            <div className="pl-0 sm:pl-[54px] space-y-2.5">
              {attachedImagePreview && (
                <div className="relative w-36 h-36 rounded-2xl overflow-hidden border border-border/50 shadow-sm">
                  <Image src={attachedImagePreview} alt="Preview" fill className="object-cover" />
                  <Button
                    type="button"
                    variant="destructive"
                    size="icon"
                    className="absolute top-1.5 right-1.5 h-7 w-7 rounded-full"
                    onClick={() => setAttachedImage(null)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}

              {attachedStory && (
                <div className="p-2.5 border border-border/50 bg-muted/30 rounded-2xl flex items-center gap-3">
                  <Image
                    src={
                      attachedStory.coverImageUrl ||
                      `https://picsum.photos/seed/${attachedStory.id}/160/240`
                    }
                    alt={attachedStory.title}
                    width={40}
                    height={60}
                    className="rounded-lg object-cover shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm truncate">{attachedStory.title}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      by @{attachedStory.author.username}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-full shrink-0"
                    onClick={() => setAttachedStory(null)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              )}

              {attachedSong && (
                <div className="p-2.5 px-3 border border-border/50 bg-muted/30 rounded-2xl flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative h-11 w-11 rounded-full overflow-hidden border border-border/50 bg-primary/10 shrink-0 flex items-center justify-center">
                      {attachedSong.cover ? (
                        <Image
                          src={attachedSong.cover}
                          alt={attachedSong.title}
                          fill
                          className="object-cover"
                        />
                      ) : (
                        <Music className="h-4 w-4 text-primary" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate leading-tight">
                        {attachedSong.title}
                      </p>
                      <p className="text-xs text-muted-foreground truncate mt-0.5">
                        {attachedSong.artist}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-full shrink-0"
                    onClick={() => setAttachedSong(null)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-3 sm:px-4 py-2.5 border-t border-border/40 bg-muted/20 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-0.5 sm:gap-1">
            <input
              type="file"
              ref={imageInputRef}
              onChange={handleImageSelect}
              accept="image/*"
              className="hidden"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Attach image"
              className="h-10 w-10 sm:h-11 sm:w-11 rounded-full text-muted-foreground hover:text-primary"
              onClick={() => imageInputRef.current?.click()}
            >
              <ImageIcon className="h-5 w-5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Attach story"
              className="h-10 w-10 sm:h-11 sm:w-11 rounded-full text-muted-foreground hover:text-primary"
              onClick={() => {
                setIsStoryModalOpen(true);
                loadUserStories('');
              }}
            >
              <Book className="h-5 w-5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Attach song"
              className="h-10 w-10 sm:h-11 sm:w-11 rounded-full text-muted-foreground hover:text-primary"
              onClick={() => setIsMusicModalOpen(true)}
            >
              <Music className="h-5 w-5" />
            </Button>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 ml-auto">
            {content.length > 0 && (
              <span
                className={cn(
                  'text-xs font-medium tabular-nums',
                  charsRemaining < 0
                    ? 'text-destructive'
                    : charsRemaining < 50
                      ? 'text-amber-500'
                      : 'text-muted-foreground'
                )}
              >
                {charsRemaining}
              </span>
            )}
            <Button
              type="button"
              onClick={handleSubmit}
              disabled={
                isSubmitting ||
                charsRemaining < 0 ||
                (!content.trim() && !hasAttachment)
              }
              className="min-h-[40px] sm:min-h-[44px] rounded-xl px-4 sm:px-5 font-semibold text-xs gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 shadow-md"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Post Thread
            </Button>
          </div>
        </div>
      </div>

      {/* Story Picker Dialog */}
      <Dialog open={isStoryModalOpen} onOpenChange={setIsStoryModalOpen}>
        <DialogContent className="rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-headline">Attach a Story</DialogTitle>
            <DialogDescription>
              Select one of your public stories to feature in this thread.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input
              placeholder="Filter your stories..."
              value={storySearchTerm}
              onChange={(e) => setStorySearchTerm(e.target.value)}
              className="h-11 rounded-xl"
            />
            <Button
              type="button"
              onClick={() => loadUserStories(storySearchTerm)}
              disabled={isSearchingStories}
              className="min-h-[44px] rounded-xl px-4"
            >
              {isSearchingStories ? <Loader2 className="animate-spin h-4 w-4" /> : 'Search'}
            </Button>
          </div>
          <ScrollArea className="h-60 mt-2">
            {isSearchingStories ? (
              <div className="flex justify-center py-10">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : storySearchResults.length > 0 ? (
              <div className="space-y-1.5">
                {storySearchResults.map((story) => (
                  <DialogClose asChild key={story.id}>
                    <div
                      className="p-2.5 rounded-2xl border border-border/40 flex items-center justify-between hover:bg-muted/60 cursor-pointer"
                      onClick={() => setAttachedStory(story)}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Image
                          src={
                            story.coverImageUrl || `https://picsum.photos/seed/${story.id}/80/120`
                          }
                          alt={story.title}
                          width={34}
                          height={50}
                          className="rounded-md object-cover shrink-0"
                        />
                        <span className="font-medium text-sm truncate">{story.title}</span>
                      </div>
                      <Button size="sm" variant="outline" className="rounded-xl shrink-0">
                        Attach
                      </Button>
                    </div>
                  </DialogClose>
                ))}
              </div>
            ) : (
              <p className="text-center text-xs text-muted-foreground py-12">
                No public stories found. Publish a story first to share it here.
              </p>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* Music Picker Dialog */}
      <Dialog open={isMusicModalOpen} onOpenChange={setIsMusicModalOpen}>
        <DialogContent className="rounded-3xl max-w-md">
          <DialogHeader>
            <DialogTitle className="font-headline">Attach a Track</DialogTitle>
            <DialogDescription>Pair a song with your community update.</DialogDescription>
          </DialogHeader>
          <SongSearch
            onSongSelect={(song) => {
              if (song) setAttachedSong(song);
              setIsMusicModalOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
