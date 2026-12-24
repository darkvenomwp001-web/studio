'use client';

import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useRouter } from 'next/navigation';
import { 
    Loader2, 
    ArrowLeft, 
    Database, 
    Trash2, 
    RotateCcw, 
    ShieldAlert, 
    CheckCircle, 
    Zap,
    HardDrive,
    Cloud,
    RefreshCw
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { clearFirestoreCache } from '@/lib/firebase';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';

export default function DataAndCachePage() {
    const { user, loading, clearAppCache } = useAuth();
    const router = useRouter();
    const { toast } = useToast();
    
    const [isClearing, setIsClearing] = useState(false);
    const [isResetting, setIsResetting] = useState(false);

    const handleClearJunk = async () => {
        setIsClearing(true);
        try {
            await clearAppCache();
            toast({ title: "Temporary data cleared!", description: "App has been refreshed." });
        } catch (error) {
            toast({ title: "Failed to clear", variant: "destructive" });
            setIsClearing(false);
        }
    };

    const handleResetPersistence = async () => {
        setIsResetting(true);
        try {
            await clearFirestoreCache();
            toast({ title: "System Reset", description: "Storage has been cleared. Updating from cloud..." });
            setTimeout(() => window.location.reload(), 1500);
        } catch (error) {
            toast({ title: "Reset Failed", description: "Make sure all other tabs are closed.", variant: "destructive" });
            setIsResetting(false);
        }
    };

    if (loading && !user) {
        return (
            <div className="flex justify-center items-center h-screen">
                <Loader2 className="h-12 w-12 animate-spin text-primary" />
            </div>
        );
    }

    return (
        <div className="w-full min-w-0 max-w-3xl lg:max-w-4xl mx-auto space-y-8 sm:space-y-10 py-6 sm:py-10 px-3.5 sm:px-6 pb-28 md:pb-14 animate-in fade-in duration-700">
            <header className="space-y-1">
                <Button variant="ghost" onClick={() => router.push('/settings')} className="mb-2 -ml-2 text-muted-foreground hover:text-foreground">
                    <ArrowLeft className="mr-2 h-4 w-4" /> Back to Settings
                </Button>
                <h1 className="text-2xl sm:text-3xl md:text-5xl font-headline font-bold text-foreground flex items-center gap-3 sm:gap-4">
                    <Database className="h-8 w-8 sm:h-10 sm:w-10 text-emerald-500 shrink-0" /> App Storage
                </h1>
                <p className="text-muted-foreground text-sm font-medium">Manage your app memory and resolve loading issues.</p>
            </header>

            <div className="grid gap-6">
                <Card className="rounded-3xl sm:rounded-[2.5rem] border-border/40 shadow-xl bg-card/40 backdrop-blur-sm overflow-hidden">
                    <CardHeader className="bg-emerald-500/5 border-b border-emerald-500/10 p-5 sm:p-8">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                            <CardTitle className="text-lg sm:text-xl flex items-center gap-3">
                                <Zap className="h-6 w-6 text-emerald-500 shrink-0" /> Storage Info
                            </CardTitle>
                            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 gap-1.5 rounded-full px-3 shrink-0">
                                <CheckCircle className="h-3 w-3" /> System Stable
                            </Badge>
                        </div>
                        <CardDescription className="text-sm">Current details of your local app storage.</CardDescription>
                    </CardHeader>
                    <CardContent className="p-4 sm:p-8 space-y-6">
                        <div className="grid sm:grid-cols-2 gap-4">
                            <div className="p-5 rounded-3xl bg-muted/30 border border-border/40 flex items-center gap-4">
                                <div className="p-3 rounded-2xl bg-background shadow-sm">
                                    <Cloud className="h-5 w-5 text-blue-500" />
                                </div>
                                <div>
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Status</p>
                                    <p className="text-sm font-bold">Updated</p>
                                </div>
                            </div>
                            <div className="p-5 rounded-3xl bg-muted/30 border border-border/40 flex items-center gap-4">
                                <div className="p-3 rounded-2xl bg-background shadow-sm">
                                    <HardDrive className="h-5 w-5 text-emerald-500" />
                                </div>
                                <div>
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Local Cache</p>
                                    <p className="text-sm font-bold">Active (~1.2MB)</p>
                                </div>
                            </div>
                        </div>

                        <Separator className="opacity-40" />

                        <div className="space-y-4">
                            <div className="flex items-center justify-between gap-4">
                                <div className="space-y-1">
                                    <h4 className="font-bold text-foreground">Clear Temporary Data</h4>
                                    <p className="text-xs text-muted-foreground leading-relaxed">Clears short-term data to speed up the app. Safe and recommended if the app feels slow.</p>
                                </div>
                                <Button 
                                    variant="outline" 
                                    className="rounded-2xl h-11 px-6 font-bold uppercase text-[10px] tracking-widest flex-shrink-0"
                                    onClick={handleClearJunk}
                                    disabled={isClearing}
                                >
                                    {isClearing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Trash2 className="h-4 w-4 mr-2" />}
                                    Clear
                                </Button>
                            </div>

                            <Separator className="opacity-20" />

                            <div className="flex items-center justify-between gap-4">
                                <div className="space-y-1">
                                    <h4 className="font-bold text-foreground">Full Storage Reset</h4>
                                    <p className="text-xs text-muted-foreground leading-relaxed">Clears your local story copies and re-downloads everything. Resolves most display problems.</p>
                                </div>
                                <AlertDialog>
                                    <AlertDialogTrigger asChild>
                                        <Button 
                                            variant="outline" 
                                            className="rounded-2xl h-11 px-6 font-bold uppercase text-[10px] tracking-widest flex-shrink-0"
                                            disabled={isResetting}
                                        >
                                            {isResetting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <RefreshCw className="h-4 w-4 mr-2" />}
                                            Hard Reset
                                        </Button>
                                    </AlertDialogTrigger>
                                    <AlertDialogContent className="rounded-[2.5rem] border-none shadow-3xl">
                                        <AlertDialogHeader>
                                            <AlertDialogTitle className="font-headline text-2xl">Reset App Storage?</AlertDialogTitle>
                                            <AlertDialogDescription className="text-sm">
                                                This will clear local copies of your stories and re-download them from the cloud.
                                                <br /><br />
                                                <strong>Note:</strong> Close any other open tabs before starting.
                                            </AlertDialogDescription>
                                        </AlertDialogHeader>
                                        <AlertDialogFooter>
                                            <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
                                            <AlertDialogAction onClick={handleResetPersistence} className="bg-emerald-600 hover:bg-emerald-700 rounded-full px-8 font-bold">Start Reset</AlertDialogAction>
                                        </AlertDialogFooter>
                                    </AlertDialogContent>
                                </AlertDialog>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <Card className="rounded-[2.5rem] border-destructive/20 bg-destructive/5 shadow-none overflow-hidden">
                    <CardHeader className="bg-destructive/10 border-b border-destructive/10 p-8">
                        <CardTitle className="text-lg text-destructive flex items-center gap-2 font-headline">
                            <ShieldAlert className="h-5 w-5" /> Danger Zone
                        </CardTitle>
                        <CardDescription className="text-destructive/70">Wipe all app settings and preferences.</CardDescription>
                    </CardHeader>
                    <CardContent className="p-8">
                        <div className="flex items-center justify-between gap-6">
                            <div className="space-y-1">
                                <h4 className="font-bold text-foreground">Reset All Preferences</h4>
                                <p className="text-xs text-muted-foreground leading-relaxed">Deletes your custom fonts, reading themes, and styles. Resets the app to original settings.</p>
                            </div>
                            <AlertDialog>
                                <AlertDialogTrigger asChild>
                                    <Button variant="destructive" className="rounded-2xl h-11 px-6 font-bold uppercase text-[10px] tracking-widest flex-shrink-0 shadow-lg shadow-destructive/20">
                                        <RotateCcw className="h-4 w-4 mr-2" /> Reset All
                                    </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent className="rounded-[2.5rem] border-none shadow-3xl">
                                    <AlertDialogHeader>
                                        <AlertDialogTitle className="text-2xl font-headline font-bold text-destructive">Reset everything?</AlertDialogTitle>
                                        <AlertDialogDescription className="text-sm">
                                            This will delete all your personalized settings. You will stay logged in, but your styles will be lost.
                                        </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                        <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
                                        <AlertDialogAction 
                                            onClick={() => { localStorage.clear(); window.location.reload(); }}
                                            className="bg-destructive hover:bg-destructive/90 rounded-full px-8 font-bold"
                                        >
                                            Confirm Reset
                                        </AlertDialogAction>
                                    </AlertDialogFooter>
                                </AlertDialogContent>
                            </AlertDialog>
                        </div>
                    </CardContent>
                </Card>
            </div>
            
            <footer className="pt-10 text-center">
                <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-muted-foreground/30">DVHIDEOUT Storage Area</p>
            </footer>
        </div>
    );
}
