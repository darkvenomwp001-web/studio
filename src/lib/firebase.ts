import { initializeApp, getApps, getApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  ReCaptchaV3Provider,
} from 'firebase/app-check';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  clearIndexedDbPersistence,
  terminate,
  type Firestore,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getMessaging, isSupported } from 'firebase/messaging';
import { getDatabase } from 'firebase/database';

export const firebaseConfig: FirebaseOptions = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyAzj27wW_-2PNyQdJI6GEIhSUTXn4JtDbU",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "darvenom-official.firebaseapp.com",
  databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL || "https://darvenom-official-default-rtdb.firebaseio.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "darvenom-official",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "darvenom-official.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "183243030955",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:183243030955:web:20ea7cf53bb43ee71852ee",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "G-FRS2XNDF56",
};

// Singleton pattern to initialize and get Firebase app
const getFirebaseApp = (): FirebaseApp => {
  if (getApps().length === 0) {
    return initializeApp(firebaseConfig);
  }
  return getApp();
};

const createFirestoreInstance = (firebaseApp: FirebaseApp): Firestore => {
  try {
    const localCache =
      typeof window !== 'undefined' && typeof indexedDB !== 'undefined'
        ? persistentLocalCache({ tabManager: persistentMultipleTabManager() })
        : memoryLocalCache();
    return initializeFirestore(firebaseApp, {
      experimentalAutoDetectLongPolling: true,
      localCache,
    });
  } catch {
    // Fall back safely if IndexedDB is restricted (e.g., private iframe) or already initialized
    try {
      return initializeFirestore(firebaseApp, {
        experimentalAutoDetectLongPolling: true,
        localCache: memoryLocalCache(),
      });
    } catch {
      return getFirestore(firebaseApp);
    }
  }
};

const app = getFirebaseApp();

// Initialize Firebase App Check synchronously BEFORE Auth/Firestore/RTDB so initial requests carry the token.
const appCheckSiteKey = process.env.NEXT_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY?.trim();
const appCheckProviderType = process.env.NEXT_PUBLIC_FIREBASE_APP_CHECK_PROVIDER?.trim().toLowerCase();
if (typeof window !== 'undefined' && appCheckSiteKey) {
  try {
    const provider =
      appCheckProviderType === 'v3'
        ? new ReCaptchaV3Provider(appCheckSiteKey)
        : new ReCaptchaEnterpriseProvider(appCheckSiteKey);
    initializeAppCheck(app, {
      provider,
      isTokenAutoRefreshEnabled: true,
    });
  } catch {
    // Already initialized on HMR or unsupported browser environment
  }
}

export const auth = getAuth(app);
export const db = createFirestoreInstance(app);
export const storage = getStorage(app);
export const rtdb = getDatabase(app);

export const clearFirestoreCache = async () => {
  if (db && typeof window !== 'undefined') {
    try {
      await terminate(db).catch(() => {});
      await clearIndexedDbPersistence(db).catch(() => {});
      return true;
    } catch (e) {
      console.error("Failed to clear Firestore persistence:", e);
      return false;
    }
  }
  return false;
};

export const getMessagingInstance = async () => {
  const appInstance = getFirebaseApp();
  if (appInstance && typeof window !== 'undefined' && (await isSupported())) {
    return getMessaging(appInstance);
  }
  return null;
};

export default app;
