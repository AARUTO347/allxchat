// Single source of truth for client Firebase configuration.
// Env vars win; the hardcoded public web config is the fallback for
// env-less builds (Firebase Hosting / GitHub Pages deploys without env).
// The web API key is a public client identifier, not a secret — access is
// enforced by Auth + RTDB rules + authorized domains.

const FALLBACK = {
  apiKey: 'AIzaSyAxuFQi5bSJ-viRUMGmmz9L1jUoEd3MpKw',
  authDomain: 'allxchat-12a8b.firebaseapp.com',
  projectId: 'allxchat-12a8b',
  storageBucket: 'allxchat-12a8b.firebasestorage.app',
  messagingSenderId: '957810935774',
  appId: '1:957810935774:web:dca862433fdfacc386ff4f',
  measurementId: 'G-XCCD1MXJ38',
} as const;

export const firebaseWebConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || FALLBACK.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || FALLBACK.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || FALLBACK.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || FALLBACK.storageBucket,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || FALLBACK.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || FALLBACK.appId,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || FALLBACK.measurementId,
  databaseURL: 'https://allxchat-12a8b-default-rtdb.asia-southeast1.firebasedatabase.app',
};

export const missingFirebaseKeys: string[] = [
  !firebaseWebConfig.apiKey && 'VITE_FIREBASE_API_KEY',
  !firebaseWebConfig.authDomain && 'VITE_FIREBASE_AUTH_DOMAIN',
  !firebaseWebConfig.projectId && 'VITE_FIREBASE_PROJECT_ID',
  !firebaseWebConfig.storageBucket && 'VITE_FIREBASE_STORAGE_BUCKET',
  !firebaseWebConfig.messagingSenderId && 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  !firebaseWebConfig.appId && 'VITE_FIREBASE_APP_ID',
].filter(Boolean) as string[];

// Configured = every required value resolved (env OR fallback) AND the
// resolved project matches the expected RTDB project. This replaces the old
// env-only check that showed a setup screen despite working fallback config.
export const isFirebaseConfigured =
  missingFirebaseKeys.length === 0 && firebaseWebConfig.projectId === FALLBACK.projectId;

export const missingEnvHint =
  'Firebase is not configured. Set all VITE_FIREBASE_* variables (matching project allxchat-12a8b) in Netlify Site settings → Environment variables and redeploy, or in .env.local for local dev.';

export const appName = 'ALLXCHAT';
