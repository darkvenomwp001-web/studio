
'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { db } from '@/lib/firebase';
import { 
  collection, 
  query, 
  orderBy, 
  limit,
  onSnapshot, 
  Timestamp 
} from 'firebase/firestore';
import type { Broadcast } from '@/types';
import { Loader2, Radio } from 'lucide-react';
import CreateBroadcastForm from './CreateBroadcastForm';
import BroadcastCard from './BroadcastCard';
import { isAppOwner } from '@/lib/ownership';

export default function BroadcastFeed() {
  const { user } = useAuth();
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const isOwner = isAppOwner(user);

  useEffect(() => {
    setIsLoading(true);
    const q = query(
      collection(db, 'broadcasts'),
      orderBy('isPinned', 'desc'),
      orderBy('timestamp', 'desc'),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setBroadcasts(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Broadcast)));
        setIsLoading(false);
      },
      () => {
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  return (
    <div className="w-full min-w-0 max-w-2xl lg:max-w-5xl mx-auto space-y-6 sm:space-y-8 pb-20 md:pb-8">
      {isOwner && (
        <div className="lg:max-w-3xl lg:mx-auto">
          <CreateBroadcastForm />
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
        </div>
      ) : broadcasts.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 items-start">
          {broadcasts.map(broadcast => (
            <BroadcastCard key={broadcast.id} broadcast={broadcast} isOwner={isOwner} />
          ))}
        </div>
      ) : (
        <div className="text-center py-16 sm:py-32 px-4 bg-card/50 rounded-3xl sm:rounded-[40px] border-2 border-dashed border-border/40">
          <div className="bg-muted/30 w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center mx-auto mb-5 sm:mb-6">
            <Radio className="h-8 w-8 sm:h-10 sm:w-10 text-muted-foreground/30" />
          </div>
          <h3 className="text-xl sm:text-2xl font-headline font-bold mb-2">Silence in the archives</h3>
          <p className="text-muted-foreground max-w-xs mx-auto px-4">Official updates from the owner will appear here once transmission begins.</p>
        </div>
      )}
    </div>
  );
}
