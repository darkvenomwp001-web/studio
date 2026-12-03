import { initializeApp, getApps, getApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  clearIndexedDbPersistence,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getMessaging, isSupported } from 'firebase/messaging';
import { getDatabase } from 'firebase/database';

const firebaseConfig: FirebaseOptions = {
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
    return initializeFirestore(firebaseApp, {
      experimentalForceLongPolling: true,
      ...(typeof window !== 'undefined'
        ? {
            localCache: persistentLocalCache({
              tabManager: persistentMultipleTabManager(),
            }),
          }
        : {}),
    });
  } catch {
    // Already initialized (e.g., HMR or repeated module evaluation)
    return getFirestore(firebaseApp);
  }
};

const app = getFirebaseApp();

export const auth = app ? getAuth(app) : null;
export const db = app ? createFirestoreInstance(app) : null;
export const storage = app ? getStorage(app) : null;
export const rtdb = app ? getDatabase(app) : null;

// Non-blocking connection warm-up check in the browser
if (db && typeof window !== 'undefined' && typeof navigator !== 'undefined' && navigator.onLine) {
  getDocFromServer(doc(db, '_health', 'ping')).catch(() => {
    // Expected when offline or when rules reject _health reads; proves transport reached backend
  });
}

export const clearFirestoreCache = async () => {
  if (db && typeof window !== 'undefined') {
    try {
      await clearIndexedDbPersistence(db);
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
