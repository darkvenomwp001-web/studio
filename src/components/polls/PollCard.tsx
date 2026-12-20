'use client';

import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Button } from "../ui/button";
import { Progress } from "../ui/progress";
import { db } from "@/lib/firebase";
import { doc, runTransaction, type Timestamp } from "firebase/firestore";
import { useToast } from "@/hooks/use-toast";
import { useTransition } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from 'date-fns';

interface PollOption {
    id: string;
    text: string;
    votes: string[];
}

interface PollData {
    id: string;
    question: string;
    options: PollOption[];
    createdAt?: Timestamp | null;
}

export default function PollCard({ poll }: { poll: PollData }) {
    const { user } = useAuth();
    const { toast } = useToast();
    const [isVoting, startVotingTransition] = useTransition();

    const userVote = user ? poll.options.find((opt) => opt.votes.includes(user.id)) : null;
    const totalVotes = poll.options.reduce((acc, opt) => acc + opt.votes.length, 0);

    const handleVote = (optionId: string) => {
        const activeDb = db;
        if (!user || !activeDb) {
            toast({ title: 'Please sign in to vote.', variant: 'destructive' });
            return;
        }
        if (userVote) {
            toast({ title: "You've already voted in this poll." });
            return;
        }
        startVotingTransition(async () => {
            try {
                const pollRef = doc(activeDb, 'polls', poll.id);
                await runTransaction(activeDb, async (tx) => {
                    const snap = await tx.get(pollRef);
                    if (!snap.exists()) throw new Error('Poll not found.');
                    const data = snap.data();
                    const options = Array.isArray(data?.options) ? (data.options as PollOption[]) : [];
                    if (options.some((opt) => Array.isArray(opt.votes) && opt.votes.includes(user.id))) {
                        throw new Error("You've already voted in this poll.");
                    }
                    const updatedOptions = options.map((opt) =>
                        opt.id === optionId
                            ? { ...opt, votes: [...(opt.votes || []), user.id] }
                            : opt
                    );
                    tx.update(pollRef, { options: updatedOptions });
                });
            } catch (error) {
                toast({
                    title: 'Error',
                    description: error instanceof Error ? error.message : 'Vote failed.',
                    variant: 'destructive',
                });
            }
        });
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle>{poll.question}</CardTitle>
                <CardDescription>
                    {totalVotes} {totalVotes === 1 ? 'vote' : 'votes'} &bull; {poll.createdAt ? formatDistanceToNow(poll.createdAt.toDate(), { addSuffix: true }) : 'just now'}
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
                {poll.options.map((option) => {
                    const percentage = totalVotes > 0 ? (option.votes.length / totalVotes) * 100 : 0;
                    const isUserChoice = userVote?.id === option.id;
                    return (
                        <div key={option.id}>
                            {userVote ? (
                                <div className="space-y-1">
                                    <div className="flex justify-between text-sm">
                                        <p className={cn("font-medium", isUserChoice && "text-primary")}>{option.text}</p>
                                        <p>{percentage.toFixed(0)}%</p>
                                    </div>
                                    <Progress value={percentage} />
                                </div>
                            ) : (
                                <Button
                                    variant="outline"
                                    className="w-full justify-start h-auto p-3"
                                    onClick={() => handleVote(option.id)}
                                    disabled={isVoting}
                                >
                                    {isVoting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                    {option.text}
                                </Button>
                            )}
                        </div>
                    );
                })}
            </CardContent>
        </Card>
    )
}
