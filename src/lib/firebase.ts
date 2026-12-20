import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import {
  Firestore,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyBXQqIJ2fPIFGKOP9736vhtwsQKVYNtDio",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "self-service-74ee0.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "self-service-74ee0",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "self-service-74ee0.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "329556565555",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:329556565555:web:9c4f1f62b4edfa3c6bcd46",
};

const existing = getApps();
const app: FirebaseApp = existing.length > 0 ? existing[0] : initializeApp(firebaseConfig);
const auth: Auth = getAuth(app);

let db: Firestore;
try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  });
} catch {
  db = getFirestore(app);
}

export { app, auth, db };

export function normalizePhone(rawPhone: string, defaultCountryCode = '+233'): string {
  const cleaned = rawPhone.replace(/[^\d+]/g, '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.startsWith('00')) return '+' + cleaned.slice(2);
  if (cleaned.startsWith('0') && cleaned.length >= 9) return defaultCountryCode + cleaned.slice(1);
  if (cleaned.startsWith('233') && cleaned.length >= 12) return '+' + cleaned;
  return defaultCountryCode + cleaned;
}

export function generateQrToken(length = 24): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export function formatMoney(amount: number, currency = 'GHS'): string {
  return `${currency} ${Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
