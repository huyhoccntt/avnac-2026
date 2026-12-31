import { initializeApp, getApps, getApp, type FirebaseOptions } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
];

function resolveFirebaseConfig(): FirebaseOptions | null {
  const envApiKey = (import.meta.env.VITE_FIREBASE_API_KEY ?? '').trim();
  const envProjectId = (import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '').trim();
  const envAppId = (import.meta.env.VITE_FIREBASE_APP_ID ?? '').trim();

  if (envApiKey && envProjectId && envAppId && envProjectId !== 'remixed-project-id') {
    const authDomain = (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim();
    const storageBucket = (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? '').trim();
    const messagingSenderId = (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '').trim();
    return {
      apiKey: envApiKey,
      authDomain: authDomain || `${envProjectId}.firebaseapp.com`,
      projectId: envProjectId,
      storageBucket: storageBucket || `${envProjectId}.firebasestorage.app`,
      messagingSenderId,
      appId: envAppId,
    };
  }

  return null;
}

let authInstance: Auth | null = null;
const resolvedConfig = resolveFirebaseConfig();
if (resolvedConfig) {
  const app = getApps().length > 0 ? getApp() : initializeApp(resolvedConfig);
  authInstance = getAuth(app);
}

const basicGoogleProvider = new GoogleAuthProvider();
basicGoogleProvider.setCustomParameters({ prompt: 'select_account' });

const driveGoogleProvider = new GoogleAuthProvider();
for (const scope of DRIVE_SCOPES) {
  driveGoogleProvider.addScope(scope);
}

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export const isGoogleAuthConfigured = (): boolean => authInstance !== null;

export const getFirebaseAuthInstance = (): Auth | null => authInstance;

export const getCurrentFirebaseIdToken = async (forceRefresh = false): Promise<string | null> => {
  if (!authInstance?.currentUser) return null;
  try {
    return await authInstance.currentUser.getIdToken(forceRefresh);
  } catch {
    return null;
  }
};

export const subscribeFirebaseAuthUser = (
  onChange: (user: User | null) => void
): (() => void) => {
  if (!authInstance) {
    onChange(null);
    return () => {};
  }
  return onAuthStateChanged(authInstance, onChange);
};

export const firebaseGoogleSignIn = async (): Promise<{ user: User; idToken: string }> => {
  if (!authInstance) {
    throw new Error('Firebase Auth chưa được cấu hình cho ứng dụng này.');
  }
  const result = await signInWithPopup(authInstance, basicGoogleProvider);
  const idToken = await result.user.getIdToken();
  return { user: result.user, idToken };
};

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  if (!authInstance) {
    cachedAccessToken = null;
    onAuthFailure?.();
    return () => {};
  }
  return onAuthStateChanged(authInstance, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  if (!authInstance) {
    throw new Error('Firebase Auth chưa được cấu hình.');
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(authInstance, driveGoogleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Không lấy được mã truy cập Google Drive từ phiên đăng nhập.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => cachedAccessToken;

export const clearAccessToken = () => {
  cachedAccessToken = null;
};

export const logout = async () => {
  if (authInstance) {
    await authInstance.signOut();
  }
  cachedAccessToken = null;
};
