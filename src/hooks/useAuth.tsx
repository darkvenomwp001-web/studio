'use client';

import { useState, useEffect, useRef, createContext, useContext, ReactNode, useCallback, useMemo, Suspense } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import type { User as AppUserType, NotificationType, Story, ReadingListItem, Achievement, UserSummary, Conversation } from '@/types';
import { auth, db, rtdb } from '@/lib/firebase';
import { getMessagingInstance } from '@/lib/firebase';
import { getToken } from 'firebase/messaging';
import { ref, onValue, onDisconnect, set, serverTimestamp as rtdbTimestamp } from 'firebase/database';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  onAuthStateChanged,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword as firebaseSignInWithEmailAndPassword,
  updateEmail as updateFirebaseEmail,
  updatePassword as updateFirebasePassword,
  sendPasswordResetEmail,
  EmailAuthProvider,
  reauthenticateWithCredential,
  type User as FirebaseUser
} from 'firebase/auth';
import {
  doc,
  setDoc,
  updateDoc,
  addDoc,
  serverTimestamp,
  collection,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  writeBatch,
  getDocs,
  getDocFromServer,
  getCountFromServer,
  deleteDoc,
  arrayUnion,
  arrayRemove,
  increment,
} from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { useDynamicIsland } from '@/context/DynamicIslandContext';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';
import {
  getEffectiveNotificationPermission,
  registerDeviceForPush,
  sendRemotePush,
  showServiceWorkerNotification,
  type RegisterPushResult,
} from '@/lib/push-client';
import { getNotificationAdminConfig, resolveNotificationContent } from '@/lib/notification-templates';
import { sendNotificationEmailIfEnabled } from '@/lib/email-client';
import { isAppOwner as isAppOwnerCheck } from '@/lib/ownership';

const USER_STORAGE_NAME = 'litverse_user_info';
const OFFLINE_USER_STORAGE_NAME = 'litverse_offline_user';
const SAVED_ACCOUNTS_STORAGE_NAME = 'litverse_saved_identities';
const PHONE_PUSHED_PREFIX = 'dvhideout_phone_pushed_';
const OWNER_PRIMARY_UID = 'rpTmIq5pnKc91aSSgMJiF26zIYy2';
const OWNER_RESTORE_PROFILE = {
  username: 'arnv',
  displayName: 'ARNV',
  avatarUrl: 'https://res.cloudinary.com/dlq4fidb0/image/upload/v1779204960/gwrxgh1viqajthvwl5zf.jpg',
  role: 'writer' as const,
};

function getPhonePushedSet(userId: string): Set<string> {
  if (typeof window === 'undefined' || !userId) return new Set();
  try {
    const raw = localStorage.getItem(`${PHONE_PUSHED_PREFIX}${userId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function markPhonePushedIds(userId: string, ids: string[]): void {
  if (typeof window === 'undefined' || !userId || ids.length === 0) return;
  try {
    const set = getPhonePushedSet(userId);
    ids.forEach((id) => set.add(id));
    const trimmed = Array.from(set).slice(-150);
    localStorage.setItem(`${PHONE_PUSHED_PREFIX}${userId}`, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

function isRecentNotificationTimestamp(ts: any, maxAgeMs = 15 * 60 * 1000): boolean {
  if (!ts) return true;
  let ms = 0;
  if (typeof ts?.toMillis === 'function') {
    ms = ts.toMillis();
  } else if (typeof ts?.seconds === 'number') {
    ms = ts.seconds * 1000;
  } else if (ts instanceof Date) {
    ms = ts.getTime();
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    ms = new Date(ts).getTime();
  }
  if (!ms || Number.isNaN(ms)) return false;
  return Date.now() - ms <= maxAgeMs;
}

interface AppUser extends AppUserType {
  email?: string;
  emailVerified?: boolean;
  displayName?: string;
  role?: 'reader' | 'writer' | 'moderator';
  followingIds?: string[];
  createdAt?: any; 
  updatedAt?: any; 
  writtenStories?: Story[];
}

interface SavedIdentity extends UserSummary {
  email?: string;
  provider?: 'password' | 'google';
  lastUsedAt?: number;
}

interface AuthContextType {
  user: AppUser | null;
  loading: boolean;
  authLoading: boolean;
  notifications: NotificationType[];
  unreadLettersCount: number;
  unreadConversationsCount: number;
  requiresPasswordSetup: boolean;
  notificationPermission: NotificationPermission;
  fcmToken: string | null;
  hasDevicePushSubscription: boolean;
  savedAccounts: SavedIdentity[];
  addNotification: (notificationData: Omit<NotificationType, 'id' | 'timestamp' | 'isRead'>) => Promise<void>;
  markNotificationAsRead: (notificationId: string) => Promise<void>;
  markAllNotificationsAsRead: () => Promise<void>;
  deleteNotification: (notificationId: string) => Promise<void>;
  clearReadNotifications: () => Promise<void>;
  enablePushNotifications: (options?: { forceResubscribe?: boolean }) => Promise<RegisterPushResult | void>;
  refreshNotificationPermission: () => Promise<NotificationPermission>;
  sendVerificationEmail: () => Promise<void>;
  reloadUser: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signUpWithEmailPassword: (data: { username: string; email: string; passwordOne: string; }) => Promise<void>;
  signInWithEmailAndPassword: (data: { emailOrUsername: string; passwordOne: string; }) => Promise<void>;
  signOutFirebase: () => Promise<void>;
  updateUserProfile: (updates: Partial<AppUser>) => Promise<void>;
  updateUserEmailFirebase: (newEmail: string, currentPasswordForReAuth: string) => Promise<boolean>;
  updateUserPasswordFirebase: (currentPasswordForReReAuth: string, newPasswordVal: string) => Promise<boolean>;
  sendPasswordResetFirebase: (email: string) => Promise<boolean>;
  followUser: (targetUserId: string) => Promise<void>;
  unfollowUser: (targetUserId: string) => Promise<void>;
  addToLibrary: (story: Story) => Promise<void>;
  removeFromLibrary: (storyId: string) => Promise<void>;
  setRequiresPasswordSetup: (requires: boolean) => void;
  setNewUserPassword: (password: string) => Promise<boolean>;
  clearAppCache: () => Promise<void>;
  switchAccount: (account: SavedIdentity) => Promise<void>;
  removeSavedAccount: (userId: string) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const AUTH_PAGES = ['/auth/signin', '/auth/signup'];
const DEFAULT_HOME_PATH = '/';
const DEFAULT_LOGIN_PATH = '/auth/signin';

function AuthGuard({ isSwitchingIdentities }: { isSwitchingIdentities: boolean }) {
  const { user, loading, authLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (loading || authLoading || isSwitchingIdentities) return;

    // Never kick offline users to /auth/signin; offline mode routes to /library or reader
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    const isAuthRoute = AUTH_PAGES.includes(pathname);
    const isAuthenticated = user && !user.isAnonymous;
    
    const isAddingAccount = searchParams.get('mode') === 'addAccount';
    const isSwitchingAccount = searchParams.get('mode') === 'switch';

    if (isAuthenticated) {
        if (isAuthRoute && !isAddingAccount && !isSwitchingAccount) {
            router.push(DEFAULT_HOME_PATH);
        }
    } else {
        if (!isAuthRoute) {
            router.push(DEFAULT_LOGIN_PATH);
        }
    }
  }, [user, loading, authLoading, pathname, router, searchParams, isSwitchingIdentities]);

  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);

  const [savedAccounts, setSavedAccounts] = useState<SavedIdentity[]>([]);
  const [loading, setLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [notifications, setNotifications] = useState<NotificationType[]>([]);
  const [unreadLettersCount, setUnreadLettersCount] = useState(0);
  const [unreadConversationsCount, setUnreadConversationsCount] = useState(0);
  const [requiresPasswordSetup, setRequiresPasswordSetup] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>('default');
  const [fcmToken, setFcmToken] = useState<string | null>(null);
  const [isSwitchingIdentities, setIsSwitchingIdentities] = useState(false);
  const hasAutoRestoredOwnerRef = useRef<string | null>(null);
  const router = useRouter();
  const { toast } = useToast();
  const { showIsland } = useDynamicIsland();

  useEffect(() => {
    if (typeof window !== 'undefined') {
        const cachedUser = sessionStorage.getItem(USER_STORAGE_NAME) || localStorage.getItem(OFFLINE_USER_STORAGE_NAME);
        if (cachedUser) {
            try {
                const parsed = JSON.parse(cachedUser);
                setUser(prev => prev ?? parsed);
            } catch {
                // ignore malformed storage
            }
        }
        const stored = localStorage.getItem(SAVED_ACCOUNTS_STORAGE_NAME);
        if (stored) {
            try {
                const rawList = JSON.parse(stored);
                if (Array.isArray(rawList)) {
                    // Strip any legacy plaintext password fields for security
                    const sanitized: SavedIdentity[] = rawList
                        .filter((item: any) => item && item.id && item.username)
                        .map((item: any) => ({
                            id: String(item.id),
                            username: String(item.username),
                            displayName: item.displayName || item.username,
                            avatarUrl: item.avatarUrl || '',
                            email: item.email || undefined,
                            provider: item.provider === 'google' ? 'google' : 'password',
                            lastUsedAt: typeof item.lastUsedAt === 'number' ? item.lastUsedAt : 0,
                        }));
                    setSavedAccounts(sanitized);
                    localStorage.setItem(SAVED_ACCOUNTS_STORAGE_NAME, JSON.stringify(sanitized));
                }
            } catch {
                localStorage.removeItem(SAVED_ACCOUNTS_STORAGE_NAME);
            }
        }
    }
  }, []);

  const addSavedAccount = useCallback((account: SavedIdentity) => {
    setSavedAccounts(prev => {
        const clean: SavedIdentity = {
            id: account.id,
            username: account.username,
            displayName: account.displayName || account.username,
            avatarUrl: account.avatarUrl || '',
            email: account.email,
            provider: account.provider,
            lastUsedAt: Date.now(),
        };
        const exists = prev.some(a => a.id === clean.id);
        const next = (exists
            ? prev.map(a => a.id === clean.id ? { ...a, ...clean, avatarUrl: clean.avatarUrl || a.avatarUrl, provider: clean.provider || a.provider } : a)
            : [...prev, clean]
        ).sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
        try {
            localStorage.setItem(SAVED_ACCOUNTS_STORAGE_NAME, JSON.stringify(next));
        } catch {
            // ignore storage quota errors
        }
        return next;
    });
  }, []);

  const removeSavedAccount = useCallback((userId: string) => {
    setSavedAccounts(prev => {
        const next = prev.filter(a => a.id !== userId);
        try {
            localStorage.setItem(SAVED_ACCOUNTS_STORAGE_NAME, JSON.stringify(next));
        } catch {
            // ignore
        }
        return next;
    });
  }, []);

  const switchAccount = useCallback(async (account: SavedIdentity) => {
    if (authLoading || isSwitchingIdentities) return;
    if (user?.id === account.id) return;

    setAuthLoading(true);
    setIsSwitchingIdentities(true);
    try {
        showIsland({
            title: `Switching to @${account.username}`,
            description: 'Please confirm your sign-in to continue.',
            type: 'info',
            image: account.avatarUrl,
        });

        if (account.provider === 'google') {
            const provider = new GoogleAuthProvider();
            provider.setCustomParameters({
                prompt: 'select_account',
                ...(account.email ? { login_hint: account.email } : {}),
            });
            if (!auth) throw new Error('Authentication is unavailable.');
            await signInWithPopup(auth, provider);
            const activeName = auth.currentUser?.displayName || account.username;
            showIsland({
                title: `Signed in as @${account.username}`,
                description: `Welcome back, ${activeName}.`,
                type: 'success',
                image: auth.currentUser?.photoURL || account.avatarUrl,
            });
            router.push(DEFAULT_HOME_PATH);
        } else {
            // Securely navigate to password confirmation without storing plaintext passwords
            const hint = encodeURIComponent(account.email || account.username);
            const handle = encodeURIComponent(account.username);
            router.push(`/auth/signin?mode=switch&hint=${hint}&user=${handle}`);
            showIsland({
                title: `Switch to @${account.username}`,
                description: 'Enter your password to keep your account safe.',
                type: 'info',
                image: account.avatarUrl,
            });
        }
    } catch (e: any) {
        if (e?.code !== 'auth/popup-closed-by-user') {
            toast({
                title: `Could not switch to @${account.username}`,
                description: 'Please sign in manually to continue.',
                variant: 'destructive',
            });
            router.push(`/auth/signin?mode=switch&hint=${encodeURIComponent(account.email || account.username)}&user=${encodeURIComponent(account.username)}`);
        }
    } finally {
        setAuthLoading(false);
        setIsSwitchingIdentities(false);
    }
  }, [router, showIsland, toast, authLoading, isSwitchingIdentities, user?.id]);

  const handleAchievementUnlock = useCallback((newAchievements: Achievement[], oldAchievements: Achievement[]) => {
      if (newAchievements.length > oldAchievements.length) {
          const latestAchievement = newAchievements[newAchievements.length - 1];
          const toastId = `ach-toast-${latestAchievement.id}`;
          if (typeof window !== 'undefined') {
              const hasSeenToast = sessionStorage.getItem(toastId);
              if (!hasSeenToast) {
                showIsland({
                  title: "New badge unlocked!",
                  description: latestAchievement.name,
                  type: 'success'
                });
                sessionStorage.setItem(toastId, 'true');
              }
          }
      }
  }, [showIsland]);

  const refreshNotificationPermission = useCallback(async (): Promise<NotificationPermission> => {
    const nextPerm = await getEffectiveNotificationPermission();
    setNotificationPermission(nextPerm);
    return nextPerm;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let permissionStatus: PermissionStatus | null = null;
    const syncPermission = async () => {
      const nextPerm = await getEffectiveNotificationPermission();
      setNotificationPermission(nextPerm);
      if (nextPerm === 'granted' && user?.id && !user.isAnonymous) {
        registerDeviceForPush(user.id, { silent: true }).catch(() => {});
      }
    };

    void syncPermission();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncPermission();
      }
    };

    window.addEventListener('focus', syncPermission);
    document.addEventListener('visibilitychange', handleVisibility);

    if ('permissions' in navigator && typeof navigator.permissions?.query === 'function') {
      navigator.permissions
        .query({ name: 'notifications' as PermissionName })
        .then((status) => {
          permissionStatus = status;
          status.onchange = () => {
            void syncPermission();
          };
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('focus', syncPermission);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (permissionStatus) {
        permissionStatus.onchange = null;
      }
    };
  }, [user?.id, user?.isAnonymous]);

  const userBlockedIdsRef = useRef<string[]>([]);

  useEffect(() => {
    userBlockedIdsRef.current = user?.blockedUserIds || [];
  }, [user?.blockedUserIds]);

  useEffect(() => {
    if (!user || user.isAnonymous) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const userStatusRef = ref(rtdb, `/status/${user.id}`);
    const hideOnline =
      user.privacySettings?.onlineStatus === 'none' ||
      user.presencePreference === 'none';
    if (hideOnline) {
      set(userStatusRef, { state: 'offline', last_changed: rtdbTimestamp(), active_path: null }).catch(() => {});
      return;
    }
    const connectedRef = ref(rtdb, '.info/connected');
    const unsub = onValue(connectedRef, (snap) => {
      if (snap.val() === false) return;
      onDisconnect(userStatusRef).set({ state: 'offline', last_changed: rtdbTimestamp(), active_path: null }).then(() => {
        set(userStatusRef, { state: 'online', last_changed: rtdbTimestamp(), active_path: window.location.pathname });
      }).catch(() => {});
    });
    return () => {
      unsub();
      if (typeof navigator === 'undefined' || navigator.onLine) {
        set(userStatusRef, { state: 'offline', last_changed: rtdbTimestamp(), active_path: null }).catch(() => {});
      }
    };
  }, [user]);

  useEffect(() => {
    let unsubscribeUserDoc: (() => void) | undefined;
    let unsubscribeNotifs: (() => void) | undefined;
    let unsubscribeLetters: (() => void) | undefined;
    let unsubscribeConvs: (() => void) | undefined;

    const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser: FirebaseUser | null) => {
      if (unsubscribeUserDoc) unsubscribeUserDoc();
      if (unsubscribeNotifs) unsubscribeNotifs();
      if (unsubscribeLetters) unsubscribeLetters();
      if (unsubscribeConvs) unsubscribeConvs();

      if (firebaseUser) {
        const userRef = doc(db, 'users', firebaseUser.uid);
        unsubscribeUserDoc = onSnapshot(userRef, async (userSnap) => {
          const oldAchievements = user?.achievements || [];
          const hydrateUserFromFirestoreData = (firestoreUserData: AppUser): AppUser => {
            const isOverwrittenOwner =
              firebaseUser.uid === OWNER_PRIMARY_UID &&
              (firestoreUserData.username === 'kyosukeguinto' ||
                (firestoreUserData.bio === 'New to DVHIDEOUT!' &&
                  Boolean(firestoreUserData.avatarUrl?.includes('googleusercontent.com'))));

            if (isOverwrittenOwner && hasAutoRestoredOwnerRef.current !== firebaseUser.uid) {
              hasAutoRestoredOwnerRef.current = firebaseUser.uid;
              void (async () => {
                let recoveredFollowersCount = firestoreUserData.followersCount || 0;
                try {
                  const followersSnap = await getDocs(
                    query(collection(db, 'users'), where('followingIds', 'array-contains', firebaseUser.uid), limit(200))
                  );
                  if (followersSnap.size > recoveredFollowersCount) {
                    recoveredFollowersCount = followersSnap.size;
                  }
                } catch {
                  // ignore follower recount errors
                }
                const restorePayload: Record<string, any> = {
                  username: OWNER_RESTORE_PROFILE.username,
                  displayName: OWNER_RESTORE_PROFILE.displayName,
                  avatarUrl: OWNER_RESTORE_PROFILE.avatarUrl,
                  role: OWNER_RESTORE_PROFILE.role,
                  isVerified: true,
                  isBanned: false,
                  updatedAt: serverTimestamp(),
                };
                if (firestoreUserData.bio === 'New to DVHIDEOUT!') {
                  restorePayload.bio = '';
                }
                if (recoveredFollowersCount > (firestoreUserData.followersCount || 0)) {
                  restorePayload.followersCount = recoveredFollowersCount;
                }
                await updateDoc(userRef, restorePayload).catch(() => {});
              })();
            }

            const effectiveUsername = isOverwrittenOwner
              ? OWNER_RESTORE_PROFILE.username
              : firestoreUserData.username || 'User';
            const effectiveDisplayName = isOverwrittenOwner
              ? OWNER_RESTORE_PROFILE.displayName
              : firestoreUserData.displayName || firebaseUser.displayName || firestoreUserData.username;
            const effectiveAvatarUrl = isOverwrittenOwner
              ? OWNER_RESTORE_PROFILE.avatarUrl
              : firestoreUserData.avatarUrl ||
                firebaseUser.photoURL ||
                `https://placehold.co/100x100.png?text=${(effectiveUsername || 'U').charAt(0).toUpperCase()}`;
            const effectiveRole = isOverwrittenOwner
              ? OWNER_RESTORE_PROFILE.role
              : firestoreUserData.role || 'reader';
            const effectiveBio =
              isOverwrittenOwner && firestoreUserData.bio === 'New to DVHIDEOUT!'
                ? ''
                : firestoreUserData.bio || 'No bio yet.';

            return {
              id: firebaseUser.uid,
              email: firebaseUser.email || firestoreUserData.email,
              emailVerified: firebaseUser.emailVerified,
              username: effectiveUsername,
              displayName: effectiveDisplayName,
              avatarUrl: effectiveAvatarUrl,
              coverImageUrl: firestoreUserData.coverImageUrl,
              bio: effectiveBio,
              authorBio: firestoreUserData.authorBio,
              role: effectiveRole,
              writerStatus: firestoreUserData.writerStatus || 'none',
              writerApprovedAt: firestoreUserData.writerApprovedAt,
              level: firestoreUserData.level || 1,
              xp: firestoreUserData.xp || 0,
              achievements: firestoreUserData.achievements || [],
              writingStatus: firestoreUserData.writingStatus || 'none',
              profilePrivacy: firestoreUserData.profilePrivacy || 'public',
              commentingPreference: firestoreUserData.commentingPreference || 'everyone',
              taggingPreference: firestoreUserData.taggingPreference || 'everyone',
              presencePreference: firestoreUserData.presencePreference || 'everyone',
              messagingPreference: firestoreUserData.messagingPreference || 'everyone',
              safetySettings: firestoreUserData.safetySettings || {
                hideMatureResults: true,
                aggressiveFiltering: false,
                safeReaderMode: false,
              },
              privacySettings: firestoreUserData.privacySettings || { lastSeen: 'everyone', onlineStatus: 'everyone', profilePhoto: 'everyone', stories: 'everyone', readReceipts: true },
              notificationSettings: firestoreUserData.notificationSettings || { emailOnNewFollower: true, emailOnCommentReply: true, emailOnNewLetter: true, emailOnNews: false },
              followersCount: firestoreUserData.followersCount || 0,
              followingCount: firestoreUserData.followingCount || firestoreUserData.followingIds?.length || 0,
              followingIds: firestoreUserData.followingIds || [],
              closeFriendIds: firestoreUserData.closeFriendIds || [],
              blockedUserIds: firestoreUserData.blockedUserIds || [],
              fcmTokens: firestoreUserData.fcmTokens || [],
              pushSubscriptions: firestoreUserData.pushSubscriptions || [],
              readingList: Array.from(
                new Map(
                  (firestoreUserData.readingList || [])
                    .filter((item): item is ReadingListItem => Boolean(item && item.id))
                    .map((item) => [String(item.id).trim(), { ...item, id: String(item.id).trim() }])
                ).values()
              ),
              isAnonymous: firebaseUser.isAnonymous,
              isVerified: isOverwrittenOwner ? true : firestoreUserData.isVerified || false,
              isBanned: isOverwrittenOwner ? false : firestoreUserData.isBanned || false,
              appearanceSettings: firestoreUserData.appearanceSettings,
              readerSettings: firestoreUserData.readerSettings || { swipeToNavigate: true, navigationStyle: 'horizontal', autoNextChapter: false },
              createdAt: firestoreUserData.createdAt,
              updatedAt: firestoreUserData.updatedAt,
            };
          };

          const sanitizeUserForClientCache = (u: AppUser): Partial<AppUser> => {
            const { pushSubscriptions: _ps, fcmTokens: _ft, blockedUserIds: _bu, ...safeUser } = u;
            return safeUser;
          };

          const commitLoadedUser = (fullUser: AppUser) => {
            setUser(fullUser);
            if (typeof window !== 'undefined') {
              const safeCached = JSON.stringify(sanitizeUserForClientCache(fullUser));
              sessionStorage.setItem(USER_STORAGE_NAME, safeCached);
              try {
                localStorage.setItem(OFFLINE_USER_STORAGE_NAME, safeCached);
              } catch {
                // ignore storage quota errors
              }
            }

            if (!firebaseUser.isAnonymous) {
              addSavedAccount({
                id: fullUser.id,
                username: fullUser.username,
                displayName: fullUser.displayName,
                avatarUrl: fullUser.avatarUrl,
                email: fullUser.email,
              });
            }

            if (fullUser.achievements) handleAchievementUnlock(fullUser.achievements, oldAchievements);
            setLoading(false);
          };

          if (userSnap.exists()) {
            const fullUser = hydrateUserFromFirestoreData(userSnap.data() as AppUser);
            commitLoadedUser(fullUser);
          } else {
            // Wait for authoritative server confirmation before ever creating a new user profile
            if (userSnap.metadata?.fromCache) {
              return;
            }
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
              setLoading(false);
              return;
            }

            let serverSnap = null;
            try {
              serverSnap = await getDocFromServer(userRef);
            } catch {
              // Do not overwrite or initialize profile if server reachability failed
              setLoading(false);
              return;
            }

            if (serverSnap.exists()) {
              const fullUser = hydrateUserFromFirestoreData(serverSnap.data() as AppUser);
              commitLoadedUser(fullUser);
              return;
            }

            if (firebaseUser.uid === OWNER_PRIMARY_UID) {
              setLoading(false);
              return;
            }

            const isAnonymous = firebaseUser.isAnonymous;
            const username = isAnonymous ? `Guest${firebaseUser.uid.substring(0, 6)}` : firebaseUser.displayName?.replace(/\s/g, '').toLowerCase() || firebaseUser.email?.split('@')[0].toLowerCase() || `user_${firebaseUser.uid.substring(0, 5)}`;
            const displayName = isAnonymous ? 'A Mysterious Guest' : (firebaseUser.displayName || username);
            const newUserProfile: any = {
              id: firebaseUser.uid,
              username,
              displayName,
              email: firebaseUser.email || '',
              emailVerified: firebaseUser.emailVerified,
              avatarUrl: firebaseUser.photoURL || `https://placehold.co/100x100.png?text=${displayName.charAt(0).toUpperCase()}`,
              bio: isAnonymous ? 'Just visiting!' : 'New to DVHIDEOUT!',
              role: 'reader',
              writerStatus: 'none',
              isVerified: false,
              isBanned: false,
              messagingPreference: 'everyone',
              privacySettings: { lastSeen: 'everyone', onlineStatus: 'everyone', profilePhoto: 'everyone', stories: 'everyone', readReceipts: true },
              level: 1,
              xp: 0,
              achievements: [],
              notificationSettings: { emailOnNewFollower: true, emailOnCommentReply: true, emailOnNewLetter: true, emailOnNews: false },
              followersCount: 0,
              followingCount: 0,
              followingIds: [],
              closeFriendIds: [],
              fcmTokens: [],
              readingList: [],
              readerSettings: { swipeToNavigate: true, navigationStyle: 'horizontal', autoNextChapter: false },
              isAnonymous,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            setDoc(userRef, newUserProfile).catch(async () => {
                if (typeof navigator === 'undefined' || navigator.onLine) {
                  errorEmitter.emit('permission-error', new FirestorePermissionError({ path: userRef.path, operation: 'create', requestResourceData: newUserProfile }));
                }
            });
            setUser(newUserProfile); 
            if (typeof window !== 'undefined') {
              const safeCached = JSON.stringify(sanitizeUserForClientCache(newUserProfile));
              sessionStorage.setItem(USER_STORAGE_NAME, safeCached);
              try {
                localStorage.setItem(OFFLINE_USER_STORAGE_NAME, safeCached);
              } catch {
                // ignore
              }
            }
            setLoading(false);
          }
        }, async (error) => {
            setLoading(false);
            if (typeof navigator !== 'undefined' && (!navigator.onLine || error?.code === 'unavailable')) {
              return;
            }
            errorEmitter.emit('permission-error', new FirestorePermissionError({ path: userRef.path, operation: 'get' }));
        });
        
        const notifsQuery = query(collection(db, 'notifications'), where('userId', '==', firebaseUser.uid), orderBy('timestamp', 'desc'), limit(30));
        let initialNotifsLoaded = false;
        unsubscribeNotifs = onSnapshot(notifsQuery, (snapshot) => {
            const fetchedNotifs = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as NotificationType));
            const pushedSet = getPhonePushedSet(firebaseUser.uid);

            if (!initialNotifsLoaded) {
              initialNotifsLoaded = true;
              const recentUnseen = fetchedNotifs
                .filter((n) => !n.isRead && !pushedSet.has(n.id) && isRecentNotificationTimestamp(n.timestamp))
                .slice(0, 3);

              // Mark all fetched IDs as seen so old backlog never floods the phone later
              markPhonePushedIds(
                firebaseUser.uid,
                fetchedNotifs.map((n) => n.id)
              );

              if (recentUnseen.length > 0) {
                const newest = recentUnseen[0];
                const cacheKey = `island_seen_${newest.id}`;
                if (!sessionStorage.getItem(cacheKey)) {
                  showIsland({
                    title: newest.actor?.displayName || newest.actor?.username || 'Alert',
                    description: newest.message,
                    type: 'notification',
                    image: newest.actor?.avatarUrl,
                    href: newest.link || '/notifications',
                  });
                  sessionStorage.setItem(cacheKey, 'true');
                }
                recentUnseen.forEach((n) => {
                  showServiceWorkerNotification({
                    title: n.actor?.displayName || `@${n.actor?.username || 'DVHIDEOUT'}`,
                    body: n.message,
                    icon: n.actor?.avatarUrl || '/pwa-192x192.png',
                    url: n.link || '/notifications',
                    tag: `notif-${n.id}`,
                  }).catch(() => {});
                });
              }
            } else {
              const newlyPushedIds: string[] = [];
              snapshot.docChanges().forEach((change) => {
                if (change.type === 'added') {
                  const notif = { id: change.doc.id, ...change.doc.data() } as NotificationType;
                  const cacheKey = `island_seen_${notif.id}`;
                  if (!notif.isRead && !sessionStorage.getItem(cacheKey)) {
                    showIsland({
                      title: notif.actor?.displayName || notif.actor?.username || 'New Alert',
                      description: notif.message,
                      type: 'notification',
                      image: notif.actor?.avatarUrl,
                      href: notif.link || '/notifications',
                    });
                    sessionStorage.setItem(cacheKey, 'true');
                  }
                  if (!notif.isRead && !pushedSet.has(notif.id)) {
                    newlyPushedIds.push(notif.id);
                    showServiceWorkerNotification({
                      title: notif.actor?.displayName || `@${notif.actor?.username || 'DVHIDEOUT'}`,
                      body: notif.message,
                      icon: notif.actor?.avatarUrl || '/pwa-192x192.png',
                      url: notif.link || '/notifications',
                      tag: `notif-${notif.id}`,
                    }).catch(() => {});
                  }
                }
              });
              if (newlyPushedIds.length > 0) {
                markPhonePushedIds(firebaseUser.uid, newlyPushedIds);
              }
            }
            setNotifications(fetchedNotifs);
        }, async (error) => {
            if (typeof navigator !== 'undefined' && (!navigator.onLine || error?.code === 'unavailable')) {
              return;
            }
            errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'notifications', operation: 'list' }));
        });

        const lettersQuery = query(collection(db, 'letters'), where('authorId', '==', firebaseUser.uid), where('isReadByAuthor', '==', false));
        getCountFromServer(lettersQuery)
          .then((snap) => setUnreadLettersCount(snap.data().count))
          .catch(() => {});

        const convsQuery = query(collection(db, 'conversations'), where('participantIds', 'array-contains', firebaseUser.uid), limit(40));
        let initialConvsLoaded = false;
        const lastSeenMessageIds = new Map<string, string>();

        unsubscribeConvs = onSnapshot(convsQuery, (snapshot) => {
          const blocked = userBlockedIdsRef.current;
          const pushedSet = getPhonePushedSet(firebaseUser.uid);
          const unread = snapshot.docs.filter(d => {
            const data = d.data() as Conversation;
            const isMuted = data.mutedBy?.includes(firebaseUser.uid);
            const isIgnored = data.ignoredBy?.includes(firebaseUser.uid);
            const isArchived = data.archivedBy?.includes(firebaseUser.uid);
            const senderId = data.lastMessage?.senderId;
            return (
              !isMuted &&
              !isIgnored &&
              !isArchived &&
              senderId &&
              senderId !== firebaseUser.uid &&
              !blocked.includes(senderId) &&
              data.lastMessage?.isRead === false
            );
          }).length;
          setUnreadConversationsCount(unread);

          if (!initialConvsLoaded) {
            initialConvsLoaded = true;
            const initMsgKeys: string[] = [];
            const recentUnreadConvs: Array<{ id: string; data: Conversation }> = [];

            snapshot.docs.forEach(d => {
              const data = d.data() as Conversation;
              const msgId = data.lastMessage?.id;
              if (msgId) {
                lastSeenMessageIds.set(d.id, msgId);
                const msgPushKey = `msg_${msgId}`;
                initMsgKeys.push(msgPushKey);
                const senderId = data.lastMessage?.senderId;
                const isMuted = data.mutedBy?.includes(firebaseUser.uid);
                const isIgnored = data.ignoredBy?.includes(firebaseUser.uid);
                const isArchived = data.archivedBy?.includes(firebaseUser.uid);
                const isBlocked = senderId ? blocked.includes(senderId) : false;
                if (
                  senderId &&
                  senderId !== firebaseUser.uid &&
                  data.lastMessage?.isRead === false &&
                  !isMuted &&
                  !isIgnored &&
                  !isArchived &&
                  !isBlocked &&
                  !pushedSet.has(msgPushKey) &&
                  isRecentNotificationTimestamp(data.lastMessage?.timestamp)
                ) {
                  recentUnreadConvs.push({ id: d.id, data });
                }
              }
            });

            if (initMsgKeys.length > 0) {
              markPhonePushedIds(firebaseUser.uid, initMsgKeys);
            }

            recentUnreadConvs.slice(0, 2).forEach(({ id: convId, data }) => {
              const senderId = data.lastMessage!.senderId!;
              const senderInfo = data.participantInfo?.[senderId];
              const senderTitle = data.nicknames?.[senderId] || senderInfo?.displayName || `@${senderInfo?.username || 'message'}`;
              showServiceWorkerNotification({
                title: senderTitle,
                body: data.lastMessage?.content || 'Sent an attachment',
                icon: senderInfo?.avatarUrl || '/pwa-192x192.png',
                url: `/notifications?conversationId=${convId}`,
                tag: `chat-${convId}-${data.lastMessage?.id || 'msg'}`,
              }).catch(() => {});
            });
          } else {
            const newlyPushedMsgs: string[] = [];
            snapshot.docChanges().forEach((change) => {
              if (change.type === 'added' || change.type === 'modified') {
                const data = change.doc.data() as Conversation;
                const msgId = data.lastMessage?.id;
                const senderId = data.lastMessage?.senderId;
                const prevMsgId = lastSeenMessageIds.get(change.doc.id);
                if (msgId && msgId !== prevMsgId) {
                  lastSeenMessageIds.set(change.doc.id, msgId);
                  const msgPushKey = `msg_${msgId}`;
                  const isMuted = data.mutedBy?.includes(firebaseUser.uid);
                  const isIgnored = data.ignoredBy?.includes(firebaseUser.uid);
                  const isArchived = data.archivedBy?.includes(firebaseUser.uid);
                  const isBlocked = senderId ? blocked.includes(senderId) : false;
                  const onInboxScreen = typeof window !== 'undefined' && window.location.pathname.startsWith('/notifications');
                  if (senderId && senderId !== firebaseUser.uid && data.lastMessage?.isRead === false && !isMuted && !isIgnored && !isArchived && !isBlocked) {
                    const senderInfo = data.participantInfo?.[senderId];
                    const senderTitle = data.nicknames?.[senderId] || senderInfo?.displayName || `@${senderInfo?.username || 'message'}`;
                    if (!onInboxScreen) {
                      showIsland({
                        title: senderTitle,
                        description: data.lastMessage.content || 'Sent an attachment',
                        type: 'notification',
                        image: senderInfo?.avatarUrl,
                        href: `/notifications?conversationId=${change.doc.id}`,
                      });
                    }
                    if (!pushedSet.has(msgPushKey)) {
                      newlyPushedMsgs.push(msgPushKey);
                      showServiceWorkerNotification({
                        title: senderTitle,
                        body: data.lastMessage.content || 'Sent an attachment',
                        icon: senderInfo?.avatarUrl || '/pwa-192x192.png',
                        url: `/notifications?conversationId=${change.doc.id}`,
                        tag: `chat-${change.doc.id}-${msgId}`,
                      }).catch(() => {});
                    }
                  }
                }
              }
            });
            if (newlyPushedMsgs.length > 0) {
              markPhonePushedIds(firebaseUser.uid, newlyPushedMsgs);
            }
          }
        }, () => {});

        if (typeof navigator === 'undefined' || navigator.onLine) {
          getRedirectResult(auth).then((result) => {
            if (result?.user) {
              const handle = result.user.displayName || result.user.email?.split('@')[0] || 'your account';
              showIsland({ title: `Signed in as ${handle}`, type: 'success', image: result.user.photoURL || undefined });
            }
          }).catch(console.error);
        }
      } else {
        // If offline and we have cached offline user data, keep it accessible for offline reading
        if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && !navigator.onLine) {
          const cachedOffline = localStorage.getItem(OFFLINE_USER_STORAGE_NAME);
          if (cachedOffline) {
            try {
              setUser(JSON.parse(cachedOffline));
              setLoading(false);
              return;
            } catch {
              // ignore
            }
          }
        }
        setUser(null);
        setLoading(false);
        setNotifications([]);
        setUnreadLettersCount(0);
        setUnreadConversationsCount(0);
        if (typeof window !== 'undefined') sessionStorage.removeItem(USER_STORAGE_NAME);
      }
    });
    return () => {
      unsubscribeAuth();
      if (unsubscribeUserDoc) unsubscribeUserDoc();
      if (unsubscribeNotifs) unsubscribeNotifs();
      if (unsubscribeLetters) unsubscribeLetters();
      if (unsubscribeConvs) unsubscribeConvs();
    };
  }, [handleAchievementUnlock, toast, showIsland, addSavedAccount]);

  const addNotification = useCallback(async (notificationData: Omit<NotificationType, 'id' | 'timestamp' | 'isRead'>) => {
    if (!db || !auth?.currentUser) return;
    const currentActorId = auth.currentUser.uid;
    const actorName =
      notificationData.actor?.displayName ||
      (notificationData.actor?.username ? `@${notificationData.actor.username}` : 'DVHIDEOUT');
    const cfg = await Promise.race([
      getNotificationAdminConfig(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    const resolved = cfg
      ? resolveNotificationContent(cfg, notificationData.type, {
          actorName,
          actorUsername: notificationData.actor?.username,
          rawMessage: notificationData.message || 'You have a new update.',
        })
      : {
          enabled: true,
          title: actorName,
          message: notificationData.message || 'You have a new update.',
        };

    if (!resolved.enabled) {
      return;
    }

    const safeMessage = (resolved.message || 'You have a new update.').slice(0, 480);
    const newNotifData = {
      ...notificationData,
      message: safeMessage,
      timestamp: serverTimestamp(),
      isRead: false,
    };

    const docPromise = addDoc(collection(db, 'notifications'), newNotifData).catch(async () => {
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({
          path: 'notifications',
          operation: 'create',
          requestResourceData: newNotifData,
        })
      );
    });

    const pushPromise =
      notificationData.userId && notificationData.userId !== currentActorId
        ? sendRemotePush({
            recipientIds: [notificationData.userId],
            title: resolved.title,
            body: safeMessage,
            url: notificationData.link || '/notifications',
            tag: `notif-${notificationData.type || 'general'}-${Date.now()}`,
            icon: notificationData.actor?.avatarUrl,
          })
        : Promise.resolve();

    const emailPromise =
      notificationData.userId && notificationData.userId !== currentActorId
        ? sendNotificationEmailIfEnabled({
            recipientId: notificationData.userId,
            type: notificationData.type,
            subject: resolved.title,
            message: safeMessage,
            link: notificationData.link || '/notifications',
          })
        : Promise.resolve();

    await Promise.allSettled([docPromise, pushPromise, emailPromise]);
  }, [user?.id]);

  const markNotificationAsRead = useCallback(async (notificationId: string) => {
    updateDoc(doc(db, 'notifications', notificationId), { isRead: true }).catch(async (error) => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: `notifications/${notificationId}`, operation: 'update', requestResourceData: { isRead: true } }));
    });
  }, []);

  const markAllNotificationsAsRead = useCallback(async () => {
    if (!user) return;
    const batch = writeBatch(db);
    const unreadQuery = query(collection(db, 'notifications'), where('userId', '==', user.id), where('isRead', '==', false));
    const snapshot = await getDocs(unreadQuery);
    snapshot.forEach(docSnap => batch.update(docSnap.ref, { isRead: true }));
    batch.commit().catch(async () => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'notifications', operation: 'update' }));
    });
  }, [user]);

  const deleteNotification = useCallback(async (notificationId: string) => {
    deleteDoc(doc(db, 'notifications', notificationId)).catch(async () => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: `notifications/${notificationId}`, operation: 'delete' }));
    });
  }, []);

  const clearReadNotifications = useCallback(async () => {
    if (!user) return;
    const batch = writeBatch(db);
    const readQuery = query(collection(db, 'notifications'), where('userId', '==', user.id), where('isRead', '==', true));
    const snapshot = await getDocs(readQuery);
    if (snapshot.empty) return;
    snapshot.forEach(docSnap => batch.delete(docSnap.ref));
    batch.commit().catch(async () => {
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: 'notifications', operation: 'delete' }));
    });
  }, [user]);

  // Silently ensure device Web Push subscription stays registered when permission is already granted
  useEffect(() => {
    if (!user?.id || user.isAnonymous) return;
    void getNotificationAdminConfig().catch(() => {});
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission === 'granted') {
      registerDeviceForPush(user.id, { silent: true }).catch(() => {});
    }
    if (!('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'PUSH_SUBSCRIPTION_ROTATED' && Notification.permission === 'granted') {
        registerDeviceForPush(user.id, { silent: true }).catch(() => {});
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, [user?.id, user?.isAnonymous]);

  const enablePushNotifications = useCallback(async (options?: { forceResubscribe?: boolean }): Promise<RegisterPushResult | void> => {
    if (!user) {
      toast({
        title: 'Sign in required',
        description: 'Please sign in first to link this device for phone notifications.',
        variant: 'destructive',
      });
      return;
    }

    const result = await registerDeviceForPush(user.id, {
      silent: false,
      forceResubscribe: Boolean(options?.forceResubscribe),
    });
    setNotificationPermission(result.permission);

    if (result.reason === 'embedded_iframe') {
      showIsland({
        title: 'Open in Phone Browser',
        description: 'Embedded previews block notifications. Open the app directly in Chrome or Safari.',
        type: 'info',
      });
      return result;
    }

    if (result.reason === 'in_app_browser') {
      showIsland({
        title: 'Open in Chrome or Safari',
        description: 'In-app browsers do not support phone push alerts. Open this link in your browser.',
        type: 'info',
      });
      return result;
    }

    if (result.reason === 'ios_install_required') {
      showIsland({
        title: 'Install App for iPhone Alerts',
        description: 'Tap Share -> Add to Home Screen in Safari to unlock phone notifications.',
        type: 'info',
      });
      return result;
    }

    if (result.reason === 'insecure_context' || result.reason === 'unsupported') {
      toast({
        title: 'Unsupported browser context',
        description: 'Notifications require HTTPS in Chrome, Safari (Home Screen app), Edge, or Firefox.',
        variant: 'destructive',
      });
      return result;
    }

    if (result.reason === 'permission_denied') {
      toast({
        title: 'Notifications still blocked by browser',
        description:
          'Check Site Settings for this exact site address (not just the preview host) and set Notifications to Allow.',
        variant: 'destructive',
      });
      return result;
    }

    if (result.reason === 'subscribe_failed') {
      toast({
        title: 'Device push registration failed',
        description: result.errorMessage || 'Could not register push subscription on this device.',
        variant: 'destructive',
      });
      return result;
    }

    if (result.ok) {
      const description =
        result.reason === 'invalid_vapid_pair'
          ? 'In-app & active phone bar alerts are ON. Update matching VAPID keys in Secrets for closed-app delivery.'
          : result.webPushConfigured
            ? 'All app alerts will now appear on your phone.'
            : 'In-app & active phone bar alerts are ON. Add VAPID keys to Secrets for closed-app delivery.';

      showIsland({
        title: 'Phone Notifications Enabled',
        description,
        type: 'success',
      });
      showServiceWorkerNotification({
        title: 'DVHIDEOUT Alerts Active',
        body: 'You will now receive notifications on this phone.',
        icon: '/pwa-192x192.png',
        url: '/settings/notifications',
        tag: 'dvhideout-enabled',
      }).catch(() => {});
    }

    return result;
  }, [user, showIsland, toast]);

  const sendVerificationEmail = useCallback(async () => {
    toast({ title: "Email verification is managed internally." });
  }, [toast]);

  const reloadUser = useCallback(async () => {
    if (auth?.currentUser) await auth.currentUser.reload();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!auth) {
      toast({ title: "Authentication is unavailable.", variant: "destructive" });
      return;
    }
    setAuthLoading(true);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const res = await signInWithPopup(auth, provider);
      const handle = res.user.displayName || res.user.email?.split('@')[0] || 'your account';
      addSavedAccount({
        id: res.user.uid,
        username: (res.user.email?.split('@')[0] || 'user').toLowerCase(),
        displayName: res.user.displayName || undefined,
        avatarUrl: res.user.photoURL || undefined,
        email: res.user.email || undefined,
        provider: 'google',
      });
      showIsland({ title: `Signed in as ${handle}`, type: 'success', image: res.user.photoURL || undefined });
      router.push(DEFAULT_HOME_PATH);
    } catch (error: any) {
      if (error.code === 'auth/popup-blocked' || error.code === 'auth/cancelled-popup-request') {
        try { await signInWithRedirect(auth, provider); } catch (redirectError: any) {
          toast({ title: "Please allow pop-ups or redirects to sign in.", variant: "destructive" });
        }
      } else if (error.code !== 'auth/popup-closed-by-user') {
        toast({ title: "Could not sign in", description: error.message || "Please try again.", variant: "destructive" });
      }
    } finally { setAuthLoading(false); }
  }, [toast, showIsland, addSavedAccount, router]);

  const signUpWithEmailPassword = useCallback(async ({ username, email, passwordOne }: { username: string; email: string; passwordOne: string; }) => {
    setAuthLoading(true);
    const cleanHandle = username.trim().toLowerCase();
    try {
      const res = await createUserWithEmailAndPassword(auth, email.trim(), passwordOne);
      addSavedAccount({
        id: res.user.uid,
        username: cleanHandle,
        displayName: username.trim(),
        email: email.trim(),
        provider: 'password',
      });
      showIsland({ title: `Signed in as @${cleanHandle}`, description: 'Welcome to DVHIDEOUT!', type: 'success' });
      router.push(DEFAULT_HOME_PATH);
    } catch (error: any) {
      toast({ title: "Could not create account", description: error.message, variant: "destructive" });
    } finally { setAuthLoading(false); }
  }, [toast, showIsland, addSavedAccount, router]);

  const signInWithEmailAndPassword = useCallback(async ({ emailOrUsername, passwordOne }: { emailOrUsername: string; passwordOne: string; }) => {
    setAuthLoading(true);
    try {
      let email = emailOrUsername.trim();
      let username = '';
      let avatarUrl: string | undefined;
      if (!email.includes('@')) {
        const q = query(collection(db, 'users'), where('username', '==', email.toLowerCase()), limit(1));
        const snapshot = await getDocs(q);
        if (!snapshot.empty) {
            const docData = snapshot.docs[0].data();
            email = docData.email;
            username = docData.username;
            avatarUrl = docData.avatarUrl;
        } else {
            throw new Error("We couldn't find an account with that username.");
        }
      }
      const res = await firebaseSignInWithEmailAndPassword(auth, email, passwordOne);
      const resolvedUsername = username || email.split('@')[0];
      addSavedAccount({
        id: res.user.uid,
        username: resolvedUsername,
        displayName: res.user.displayName || resolvedUsername,
        avatarUrl: avatarUrl || res.user.photoURL || undefined,
        email,
        provider: 'password',
      });
      showIsland({
        title: `Signed in as @${resolvedUsername}`,
        description: 'You are all set.',
        type: 'success',
        image: avatarUrl || res.user.photoURL || undefined,
      });
      router.push(DEFAULT_HOME_PATH);
    } catch (error: any) {
      toast({
        title: "Could not sign in",
        description: error?.code === 'auth/invalid-credential' ? 'Wrong email or password. Please try again.' : error.message,
        variant: "destructive",
      });
    } finally { setAuthLoading(false); }
  }, [toast, showIsland, addSavedAccount, router]);

  const signOutFirebase = useCallback(async () => {
    setAuthLoading(true);
    try {
      if (user) {
        const userStatusRef = ref(rtdb, `/status/${user.id}`);
        await set(userStatusRef, { state: 'offline', last_changed: rtdbTimestamp(), active_path: null }).catch(() => {});
      }
      await signOut(auth);
      if (typeof window !== 'undefined') {
          sessionStorage.removeItem(USER_STORAGE_NAME);
          localStorage.removeItem(OFFLINE_USER_STORAGE_NAME);
      }
      router.push('/auth/signin');
      showIsland({ title: "Signed out", description: 'See you next time.', type: 'info' });
    } catch (error) { console.error(error); } finally { setAuthLoading(false); }
  }, [user, router, showIsland]);

  const updateUserProfile = useCallback(async (updates: Partial<AppUser>) => {
    if (!user) throw new Error('You must be signed in to save changes.');
    const userRef = doc(db, 'users', user.id);

    const PROTECTED_FIELDS = new Set(['role', 'isVerified', 'isBanned', 'xp', 'level', 'achievements', 'followersCount', 'writerApprovedAt']);
    const isCurrentOwner = isAppOwnerCheck(user);

    // Strip undefined and unauthorized privileged fields before persisting
    const cleanUpdates: Record<string, any> = {};
    Object.entries(updates).forEach(([key, value]) => {
      if (value === undefined) return;
      if (!isCurrentOwner && PROTECTED_FIELDS.has(key)) return;
      cleanUpdates[key] = value;
    });

    if (Object.keys(cleanUpdates).length === 0) return;

    const updateData = { ...cleanUpdates, updatedAt: serverTimestamp() };
    const prevUser = user;
    const optimisticUser = { ...user, ...cleanUpdates } as AppUser;
    setUser(optimisticUser);

    try {
        await updateDoc(userRef, updateData);

        if (typeof window !== 'undefined') {
            const { pushSubscriptions: _ps, fcmTokens: _ft, blockedUserIds: _bu, ...safeOptimistic } = optimisticUser;
            const safeCached = JSON.stringify(safeOptimistic);
            sessionStorage.setItem(USER_STORAGE_NAME, safeCached);
            try {
              localStorage.setItem(OFFLINE_USER_STORAGE_NAME, safeCached);
            } catch {}
        }

        if (cleanUpdates.username || cleanUpdates.displayName || cleanUpdates.avatarUrl) {
            try {
                const batch = writeBatch(db);
                const newSummary = {
                    id: user.id,
                    username: cleanUpdates.username || user.username,
                    displayName: cleanUpdates.displayName || user.displayName || user.username,
                    avatarUrl: cleanUpdates.avatarUrl || user.avatarUrl || '',
                };
                const [storiesSnapshot, postsSnapshot, commentsSnapshot] = await Promise.all([
                    getDocs(query(collection(db, 'stories'), where('author.id', '==', user.id))),
                    getDocs(query(collection(db, 'feedPosts'), where('author.id', '==', user.id))),
                    getDocs(query(collection(db, 'comments'), where('user.id', '==', user.id))),
                ]);
                let ops = 0;
                storiesSnapshot.forEach(d => { if (ops < 450) { batch.update(d.ref, { author: newSummary }); ops++; } });
                postsSnapshot.forEach(d => { if (ops < 450) { batch.update(d.ref, { author: newSummary }); ops++; } });
                commentsSnapshot.forEach(d => { if (ops < 450) { batch.update(d.ref, { user: newSummary }); ops++; } });
                if (ops > 0) await batch.commit();
            } catch {
                // Profile doc itself already saved; ignore non-critical fan-out errors
            }
        }

        const isPrivacyChange = 'profilePrivacy' in cleanUpdates;
        const privacyLabel = cleanUpdates.profilePrivacy === 'private'
            ? 'Your account is now private.'
            : cleanUpdates.profilePrivacy === 'locked'
              ? 'Your profile is now locked.'
              : cleanUpdates.profilePrivacy === 'public'
                ? 'Your account is now public.'
                : 'Your changes have been saved.';

        showIsland({
            title: isPrivacyChange ? 'Privacy updated' : 'Changes saved',
            description: privacyLabel,
            type: 'success',
        });
    } catch (serverError: any) {
        setUser(prevUser);
        errorEmitter.emit('permission-error', new FirestorePermissionError({ path: userRef.path, operation: 'update', requestResourceData: updateData }));
        throw serverError;
    }
  }, [user, showIsland]);

  const updateUserEmailFirebase = useCallback(async (newEmail: string, currentPasswordForReAuth: string) => {
    if (!auth?.currentUser || !auth.currentUser.email) return false;
    const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPasswordForReAuth);
    try {
      await reauthenticateWithCredential(auth.currentUser, credential);
      await updateFirebaseEmail(auth.currentUser, newEmail);
      await updateUserProfile({ email: newEmail });
      showIsland({ title: "Email updated", type: 'success' });
      return true;
    } catch (error: any) {
      toast({ title: "Could not update email", description: error.message, variant: "destructive" });
      return false;
    }
  }, [updateUserProfile, toast, showIsland]);

  const updateUserPasswordFirebase = useCallback(async (currentPasswordForReAuth: string, newPasswordVal: string) => {
    if (!auth?.currentUser || !auth.currentUser.email) return false;
    const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPasswordForReAuth);
    try {
      await reauthenticateWithCredential(auth.currentUser, credential);
      await updateFirebasePassword(auth.currentUser, newPasswordVal);
      showIsland({ title: "Password updated", type: 'success' });
      return true;
    } catch (error: any) {
      toast({ title: "Could not update password", description: error.message, variant: "destructive" });
      return false;
    }
  }, [toast, showIsland]);

  const sendPasswordResetFirebase = useCallback(async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email);
      showIsland({ title: "Reset email sent", description: 'Check your inbox.', type: 'info' });
      return true;
    } catch (error: any) {
      toast({ title: "Could not send reset email", description: error.message, variant: "destructive" });
      return false;
    }
  }, [toast, showIsland]);

  const followUser = useCallback(async (targetUserId: string) => {
    if (!user || user.id === targetUserId) return;
    const batch = writeBatch(db);
    const userRef = doc(db, 'users', user.id);
    const targetRef = doc(db, 'users', targetUserId);
    
    batch.update(userRef, { 
      followingIds: arrayUnion(targetUserId),
      followingCount: increment(1)
    });
    batch.update(targetRef, { 
      followersCount: increment(1) 
    });

    batch.commit()
      .then(async () => {
          await addNotification({
              userId: targetUserId,
              type: 'new_follower',
              message: `added you to their Circle.`,
              link: `/profile/${user.id}`,
              actor: { id: user.id, username: user.username, displayName: user.displayName || user.username, avatarUrl: user.avatarUrl }
          });
          showIsland({ title: "Added to Circle", type: 'success' });
      })
      .catch(async () => {
          errorEmitter.emit('permission-error', new FirestorePermissionError({ path: `users/${targetUserId}`, operation: 'update' }));
      });
  }, [user, showIsland, addNotification]);

  const unfollowUser = useCallback(async (targetUserId: string) => {
    if (!user || user.id === targetUserId) return;
    const batch = writeBatch(db);
    const userRef = doc(db, 'users', user.id);
    const targetRef = doc(db, 'users', targetUserId);

    batch.update(userRef, { 
      followingIds: arrayRemove(targetUserId),
      followingCount: increment(-1)
    });
    batch.update(targetRef, { 
      followersCount: increment(-1) 
    });

    batch.commit()
      .then(() => showIsland({ title: "Removed from Circle", type: 'info' }))
      .catch(async () => {
          errorEmitter.emit('permission-error', new FirestorePermissionError({ path: `users/${targetUserId}`, operation: 'update' }));
      });
  }, [user, showIsland]);

  const addToLibrary = useCallback(async (story: Story) => {
    if (!user) return;
    const cleanId = String(story.id).trim();
    const item: ReadingListItem = { id: cleanId, title: story.title, author: story.author, chapters: story.chapters, lastUpdated: story.lastUpdated, coverImageUrl: story.coverImageUrl, status: story.status };
    const existingMap = new Map<string, ReadingListItem>();
    for (const entry of user.readingList || []) {
      if (!entry || !entry.id) continue;
      const eid = String(entry.id).trim();
      if (eid && eid !== cleanId) existingMap.set(eid, { ...entry, id: eid });
    }
    const dedupedList = [item, ...Array.from(existingMap.values())];
    updateDoc(doc(db, 'users', user.id), { readingList: dedupedList })
        .then(() => showIsland({ title: "Added to library", type: 'success' }))
        .catch(async () => {
            errorEmitter.emit('permission-error', new FirestorePermissionError({ path: `users/${user.id}`, operation: 'update', requestResourceData: { readingList: 'update' } }));
        });
  }, [user, showIsland]);

  const removeFromLibrary = useCallback(async (storyId: string) => {
    if (!user) return;
    const cleanId = String(storyId).trim();
    const filteredList = (user.readingList || []).filter(i => i && String(i.id).trim() !== cleanId);
    updateDoc(doc(db, 'users', user.id), { readingList: filteredList })
        .then(() => showIsland({ title: "Removed from library", type: 'info' }))
        .catch(async () => {
            errorEmitter.emit('permission-error', new FirestorePermissionError({ path: `users/${user.id}`, operation: 'update', requestResourceData: { readingList: 'remove' } }));
        });
  }, [user, showIsland]);

  const setNewUserPassword = useCallback(async (password: string) => {
    if (auth?.currentUser) {
        try {
            await updateFirebasePassword(auth.currentUser, password);
            setRequiresPasswordSetup(false);
            showIsland({ title: "Password saved", type: 'success' });
            return true;
        } catch (error: any) {
            toast({ title: "Could not save password", description: error.message, variant: "destructive" });
            return false;
        }
    }
    return false;
  }, [toast, showIsland]);

  const clearAppCache = useCallback(async () => {
    if (typeof window !== 'undefined') {
        sessionStorage.removeItem(USER_STORAGE_NAME);
        Object.keys(sessionStorage).forEach(key => {
            if (key.startsWith('ach-toast') || key.startsWith('disclaimer-seen') || key.startsWith('island_seen')) sessionStorage.removeItem(key);
        });
        window.location.reload();
    }
  }, []);

  const hasDevicePushSubscription = Boolean(
    user?.pushSubscriptions && user.pushSubscriptions.length > 0
  );

  const contextValue = useMemo(() => ({
    user,
    loading,
    authLoading,
    notifications,
    unreadLettersCount,
    unreadConversationsCount,
    requiresPasswordSetup,
    notificationPermission,
    fcmToken,
    hasDevicePushSubscription,
    savedAccounts,
    addNotification,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    deleteNotification,
    clearReadNotifications,
    enablePushNotifications,
    refreshNotificationPermission,
    sendVerificationEmail,
    reloadUser,
    signInWithGoogle,
    signUpWithEmailPassword,
    signInWithEmailAndPassword,
    signOutFirebase,
    updateUserProfile,
    updateUserEmailFirebase,
    updateUserPasswordFirebase,
    sendPasswordResetFirebase,
    followUser,
    unfollowUser,
    addToLibrary,
    removeFromLibrary,
    setRequiresPasswordSetup,
    setNewUserPassword,
    clearAppCache,
    switchAccount,
    removeSavedAccount
  }), [
    user, loading, authLoading, notifications, unreadLettersCount, unreadConversationsCount, requiresPasswordSetup, 
    notificationPermission, fcmToken, hasDevicePushSubscription, savedAccounts, addNotification, markNotificationAsRead, 
    markAllNotificationsAsRead, deleteNotification, clearReadNotifications, enablePushNotifications, refreshNotificationPermission, sendVerificationEmail, 
    reloadUser, signInWithGoogle, signUpWithEmailPassword, 
    signInWithEmailAndPassword, signOutFirebase, updateUserProfile, 
    updateUserEmailFirebase, updateUserPasswordFirebase, sendPasswordResetFirebase, 
    followUser, unfollowUser, addToLibrary, removeFromLibrary, 
    setRequiresPasswordSetup, setNewUserPassword, clearAppCache, switchAccount, removeSavedAccount
  ]);

  return (
    <AuthContext.Provider value={contextValue}>
      <Suspense fallback={null}>
        <AuthGuard isSwitchingIdentities={isSwitchingIdentities} />
      </Suspense>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
