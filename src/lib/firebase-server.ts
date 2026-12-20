import { initializeApp, getApps, getApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';
import { getDatabase } from 'firebase/database';

const firebaseConfig: FirebaseOptions = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyAzj27wW_-2PNyQdJI6GEIhSUTXn4JtDbU",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "darvenom-official.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "darvenom-official",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "darvenom-official.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "183243030955",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:183243030955:web:20ea7cf53bb43ee71852ee",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "G-FRS2XNDF56",
  databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL || "https://darvenom-official-default-rtdb.firebaseio.com",
};

const app: FirebaseApp = !getApps().length ? initializeApp(firebaseConfig) : getApp();

const getServerFirestore = (firebaseApp: FirebaseApp): Firestore => {
  try {
    return initializeFirestore(firebaseApp, {
      experimentalAutoDetectLongPolling: true,
    });
  } catch {
    return getFirestore(firebaseApp);
  }
};

export const db = getServerFirestore(app);
export const rtdb = getDatabase(app);
export default app;
