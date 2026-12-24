
'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useRouter } from 'next/navigation';
import { auth, db } from '@/lib/firebase';
import { collection, query, where, limit, getDocs, onSnapshot, doc, DocumentData, updateDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import type { User as AppUser } from '@/types';
import { Loader2, ArrowLeft, Users, Check, Plus, UserPlus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';

export default function CloseFriendsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const { toast } = useToast();
  
  const [followers, setFollowers] = useState<AppUser[]>([]);
  const [closeFriends, setCloseFriends] = useState<AppUser[]>([]);
  const [closeFriendIds, setCloseFriendIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  const userId = user?.id;

  useEffect(() => {
    if (loading || !userId || !db || !auth?.currentUser) {
      if (!loading) setIsLoading(false);
      return;
    }
    
    setIsLoading(true);
    const followersQuery = query(collection(db, 'users'), where('followingIds', 'array-contains', userId), limit(200));
    
    const unsubFollowers = onSnapshot(followersQuery, (snapshot) => {
      const followersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as AppUser));
      setFollowers(followersData);
      setIsLoading(false);
    }, (error) => {
      console.error("Error fetching followers:", error);
      toast({ title: 'Error', description: 'Could not load your Circles.', variant: 'destructive'});
      setIsLoading(false);
    });

    const userDocRef = doc(db, 'users', userId);
    const unsubUser = onSnapshot(
      userDocRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const ids = docSnap.data().closeFriendIds || [];
          setCloseFriendIds(ids);
        }
      },
      () => {}
    );

    return () => {
        unsubFollowers();
        unsubUser();
    };
  }, [userId, loading, toast]);

  useEffect(() => {
    if (loading || !db || !auth?.currentUser || closeFriendIds.length === 0) {
        if (closeFriendIds.length === 0) setCloseFriends([]);
        return;
    }
    const cfQuery = query(collection(db, 'users'), where('__name__', 'in', closeFriendIds.slice(0, 30)), limit(30));
    const unsubCF = onSnapshot(
      cfQuery,
      (snapshot) => {
        setCloseFriends(snapshot.docs.map(d => ({id: d.id, ...d.data()} as AppUser)));
      },
      () => {
        setCloseFriends([]);
      }
    );
    return () => unsubCF();
  }, [closeFriendIds, loading]);

  if (loading || !user) {
    return (
      <div className="flex justify-center items-center min-h-[calc(100vh-12rem)]">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }
  
  const handleToggleCloseFriend = async (friendId: string) => {
    if (!user || !db) return;
    const isAdding = !closeFriendIds.includes(friendId);
    try {
      await updateDoc(doc(db, 'users', user.id), {
        closeFriendIds: isAdding ? arrayUnion(friendId) : arrayRemove(friendId),
      });
    } catch {
      toast({ title: 'Error', description: 'Could not update close friends.', variant: 'destructive' });
    }
  };
  
  const filteredFollowers = followers.filter(f => 
    f.displayName?.toLowerCase().includes(searchTerm.toLowerCase()) || 
    f.username.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="w-full min-w-0 max-w-2xl lg:max-w-4xl mx-auto space-y-6 sm:space-y-8 py-6 sm:py-8 px-3.5 sm:px-6 pb-28 md:pb-14">
      <header>
        <Button variant="ghost" onClick={() => router.push('/settings')} className="mb-2 -ml-2">
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Settings
        </Button>
        <h1 className="text-2xl sm:text-3xl font-headline font-bold text-primary flex items-center gap-2.5 sm:gap-3">
            <Users className="h-7 w-7 sm:h-8 sm:w-8 shrink-0" /> Close Friends
        </h1>
        <p className="text-sm text-muted-foreground">Manage your list for sharing private statuses.</p>
      </header>

       <Card>
        <CardHeader>
          <CardTitle>Your Close Friends ({closeFriends.length})</CardTitle>
          <CardDescription>This is your private list. Only you can see who's on it.</CardDescription>
        </CardHeader>
        <CardContent>
            {closeFriends.length > 0 ? (
                <ScrollArea className="h-60">
                     <div className="space-y-2 pr-2 sm:pr-4">
                        {closeFriends.map(friend => (
                            <div key={friend.id} className="flex items-center justify-between gap-2 p-2 border rounded-lg bg-green-500/10 border-green-500/20 min-w-0">
                                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                                    <Avatar className="shrink-0">
                                        <AvatarImage src={friend.avatarUrl} alt={friend.displayName} />
                                        <AvatarFallback>{friend.username.substring(0,1).toUpperCase()}</AvatarFallback>
                                    </Avatar>
                                    <div className="min-w-0">
                                        <p className="font-semibold truncate">{friend.displayName}</p>
                                        <p className="text-xs text-muted-foreground truncate">@{friend.username}</p>
                                    </div>
                                </div>
                                <Button 
                                    variant="secondary"
                                    size="sm"
                                    className="shrink-0"
                                    onClick={() => handleToggleCloseFriend(friend.id)}
                                >
                                    <Trash2 className="mr-1.5 h-4 w-4" />
                                    Remove
                                </Button>
                            </div>
                        ))}
                    </div>
                </ScrollArea>
            ) : (
                 <div className="text-center py-10 text-muted-foreground">
                    <p>You haven&apos;t added any close friends yet. Add readers from your Circles below.</p>
                </div>
            )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
            <CardTitle>Suggestions from Your Circles</CardTitle>
            <CardDescription>Select members from your Circles to add to your Close Friends list.</CardDescription>
            <Input 
                placeholder="Search Circles..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="mt-2"
            />
        </CardHeader>
        <CardContent>
            {isLoading ? (
                <div className="flex justify-center p-6"><Loader2 className="h-6 w-6 animate-spin"/></div>
            ) : filteredFollowers.length > 0 ? (
                <ScrollArea className="h-96">
                    <div className="space-y-2 pr-4">
                        {filteredFollowers.map(follower => {
                            const isCloseFriend = closeFriendIds.includes(follower.id);
                            if (isCloseFriend) return null; // Don't show if already in close friends list
                            return (
                                <div key={follower.id} className="flex items-center justify-between p-2 border rounded-lg">
                                    <div className="flex items-center gap-3">
                                        <Avatar>
                                            <AvatarImage src={follower.avatarUrl} alt={follower.displayName} />
                                            <AvatarFallback>{follower.username.substring(0,1).toUpperCase()}</AvatarFallback>
                                        </Avatar>
                                        <div>
                                            <p className="font-semibold">{follower.displayName}</p>
                                            <p className="text-xs text-muted-foreground">@{follower.username}</p>
                                        </div>
                                    </div>
                                    <Button 
                                        variant={'outline'} 
                                        size="sm"
                                        onClick={() => handleToggleCloseFriend(follower.id)}
                                    >
                                        <Plus className="mr-2 h-4 w-4" />
                                        Add
                                    </Button>
                                </div>
                            );
                        })}
                    </div>
                </ScrollArea>
            ) : (
                <div className="text-center py-10 text-muted-foreground">
                    <UserPlus className="h-12 w-12 mx-auto mb-4" />
                    <p>No one in your Circles yet.</p>
                </div>
            )}
        </CardContent>
      </Card>
    </div>
  );
}
