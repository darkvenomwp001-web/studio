'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { doc, getDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { ThreadPost } from '@/types';
import { Loader2, ArrowLeft, Save, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import Header from '@/components/layout/Header';
import BottomNavigationBar from '@/components/layout/BottomNavigationBar';
import { isAppOwner } from '@/lib/ownership';

export default function EditThreadPostPage() {
  const params = useParams();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const postId = params.postId as string;

  const [post, setPost] = useState<ThreadPost | null>(null);
  const [content, setContent] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!postId) {
      router.push('/threads');
      return;
    }
    if (authLoading || !db) return;

    const fetchPost = async () => {
      if (!db) return;
      try {
        const postSnap = await getDoc(doc(db, 'feedPosts', postId));
        if (postSnap.exists()) {
          const postData = { id: postSnap.id, ...postSnap.data() } as ThreadPost;
          const isOwner = isAppOwner(user);
          if (postData.author.id !== user?.id && !isOwner) {
            toast({
              title: 'Access Denied',
              description: 'You do not have permission to edit this thread.',
              variant: 'destructive',
            });
            router.push('/threads');
            return;
          }
          setPost(postData);
          setContent(postData.content);
        } else {
          toast({ title: 'Thread not found', variant: 'destructive' });
          router.push('/threads');
        }
      } finally {
        setIsLoading(false);
      }
    };

    fetchPost();
  }, [postId, user, authLoading, router, toast]);

  const handleSaveChanges = async () => {
    if (!post || !user || !db || !content.trim()) return;
    setIsSaving(true);
    try {
      await updateDoc(doc(db, 'feedPosts', post.id), {
        content: content.trim(),
        updatedAt: serverTimestamp(),
      });
      toast({ title: 'Thread updated' });
      router.push(`/threads?postId=${post.id}`);
    } catch {
      toast({ title: 'Could not save changes', variant: 'destructive' });
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading || authLoading) {
    return (
      <div className="flex justify-center items-center h-screen">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  if (!post) {
    return (
      <div className="flex flex-col items-center justify-center h-screen text-center p-4">
        <Info className="w-12 h-12 text-destructive mb-3" />
        <h1 className="text-xl font-bold mb-2">Thread Not Found</h1>
        <Button variant="outline" onClick={() => router.push('/threads')} className="min-h-[44px] rounded-xl">
          Go to Threads
        </Button>
      </div>
    );
  }

  return (
    <>
      <Header />
      <div className="w-full min-w-0 max-w-2xl mx-auto py-6 sm:py-8 px-3.5 sm:px-6 pb-28 space-y-6">
        <header className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.back()}
            className="h-11 w-11 rounded-full"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl font-headline font-bold">Edit Thread</h1>
            <p className="text-xs text-muted-foreground">Update your community post</p>
          </div>
        </header>

        <div className="rounded-3xl border border-border/50 bg-card/75 p-4 shadow-lg">
          <Textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Your thoughts..."
            maxLength={500}
            className="min-h-[180px] rounded-none text-base border-0 border-transparent bg-transparent focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 p-1 shadow-none resize-none"
          />
        </div>

        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={() => router.back()}
            className="min-h-[44px] rounded-xl px-5"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSaveChanges}
            disabled={isSaving || !content.trim() || content.trim() === post.content}
            className="min-h-[44px] rounded-xl px-6"
          >
            {isSaving ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            Save Changes
          </Button>
        </div>
      </div>
      <BottomNavigationBar />
    </>
  );
}
